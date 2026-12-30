// Best spot on the block: how good one place and turn of the drawn house is. Each candidate is
// scored on a coarse copy of the ground (a metre or so a cell) so thousands can be tried in a
// few seconds; the earthworks, the setbacks and the checks are the app's own, not a copy of them.
//
// The parts, each 0 to 100, weighted into one score:
//  - earthworks: how much is dug and filled, with the floor where cut and fill balance
//  - retaining walls: whether the cut or fill is deep enough, or runs into a boundary, to need one
//  - living areas to the north: the living rooms' windows and glass doors facing north (the winter sun, in Australia)
//  - backyard: the largest flat open rectangle left on the block
//  - room to the boundaries: space all round, more even being better
//  - checks: how many of the checks fail there
// That quick score is for the house alone, off the coarse ground. The few that come out best, and
// the place the house is in now, are then worked out on the whole plan (./finalists.ts).
// A spot outside the lot, or inside a setback the checks ask for, doesn't count at all.

import { evaluateEarthworks, prepareEarthworks, type EarthworksOptions, type EarthworksResult, type Platform, type PreparedEarthworks } from '../lib/earthworks'
import { bounds, centroidOf, pointInPolygon, signedArea, unionArea, type Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { Heightfield, type Terrain } from '../lib/terrain'
import { measure, stacking, type Measures } from '../checks/measure'
import { runChecks } from '../checks/rules'
import { isDriveCheck } from '../checks/crossing'
import { activeCouncil } from '../checks/councils'
import type { CheckTree } from '../checks/types'
import type { PlanningFacts } from '../map/planning'
import type { MapNorth } from '../sun/mapNorth'
import type { SunDate } from '../sun/solar'
import { setHouseFloor } from '../plan/floorLevel'
import { buildingOutline, planarFaces } from '../plan/geometry'
import { earthworksOf, floorRL, houseWalls, levelsGround, sortedLevels, toSite, type Placement, type Plan } from '../plan/model'
import { boundaryClearances, outsideLot, ringsCentre, signedClearance } from '../plan/placement'
import { thingsWithHouse } from '../plan/moveHouse'
import { earthworksPlatforms, slabPlatformId } from '../plan/platforms'
import { WALL_LIKELY } from '../plan/floorLevel'
import { winterDay } from '../sun/facts'
import { isLiving, roomWindows } from '../sun/rooms'

export type PartKey = 'earth' | 'walls' | 'north' | 'yard' | 'room' | 'checks'

/** How much each part counts. They needn't add to 1; the score is their weighted mean. */
export type SpotWeights = Record<PartKey, number>

const DEFAULT_WEIGHTS: SpotWeights = { earth: 0.35, walls: 0.15, north: 0.15, yard: 0.15, room: 0.1, checks: 0.1 }

const PART_NAMES: Record<PartKey, string> = {
  earth: 'Cut and fill',
  walls: 'Retaining walls',
  north: 'Living areas to the north',
  yard: 'Backyard',
  room: 'Room to the boundaries',
  checks: 'Checks',
}

/** Every side gets at least this much room (m) when the checks can't say what the setbacks are (no street side picked). */
const FALLBACK_SETBACK = 0.9
/** A backyard this big (m²) or bigger gets full marks: more lawn than that is a matter of taste. */
const YARD_GOAL = 80
/** A backyard narrower than this (m) isn't one: a side passage doesn't count. */
const YARD_MIN_SIDE = 3
/** Finished ground steeper than this (rise over run) isn't flat enough for a yard: 1 in 8. */
const YARD_FLAT = 0.125
/** Living windows within this of north (degrees) count in full; square to north, not at all. */
const NORTH_FULL = 20

/** The checks that are setbacks: a fail on one rules the spot out. */
const SETBACK_ID = /^(hc|da)-(front|side|rear|side-rear)$/

export interface SpotPart {
  key: PartKey
  name: string
  /** 0 (poor) to 100 (good), unrounded so near-ties still sort (shown to the whole number). */
  score: number
  weight: number
  /** What it found, in plain words. */
  words: string
}

export interface SpotScore {
  /** Where the middle of the house sits, in the survey's local frame. */
  at: Vec2
  /** The house's turn (anticlockwise from east, degrees), as Placement.rotation. */
  rotation: number
  /** The placement to save: the house there, its floor where it balances. */
  placement: Placement
  /** The lowest floor's RL there. */
  floor: number
  total: number
  parts: SpotPart[]
  cut: number
  fill: number
  /** Failing checks, from the quick pass (without the driveway's) or, for the finalists, every check. */
  fails: number
  /** Worked out on the whole plan, as it will be with the house there (./finalists.ts). */
  checked?: boolean
  /** Only the place the house is in now can have it: it runs outside the lot, or stands inside a setback. */
  misfit?: 'outside' | 'setback'
}

/** What every candidate is scored against, worked out once per search. */
export interface SpotSetup {
  plan: Plan
  survey: Pick<Survey, 'origin' | 'boundary'>
  /** The ground at a cell of a metre or so. */
  coarse: Heightfield
  /** Every level's outline, in the house frame. */
  rings: Vec2[][]
  /** The outlines over a lower level (an upper floor), which some setbacks measure apart. */
  upper: Vec2[][]
  /** The lowest level's outline. */
  ground: Vec2[][]
  /** The middle of the house, house frame: what sits on each spot tried. */
  mid: Vec2
  /** The house's levelled ground at today's floor, in the house frame: it goes to each spot tried. */
  platforms: Platform[]
  /**
   * Concrete slabs and levelled gardens that stay where they are on the block when the house moves
   * (they touch nothing that goes with it, src/plan/moveHouse.ts), as Move the house here leaves
   * them: in the survey frame, never moved. One with its own level keeps it (fixed); the rest follow the floor.
   */
  staying: Platform[]
  opts: EarthworksOptions
  /** The living areas' windows, outward in the house frame, by width. */
  living: { out: Vec2; weight: number }[]
  livingByWindows: boolean
  /** Degrees from the survey's north to true north. */
  trueNorth: number
  lotArea: number
  footprint: number
  /** The checks on the house where it is now, to try each spot's setbacks against; null when they can't be measured. */
  measures: Measures | null
  weights: SpotWeights
  /** For working the finalists out on the whole plan. */
  full?: SpotSite
}

/** What Review › Checks counts with besides the plan, and the block itself. */
export interface SpotSite {
  survey: Survey
  terrain: Terrain
  trees: CheckTree[]
  dem: boolean
  planning: PlanningFacts | null
  /** True north from the block's place on the map, and the day, for the winter sun. */
  mapNorth: MapNorth | null
  date: SunDate
}

const outlinesOf = (plan: Plan, levelId: string) => buildingOutline(planarFaces(houseWalls(plan.walls.filter(w => w.level === levelId)))).outlines

/** The ground again at about `cell` metres over the block, so each try is quick. */
function coarseGround(natural: Heightfield, boundary: Vec2[], cell: number): Heightfield {
  if (natural.cell >= cell) return natural
  const b = bounds(boundary)
  const x0 = Math.floor(b.minX / cell) * cell - cell
  const y0 = Math.floor(b.minY / cell) * cell - cell
  const nx = Math.ceil((b.maxX - x0) / cell) + 2
  const ny = Math.ceil((b.maxY - y0) / cell) + 2
  const z = new Float32Array(nx * ny)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = natural.sample(x0 + i * cell, y0 + j * cell)
  return new Heightfield(x0, y0, cell, nx, ny, z)
}

/** The coarse grid's cell for a lot this big: about 1500 cells over the block, 0.5 m to 2 m. */
const coarseCell = (lotArea: number) => Math.min(2, Math.max(0.5, Math.round(Math.sqrt(lotArea / 1500) * 4) / 4))

export interface SetupInput {
  plan: Plan
  survey: Survey | Pick<Survey, 'origin' | 'boundary'>
  natural: Heightfield
  /** With the full survey and terrain, the setbacks and checks are the app's own. */
  terrain?: Terrain
  trees?: CheckTree[]
  dem?: boolean
  planning?: PlanningFacts | null
  mapNorth?: MapNorth | null
  weights?: Partial<SpotWeights>
  /**
   * Degrees from the survey's north to true north, as the sun takes it (src/sun/location.ts
   * locationOf: from the map fit once the block is placed). Left out, the plan's own.
   */
  north?: number
}

/** Everything a search needs, or null when there's no house outline to place. */
export function spotSetup({ plan, survey, natural, terrain, trees = [], dem = false, planning = null, mapNorth = null, weights, north }: SetupInput): SpotSetup | null {
  const levels = sortedLevels(plan)
  const byLevel = levels.map(l => outlinesOf(plan, l.id))
  const rings = byLevel.flat()
  if (!rings.length || survey.boundary.length < 3) return null
  const stack = stacking(byLevel)
  const upper = byLevel.filter((_, i) => stack.over[i]).flat()
  const ground = byLevel.find(r => r.length) ?? []
  const mid = ringsCentre(rings)!
  const origin = survey.origin
  // Laid out with the house frame as the site frame, so each try only moves the rings.
  const home: Plan = { ...plan, placement: { ...plan.placement, e: origin[0], n: origin[1], rotation: 0 } }
  const lotArea = Math.abs(signedArea(survey.boundary))
  // A slab or levelled garden that nothing ties to the house is left where it is by a move.
  const carried = thingsWithHouse(plan)
  const left = new Map(plan.areas.filter(a => levelsGround(a) && !carried.has(a.id)).map(a => [slabPlatformId(a.id), a]))
  let measures: Measures | null = null
  const full = terrain && 'contours' in survey ? { survey: survey as Survey, terrain, trees, dem, planning, mapNorth, date: winterDay() } : undefined
  if (full) {
    try {
      measures = measure({ plan, survey: full.survey, terrain: full.terrain, earth: null, trees, dem })
    } catch {
      measures = null
    }
  }
  return {
    plan,
    survey: { origin, boundary: survey.boundary },
    coarse: coarseGround(natural, survey.boundary, coarseCell(lotArea)),
    rings,
    upper,
    ground,
    mid,
    platforms: earthworksPlatforms(home, origin).filter(p => !p.ramp && !left.has(p.id ?? '')),
    staying: left.size ? earthworksPlatforms(plan, origin).flatMap(p => {
      const a = left.get(p.id ?? '')
      return !a ? [] : a.rl !== undefined ? [{ ...p, fixed: true }] : [p]
    }) : [],
    opts: earthworksOf(plan),
    ...livingOf(home),
    trueNorth: north ?? plan.location?.trueNorth ?? 0,
    lotArea,
    footprint: unionArea(rings),
    measures,
    weights: { ...DEFAULT_WEIGHTS, ...weights },
    full,
  }
}

/** The living rooms' windows and glass doors to the outside, or (none drawn) which side of the house each living room is on. */
function livingOf(home: Plan): Pick<SpotSetup, 'living' | 'livingByWindows'> {
  const rooms = home.rooms.filter(isLiving)
  const out: SpotSetup['living'] = []
  for (const r of rooms) {
    for (const w of roomWindows(home, r, [home.placement.e, home.placement.n])) {
      const o = home.openings.find(x => x.id === w.opening)
      out.push({ out: w.out, weight: o?.width ?? 1 })
    }
  }
  if (out.length) return { living: out, livingByWindows: true }
  const rings = home.levels.flatMap(l => outlinesOf(home, l.id))
  const mid = ringsCentre(rings)
  if (!mid) return { living: [], livingByWindows: false }
  for (const r of rooms) {
    const d: Vec2 = [r.at[0] - mid[0], r.at[1] - mid[1]]
    const l = Math.hypot(d[0], d[1])
    if (l > 0.5) out.push({ out: [d[0] / l, d[1] / l], weight: 1 })
  }
  return { living: out, livingByWindows: false }
}

/** The placement that puts the house's middle on `at` (survey frame), turned to `rotation`. */
export function placementAt(setup: Pick<SpotSetup, 'mid' | 'survey'>, at: Vec2, rotation: number, ffl: number): Placement {
  const t = (rotation * Math.PI) / 180
  const [mx, my] = setup.mid
  const o = setup.survey.origin
  const e = at[0] + o[0] - (mx * Math.cos(t) - my * Math.sin(t))
  const n = at[1] + o[1] - (mx * Math.sin(t) + my * Math.cos(t))
  return { e: Math.round(e * 100) / 100, n: Math.round(n * 100) / 100, rotation: Math.round(rotation * 10) / 10, ffl }
}

/** The plan with the house moved to a spot, its floor where the spot puts it. */
export function spotPlan(plan: Plan, spot: Pick<SpotScore, 'placement' | 'floor'>): Plan {
  return setHouseFloor({ ...plan, placement: { ...plan.placement, e: spot.placement.e, n: spot.placement.n, rotation: spot.placement.rotation } }, spot.floor)
}

const round20 = (v: number) => Math.round(v * 20) / 20
const m3 = (v: number) => `${Math.round(v)} m³`

/** Natural ground under the lowest floor, on average: where the floor starts before it's balanced. */
function midGround(setup: SpotSetup, pl: Placement): number {
  const g = setup.coarse
  let t = 0
  let n = 0
  for (const ring of setup.ground) {
    const site = ring.map(p => toSite(p, pl, setup.survey.origin))
    for (const p of site) {
      t += g.sample(p[0], p[1])
      n++
    }
    const b = bounds(site)
    for (let x = b.minX + g.cell / 2; x < b.maxX; x += g.cell)
      for (let y = b.minY + g.cell / 2; y < b.maxY; y += g.cell) {
        if (!pointInPolygon(x, y, site)) continue
        t += g.sample(x, y)
        n++
      }
  }
  return n ? t / n : floorRL(setup.plan)
}

export interface SpotEarth {
  prep: PreparedEarthworks
  result: EarthworksResult
  platforms: Platform[]
  floor: number
  balanced: boolean
}

/** The cut and fill on the coarse ground for the house at `pl`, with the floor where cut and fill balance (to the 50 mm). */
export function spotEarth(setup: SpotSetup, pl: Placement): SpotEarth {
  const o = setup.survey.origin
  const now = floorRL(setup.plan)
  const start = midGround(setup, pl)
  const move = (ring: Vec2[]) => ring.map(p => toSite(p, pl, o))
  const platforms = [
    ...setup.platforms.map(p => ({ ...p, include: p.include.map(move), exclude: p.exclude.map(move), level: p.fixed ? p.level : p.level + start - now })),
    // Left where they are on the block; one without its own level still follows the floor.
    ...setup.staying.map(p => (p.fixed ? p : { ...p, level: p.level + start - now })),
  ]
  const prep = prepareEarthworks(setup.coarse, setup.survey.boundary, platforms, setup.opts)
  const shift = quickBalance(prep, padArea(platforms))
  const floor = round20(start + (shift ?? 0))
  return { prep, result: evaluateEarthworks(prep, floor - start), platforms, floor, balanced: shift !== null }
}

const padArea = (platforms: Platform[]) => Math.max(1, platforms.reduce((t, p) => t + p.include.reduce((a, r) => a + Math.abs(signedArea(r)), 0), 0))

/** How far the earthworks can be raised or lowered to balance (m), as balancingShift. */
const BALANCE_RANGE = 6
/** A shift this near an end of the range (m) may be the steps piling up against it. */
const EDGE = 0.1

/**
 * The raise (or drop) of the house's levelled ground that balances cut and fill, to about 20 mm:
 * the same answer as balancingShift, found in a handful of tries instead of forty (the floor is
 * set to the 50 mm anyway), since thousands of spots are balanced in one search. Null when they
 * can't balance within BALANCE_RANGE.
 */
export function quickBalance(prep: PreparedEarthworks, area: number): number | null {
  if (!prep.platforms.some(p => !p.fixed)) return null
  const f = (s: number) => {
    const r = evaluateEarthworks(prep, s)
    return r.fill - r.cut
  }
  // Fill less cut only grows as the ground is raised: a secant step, kept inside the bracket.
  let lo = -BALANCE_RANGE
  let hi = BALANCE_RANGE
  let s = 0
  let v = f(0)
  if (Math.abs(v) < 0.5) return 0
  let s1 = Math.max(lo, Math.min(hi, -v / area))
  for (let i = 0; i < 10; i++) {
    if (v < 0) lo = Math.max(lo, s)
    else hi = Math.min(hi, s)
    const v1 = f(s1)
    if (Math.abs(v1) < 0.5) return s1
    if (Math.abs(s1 - s) < 0.02) {
      // Steps piling up against the end of the range the balance lies beyond: it may not balance
      // in range at all. One more try, at that end, only for such a spot.
      const end = v1 < 0 ? BALANCE_RANGE : -BALANCE_RANGE
      if (Math.abs(end - s1) >= EDGE) return s1
      const atEnd = s1 === end ? v1 : f(end)
      return (v1 < 0 ? atEnd < 0 : atEnd > 0) ? null : s1
    }
    if (v1 < 0) lo = Math.max(lo, s1)
    else hi = Math.min(hi, s1)
    let next = v1 !== v ? s1 - (v1 * (s1 - s)) / (v1 - v) : (lo + hi) / 2
    if (!(next > lo && next < hi)) next = (lo + hi) / 2
    s = s1
    v = v1
    s1 = next
  }
  if (f(-BALANCE_RANGE) > 0 || f(BALANCE_RANGE) < 0) return null
  return (lo + hi) / 2
}

/**
 * The largest flat open rectangle left on the block (m²): cells inside the lot, outside the house,
 * where the finished ground is flatter than YARD_FLAT, at least YARD_MIN_SIDE across each way.
 */
function yardArea(result: EarthworksResult, inside: Uint8Array, house: Vec2[][]): number {
  const g = result.grid
  const { nx, ny, cell } = g
  const open = new Uint8Array(nx * ny)
  const boxes = house.map(bounds)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i
      if (!inside[k]) continue
      const x = g.x0 + i * cell
      const y = g.y0 + j * cell
      if (house.some((r, n) => x >= boxes[n].minX && x <= boxes[n].maxX && y >= boxes[n].minY && y <= boxes[n].maxY && pointInPolygon(x, y, r))) continue
      const dx = i > 0 && i < nx - 1 ? (g.z[k + 1] - g.z[k - 1]) / (2 * cell) : 0
      const dy = j > 0 && j < ny - 1 ? (g.z[k + nx] - g.z[k - nx]) / (2 * cell) : 0
      if (Math.hypot(dx, dy) <= YARD_FLAT) open[k] = 1
    }
  return maxRectangle(open, nx, ny, Math.max(1, Math.ceil(YARD_MIN_SIDE / cell - 1e-9))) * cell * cell
}

/** Cells in the largest all-open rectangle at least `min` cells each way (the stack-of-bars method, row by row). */
export function maxRectangle(open: Uint8Array, nx: number, ny: number, min: number): number {
  const h = new Int32Array(nx)
  const stack: number[] = []
  let best = 0
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) h[i] = open[j * nx + i] ? h[i] + 1 : 0
    stack.length = 0
    for (let i = 0; i <= nx; i++) {
      const cur = i < nx ? h[i] : 0
      while (stack.length && h[stack[stack.length - 1]] >= cur) {
        const top = stack.pop()!
        const height = h[top]
        const width = stack.length ? i - stack[stack.length - 1] - 1 : i
        if (height >= min && width >= min) best = Math.max(best, height * width)
      }
      stack.push(i)
    }
  }
  return best
}

/** How well the living areas face north with the house turned to `rotation` (0 to 1), or null with no living areas. */
export function northShare(setup: Pick<SpotSetup, 'living' | 'trueNorth'>, rotation: number): number | null {
  if (!setup.living.length) return null
  const t = (rotation * Math.PI) / 180
  const full = Math.cos((NORTH_FULL * Math.PI) / 180)
  let got = 0
  let all = 0
  for (const { out, weight } of setup.living) {
    const x = out[0] * Math.cos(t) - out[1] * Math.sin(t)
    const y = out[0] * Math.sin(t) + out[1] * Math.cos(t)
    // Bearing from the survey's north, then from true north.
    const b = ((Math.atan2(x, y) * 180) / Math.PI - setup.trueNorth) * (Math.PI / 180)
    got += weight * Math.min(1, Math.max(0, Math.cos(b)) / full)
    all += weight
  }
  return all ? got / all : null
}

export type Fit = { fits: true; clear: number[]; fails: number; fallback: boolean } | { fits: false; why: 'outside' | 'setback'; clear?: number[] }

/**
 * Whether the house fits at `pl`: inside the lot, and clear of every setback the checks ask for
 * (the app's own setback rows, run on the house there). Without a street side picked the checks
 * can't tell the sides apart, so every side gets FALLBACK_SETBACK instead.
 */
function fitAt(setup: SpotSetup, pl: Placement): Fit {
  const s = setup.survey as Survey
  if (outsideLot(setup.rings, pl, s).any) return { fits: false, why: 'outside' }
  const clear = boundaryClearances(setup.rings, pl, s)
  const dists = clear.map(signedClearance)
  const ms = setup.measures
  let fallback = !ms
  let fails = 0
  if (ms) {
    const up = setup.upper.length ? boundaryClearances(setup.upper, pl, s) : []
    const edges = ms.edges.map((e, i) => ({ ...e, clearance: clear[i] ? dists[i] : null, upperClearance: up[i] ? signedClearance(up[i]) : null, near: clear[i] ? ([clear[i].from, clear[i].to] as [Vec2, Vec2]) : undefined }))
    const results = runChecks({ ...ms, edges, outside: null }, ms.settings.pathway, activeCouncil(ms.settings)?.id ?? null)
    const setbacks = results.filter(r => SETBACK_ID.test(r.id))
    if (setbacks.some(r => r.status === 'fail')) return { fits: false, why: 'setback', clear: dists }
    fallback = !setbacks.length || setbacks.some(r => r.status === 'unknown')
    // Not the driveway's: with no earthworks worked out it's read off the natural ground, where it always fails.
    fails = results.filter(r => r.status === 'fail' && !isDriveCheck(r.id)).length
  }
  if (fallback && dists.some(d => d + 1e-6 < FALLBACK_SETBACK)) return { fits: false, why: 'setback', clear: dists }
  return { fits: true, clear: dists, fails, fallback }
}

const pctWords = (v: number) => `${Math.round(v * 100)}%`

/** What the ground parts of a score are read from: a spot's earthworks. */
interface GroundFacts {
  cut: number
  fill: number
  maxCut: number
  maxFill: number
  /** How many boundaries the works run into. */
  edges: number
  /** The largest flat open area left (m²). */
  yard: number
  /** What the first line says of the floor: "with the floor at RL 45.35 where cut and fill balance". */
  floorWords: string
  fails: number
}

type PartOf = (key: PartKey, score: number, words: string) => SpotPart
const partsWith = (w: SpotWeights): PartOf => (key, score, words) => ({ key, name: PART_NAMES[key], score: Math.max(0, Math.min(100, score)), weight: w[key], words })

/** The parts that depend on the ground worked out there, in the order they're listed (the others come between: scoreSpot). */
function groundParts(part: PartOf, footprint: number, g: GroundFacts, every: boolean): Record<'earth' | 'walls' | 'yard' | 'checks', SpotPart> {
  const { cut, fill, yard, edges, fails } = g
  const spare = Math.abs(cut - fill)
  const ref = Math.max(30, 0.3 * footprint)
  const deep = Math.max(g.maxCut, g.maxFill)
  const wallPenalty = Math.max(0, deep - WALL_LIKELY) / 1.5 + 0.25 * Math.min(edges, 2)
  return {
    // Earthworks: what's dug and filled, and what's carted in or away on top where they don't balance.
    earth: part(
      'earth',
      (100 * ref) / (ref + cut + fill + spare),
      `Digs about ${m3(cut)} and fills ${m3(fill)}${spare >= 1 ? `, ${m3(spare)} ${cut > fill ? 'to cart away' : 'to bring in'}` : ''}, ${g.floorWords}.`,
    ),
    // Retaining walls: deeper than a batter is likely to be left, or the works reach a boundary.
    walls: part(
      'walls',
      deep <= WALL_LIKELY && !edges ? 100 : Math.min(80, 100 * (1 - wallPenalty)),
      deep <= WALL_LIKELY && !edges
        ? `No retaining wall likely: the ground is cut or filled ${(deep * 1000).toFixed(0)} mm at most.`
        : `A retaining wall is likely: ${deep > WALL_LIKELY ? `the ground is ${g.maxCut >= g.maxFill ? 'cut' : 'filled'} up to ${deep.toFixed(1)} m` : 'the cut and fill'}${edges ? `${deep > WALL_LIKELY ? ', and it' : ''} reaches ${edges === 1 ? 'a boundary' : `${edges} boundaries`}` : ''}.`,
    ),
    // The backyard: the biggest flat open rectangle left.
    yard: part(
      'yard',
      (100 * yard) / YARD_GOAL,
      yard > 0 ? `The largest flat open area left is about ${Math.round(yard)} m²${yard >= YARD_GOAL ? '' : ` (${YARD_GOAL} m² or more gets full marks)`}.` : `No flat open area at least ${YARD_MIN_SIDE} m across is left.`,
    ),
    checks: part('checks', 100 * Math.max(0, 1 - fails / 4), fails ? `${fails} check${fails === 1 ? '' : 's'} fail${fails === 1 ? 's' : ''} here${every ? ' (Review › Checks)' : ''}.` : `No check fails here${every ? '' : ' that moving the house changes'}.`),
  }
}

const totalOf = (parts: SpotPart[]): number => {
  const all = parts.reduce((t, p) => t + p.weight, 0)
  return all ? parts.reduce((t, p) => t + p.score * p.weight, 0) / all : 0
}

const siteRings = (rings: Vec2[][], pl: Placement, origin: Vec2) => rings.map(r => r.map(p => toSite(p, pl, origin)))

/** The score for the house's middle at `at` turned to `rotation`, or why it doesn't fit there. `anyway`: score it even so (the place the house is in now). */
export function scoreSpot(setup: SpotSetup, at: Vec2, rotation: number): SpotScore | { fits: false; why: 'outside' | 'setback' }
export function scoreSpot(setup: SpotSetup, at: Vec2, rotation: number, anyway: true): SpotScore
export function scoreSpot(setup: SpotSetup, at: Vec2, rotation: number, anyway = false): SpotScore | { fits: false; why: 'outside' | 'setback' } {
  const pl0 = placementAt(setup, at, rotation, setup.plan.placement.ffl)
  const fit = fitAt(setup, pl0)
  if (!fit.fits && !anyway) return { fits: false, why: fit.why }
  const clear = fit.clear ?? boundaryClearances(setup.rings, pl0, setup.survey as Survey).map(signedClearance)
  const fallback = fit.fits && fit.fallback
  const fails = fit.fits ? fit.fails : 0
  const earth = spotEarth(setup, pl0)
  const { result } = earth
  const part = partsWith(setup.weights)
  const floorAt = `with the floor at RL ${earth.floor.toFixed(2)}`
  const ground = groundParts(part, setup.footprint, {
    cut: result.cut,
    fill: result.fill,
    maxCut: result.maxCut,
    maxFill: result.maxFill,
    edges: result.boundaryEdges.length,
    yard: yardArea(result, earth.prep.inside, siteRings(setup.rings, pl0, setup.survey.origin)),
    floorWords: earth.balanced ? `${floorAt} where cut and fill balance` : `${floorAt}, the ground in the middle of the house (they can’t balance here)`,
    fails,
  }, false)

  // The living areas' windows to the north.
  const north = northShare(setup, rotation)
  const northPart = part(
    'north',
    north === null ? 50 : 100 * north,
    north === null
      ? 'No living areas are marked, so every turn counts the same here.'
      : `${setup.livingByWindows ? 'The living areas’ windows and glass doors face' : 'The living areas sit on the side facing'} north ${pctWords(north)} of the way (a north-facing living area gets the winter sun).`,
  )
  // Room all round: each side's gap counts less the bigger it is, so an even spread does best.
  const room = clear.length ? clear.reduce((t, d) => t + (1 - Math.exp(-Math.max(0, d) / 4)), 0) / clear.length : 0
  const closest = Math.min(...clear)
  const roomPart = part(
    'room',
    100 * room,
    !fit.fits
      ? fit.why === 'outside'
        ? 'Part of the house is outside the lot.'
        : `${closest.toFixed(1)} m to the nearest boundary, inside a setback the checks ask for.`
      : `${closest.toFixed(1)} m to the nearest boundary${fallback ? ` (without the street side picked, each side keeps at least ${FALLBACK_SETBACK} m)` : ', clear of the setbacks the checks ask for'}.`,
  )
  const parts = [ground.earth, ground.walls, northPart, ground.yard, roomPart, ground.checks]
  const placement = { ...pl0, ffl: setHouseFloor({ ...setup.plan, placement: pl0 }, earth.floor).placement.ffl }
  return { at, rotation, placement, floor: earth.floor, total: totalOf(parts), parts, cut: result.cut, fill: result.fill, fails, ...(fit.fits ? {} : { misfit: fit.why }) }
}

/** What working a spot out on the whole plan found (./finalists.ts), with the plan's own earthworks there. */
export interface PlanFacts extends Omit<GroundFacts, 'yard'> {
  result: EarthworksResult
  inside: Uint8Array
}

/** What a score's ground parts need of the search's setup. */
export type SpotBasis = Pick<SpotSetup, 'rings' | 'footprint' | 'weights'>

/** A spot's score again from what the whole plan has there: its cut and fill, walls, backyard and checks. The rest of it stands. */
export function withPlanFacts(spot: SpotScore, basis: SpotBasis, origin: Vec2, facts: PlanFacts): SpotScore {
  const yard = yardArea(facts.result, facts.inside, siteRings(basis.rings, spot.placement, origin))
  const now: Partial<Record<PartKey, SpotPart>> = groundParts(partsWith(basis.weights), basis.footprint, { ...facts, yard }, true)
  const parts = spot.parts.map(p => now[p.key] ?? p)
  return { ...spot, parts, cut: facts.cut, fill: facts.fill, fails: facts.fails, checked: true, total: totalOf(parts) }
}

/** The place the house is in now, its floor where it is, scored even where it wouldn't count (`misfit`). */
export function presentSpot(setup: SpotSetup): SpotScore {
  const { plan, survey } = setup
  const quick = scoreSpot(setup, toSite(setup.mid, plan.placement, survey.origin), plan.placement.rotation, true)
  // Its own placement and floor, not rounded or balanced as a spot tried is.
  return { ...quick, placement: plan.placement, floor: floorRL(plan) }
}

/** The turns worth trying: square to the block's longest side, 15° either way, and each a quarter turn round; and the house's own turn. */
export function turnsToTry(boundary: Vec2[], current: number): number[] {
  let longest = 0
  let angle = 0
  boundary.forEach((p, i) => {
    const q = boundary[(i + 1) % boundary.length]
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (len > longest) {
      longest = len
      angle = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI
    }
  })
  const tidy = (r: number) => {
    let v = r % 360
    if (v <= -180) v += 360
    if (v > 180) v -= 360
    return Math.round(v * 10) / 10 + 0
  }
  const out: number[] = []
  const add = (r: number) => {
    const t = tidy(r)
    if (!out.some(o => Math.abs(tidy(o - t)) < 0.5)) out.push(t)
  }
  for (let k = 0; k < 4; k++) for (const d of [0, -15, 15]) add(angle + d + k * 90)
  add(current)
  return out
}

/** The spots to try: a grid over the block from its middle, every `step` metres, inside the lot. */
export function spotsToTry(boundary: Vec2[], step: number): Vec2[] {
  const c = centroidOf(boundary)
  const b = bounds(boundary)
  const out: Vec2[] = []
  const i0 = Math.floor((b.minX - c[0]) / step)
  const i1 = Math.ceil((b.maxX - c[0]) / step)
  const j0 = Math.floor((b.minY - c[1]) / step)
  const j1 = Math.ceil((b.maxY - c[1]) / step)
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const p: Vec2 = [c[0] + i * step, c[1] + j * step]
      if (pointInPolygon(p[0], p[1], boundary)) out.push(p)
    }
  return out
}
