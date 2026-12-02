import type { Barrier, Platform } from '../lib/earthworks'
import { pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import type { WallStrip } from '../lib/terrainMesh'
import { floorTypeInfo, levelBuildsAs, onNaturalGround } from './floorTypes'
import { seatsOf, unseatedSpans } from './wallOnRetaining'
import { buildingOutline, faceAround, offsetPolygon, planarFaces, wallPolygons, type Face } from './geometry'
import {
  areaKind,
  areaTopRL,
  DEFAULT_BENCH,
  earthworksOf,
  FLOOR_STRUCTURE,
  floorRL,
  houseWalls,
  isRetaining,
  levelById,
  levelsGround,
  padLevelOf,
  SLAB_THICKNESS,
  slabBedOf,
  sortedLevels,
  toSite,
  wallDir,
  type Earthworks,
  type Plan,
  type SideLevel,
  type Wall,
} from './model'

/**
 * Outline of each enclosed space on a level (the lowest when none is given) that sits on piers
 * (or another floor that leaves the ground natural), out to the outside of its walls: a room built
 * that way, and, on a level whose own floor is, every space without a room that says otherwise.
 * So a level set to piers is on piers as soon as it has an outline, room names or not.
 */
export function pierOutlines(plan: Plan, levelId = sortedLevels(plan)[0]?.id): Vec2[][] {
  if (levelId === undefined) return []
  const faces = planarFaces(plan.walls.filter(w => w.level === levelId))
  const own = levelBuildsAs(plan, levelId)
  const levelNatural = own !== 'framed' && floorTypeInfo(own).ground === 'natural'
  const rooms = plan.rooms.filter(r => r.level === levelId)
  const natural = new Set<Face>()
  const padded = new Set<Face>()
  for (const r of rooms) {
    const f = faceAround(r.at, faces)
    if (f) (onNaturalGround(plan, r) ? natural : padded).add(f)
  }
  if (levelNatural) for (const f of faces) if (f.area > 0 && !padded.has(f)) natural.add(f)
  return [...natural].map(f =>
    offsetPolygon(
      f.pts,
      f.thickness.map(t => -t / 2),
    ),
  )
}

/** The earthworks' names for the house's own levelled ground, so it can be told from the rest. */
export const PAD_ID = 'pad'
export const PIERS_ID = 'piers'

/**
 * The lowest level's pad and piers keep the plain names; another level built on the ground (a
 * split level) has its own, after its level: "pad:<level id>".
 */
export const padId = (plan: Plan, levelId: string) => (sortedLevels(plan)[0]?.id === levelId ? PAD_ID : `${PAD_ID}:${levelId}`)
export const piersId = (plan: Plan, levelId: string) => (sortedLevels(plan)[0]?.id === levelId ? PIERS_ID : `${PIERS_ID}:${levelId}`)

/** Is this one of the house's own pads (any level's)? */
export const isPadId = (id: string | undefined) => id === PAD_ID || !!id?.startsWith(`${PAD_ID}:`)

/** Is this the ground kept clear under a floor on piers (any level's)? */
export const isPiersId = (id: string | undefined) => id === PIERS_ID || !!id?.startsWith(`${PIERS_ID}:`)
export const BENCH_PREFIX = 'bench:'
export const slabPlatformId = (areaId: string) => `slab:${areaId}`

/**
 * RL of the levelled ground under a floor's slab: the house pad, the slab's bed (Under the floor, by the level's floor type)
 * below the floor. With no level given (or one that isn't in the plan), the lowest floor's.
 */
export const housePadRL = (plan: Plan, levelId?: string) => {
  const id = levelId !== undefined && levelById(plan, levelId) ? levelId : undefined
  return floorRL(plan, id) - slabBedOf(plan, id)
}

/**
 * The RL a side of a retaining wall is levelled to. 'pad' is the pad of the level the wall is beside
 * (padLevelOf), so a wall beside an upper split level is levelled to that level's floor, not the lowest one's.
 */
export const sideRL = (plan: Plan, level: SideLevel, wallLevel?: string) => (level === 'pad' ? housePadRL(plan, wallLevel) : level)

/**
 * The level ground beside one face of a retaining wall, in the house frame: from the wall's
 * centreline out past its face by `bench`, along its whole length.
 */
export function benchRing(w: Pick<Wall, 'a' | 'b' | 'thickness'>, side: 'left' | 'right', bench: number): Vec2[] {
  const d = wallDir(w)
  const s = side === 'left' ? 1 : -1
  const n: Vec2 = [-d[1] * s, d[0] * s]
  const out = w.thickness / 2 + bench
  const at = (p: Vec2, o: number): Vec2 => [p[0] + n[0] * o, p[1] + n[1] * o]
  const ring = [at(w.a, 0), at(w.b, 0), at(w.b, out), at(w.a, out)]
  // Counter-clockwise, like the other outlines.
  return side === 'left' ? ring : ring.reverse()
}

/** Level ground beside retaining walls that have a level set for a side, in the survey's local frame. */
export function retainingBenches(plan: Plan, origin: Vec2): Platform[] {
  const out: Platform[] = []
  for (const w of plan.walls) {
    const r = w.retain
    if (!isRetaining(w) || !r) continue
    const low = r.high === 'left' ? 'right' : 'left'
    for (const [side, level, bench] of [
      [r.high, r.highLevel, r.highBench],
      [low, r.lowLevel, r.lowBench],
    ] as const) {
      if (level === undefined) continue
      out.push({
        id: `${BENCH_PREFIX}${w.id}:${side}`,
        include: [benchRing(w, side, Math.max(bench ?? DEFAULT_BENCH, MIN_BENCH)).map(p => toSite(p, plan.placement, origin))],
        exclude: [],
        level: sideRL(plan, level, padLevelOf(plan, w)),
        fill: true,
        margin: 0,
        // The house pad wins where they meet; a bench at the pad follows the floor when it's balanced.
        soft: true,
        fixed: level !== 'pad',
      })
    }
  }
  return out
}

/** How far past a retaining wall's face the house has to carry on for the wall to stand in its wall line (m). */
const PAD_STOP_DEPTH = 0.5

/**
 * Where a retaining wall stands in the house's own wall line, the pad stops at the wall. The house's
 * outline runs to the outside of its walls, so without this the strip of pad just past the wall's
 * line (the house wall's outer skin) would level the open side too, and the wall would hold nothing.
 * One strip for each such wall: from its centreline out past its face, on the side away from the house.
 */
function padStops(plan: Plan, level: string, outlines: Vec2[][]): Vec2[][] {
  const inHouse = (p: Vec2) => outlines.some(r => pointInPolygon(p[0], p[1], r))
  const out: Vec2[][] = []
  for (const w of plan.walls) {
    if (!isRetaining(w) || padLevelOf(plan, w) !== level) continue
    const d = wallDir(w)
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
    if (len < 1e-3) continue
    const reaches = (side: 'left' | 'right', reach: number) => {
      const n: Vec2 = side === 'left' ? [-d[1], d[0]] : [d[1], -d[0]]
      return [0.25, 0.5, 0.75].some(f => inHouse([w.a[0] + d[0] * len * f + n[0] * reach, w.a[1] + d[1] * len * f + n[1] * reach]))
    }
    const deep = w.thickness / 2 + PAD_STOP_DEPTH
    const left = reaches('left', deep)
    // Both sides in the house: it's inside the house, and holds nothing. Neither: it's clear of the house.
    if (left === reaches('right', deep)) continue
    const away = left ? 'right' : 'left'
    // Only where the pad does run on past the wall's line: a wall just clear of the house changes nothing.
    if (!reaches(away, 0.01)) continue
    out.push(benchRing(w, away, PAD_STOP_DEPTH))
  }
  return out
}

/**
 * Outlines of a level's house walls that don't close into a room with the others (a wall on its
 * own, or the open side of a U), in the house frame. Such a wall has no floor round it, so it
 * stands on a strip footing of its own: earthworksPlatforms levels the ground under it, and the
 * 3D view draws the footing, instead of leaving the wall standing in the slope.
 */
export function openWallOutlines(plan: Plan, levelId: string, outlines = buildingOutline(planarFaces(plan.walls.filter(w => w.level === levelId))).outlines): Vec2[][] {
  const walls = houseWalls(plan.walls.filter(w => w.level === levelId))
  const polys = wallPolygons(walls)
  const inside = (p: Vec2) => outlines.some(r => pointInPolygon(p[0], p[1], r))
  const out: Vec2[][] = []
  for (const w of walls) {
    const poly = polys.get(w.id)
    if (!poly) continue
    let open = false
    for (let i = 1; i < 8 && !open; i++) {
      const f = i / 8
      open = !inside([w.a[0] + (w.b[0] - w.a[0]) * f, w.a[1] + (w.b[1] - w.a[1]) * f])
    }
    if (!open) continue
    // Standing on a retaining wall, the retaining wall is its footing: only the rest of it needs one.
    const spans = unseatedSpans(plan, w)
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
    if (spans.length === 1 && spans[0][0] < 0.01 && spans[0][1] > L - 0.01) out.push(poly)
    else for (const [t0, t1] of spans) out.push(stretchRing(w, t0, t1))
  }
  return out
}

/** The retaining walls a level's house walls stand on, as the lines its pad stops at (Platform.stopsAtWalls). */
function seatLines(plan: Plan, level: string, origin: Vec2): Pick<Platform, 'stopsAtWalls'> {
  const ids = new Set(seatsOf(plan).filter(s => plan.walls.find(w => w.id === s.wall)?.level === level).map(s => s.retaining))
  if (!ids.size) return {}
  return { stopsAtWalls: plan.walls.filter(w => ids.has(w.id)).map((w): Barrier => [toSite(w.a, plan.placement, origin), toSite(w.b, plan.placement, origin)]) }
}

/** A stretch of a wall's footprint, from t0 to t1 metres along it, as a ring. */
function stretchRing(w: Pick<Wall, 'a' | 'b' | 'thickness'>, t0: number, t1: number): Vec2[] {
  const d = wallDir(w)
  const h = w.thickness / 2
  const at = (t: number, o: number): Vec2 => [w.a[0] + d[0] * t - d[1] * o, w.a[1] + d[1] * t + d[0] * o]
  return [at(t0, -h), at(t1, -h), at(t1, h), at(t0, h)]
}

/** How finely an outline is read for whether other outlines cover it (m). */
const COVER_STEP = 0.5

/** Is the ring all inside `rings` (read about every half metre, just inside its edge)? */
function coveredBy(ring: Vec2[], rings: Vec2[][]): boolean {
  if (!rings.length || ring.length < 3) return false
  const xs = ring.map(p => p[0])
  const ys = ring.map(p => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const nx = Math.max(1, Math.ceil((x1 - x0) / COVER_STEP))
  const ny = Math.max(1, Math.ceil((y1 - y0) / COVER_STEP))
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= ny; j++) {
      // Pulled a few centimetres in from the box's edge, so a wall line shared with the level below counts as covered.
      const x = Math.min(Math.max(x0 + ((x1 - x0) * i) / nx, x0 + 0.05), x1 - 0.05)
      const y = Math.min(Math.max(y0 + ((y1 - y0) * j) / ny, y0 + 0.05), y1 - 0.05)
      if (pointInPolygon(x, y, ring) && !rings.some(r => pointInPolygon(x, y, r))) return false
    }
  return true
}

/** Narrowest level ground beside a retaining wall (m): enough to measure the wall's height on it. */
export const MIN_BENCH = 0.5

/**
 * The ground to level for the house: under slab-on-ground floors and concrete slabs,
 * plus enough clearance under floors on piers, and beside retaining walls given a level.
 * In the survey's local frame.
 */
export function earthworksPlatforms(plan: Plan, origin: Vec2): Platform[] {
  const pl = plan.placement
  const ew = earthworksOf(plan)
  const site = (ring: Vec2[]) => ring.map(p => toSite(p, pl, origin))
  const out: Platform[] = []
  // Every level built on the ground gets its own pad (and the gap under its piers). Where a level
  // sits over a lower one that is already on the ground, the lower one is what's under it there.
  const below: Vec2[][] = []
  for (const lv of sortedLevels(plan)) {
    const floor = floorRL(plan, lv.id)
    const outlines = buildingOutline(planarFaces(plan.walls.filter(w => w.level === lv.id))).outlines
    if (levelBuildsAs(plan, lv.id) === 'framed') {
      // A framed floor is framed over the ground, which is left as it is, but it needs the same gap
      // under its framing as a floor on piers: where the ground is higher than that (a split level's
      // upper wing over rising ground), it's cut back, right to the floor's edge and battered from
      // there: a framed floor has no slab edge to work round. Over a lower level on the ground, that
      // level is what's under it.
      const open = outlines.filter(r => !coveredBy(r, below))
      if (open.length) out.push({ id: piersId(plan, lv.id), include: open.map(site), exclude: below.map(site), level: floor - FLOOR_STRUCTURE - ew.subfloor, fill: false, margin: 0, ...seatLines(plan, lv.id, origin) })
      continue
    }
    const piers = pierOutlines(plan, lv.id)
    // Walls that don't close into a room stand on their own footings, levelled with the floor.
    const open = openWallOutlines(plan, lv.id, outlines)
    if (outlines.length || open.length) {
      const stops = padStops(plan, lv.id, outlines)
      out.push({ id: padId(plan, lv.id), include: [...outlines, ...open].map(site), exclude: [...piers, ...stops, ...below].map(site), level: floor - slabBedOf(plan, lv.id), fill: true, pad: true, ...seatLines(plan, lv.id, origin) })
    }
    if (piers.length) {
      out.push({ id: piersId(plan, lv.id), include: piers.map(site), exclude: below.map(site), level: floor - FLOOR_STRUCTURE - ew.subfloor, fill: false, ...seatLines(plan, lv.id, origin) })
    }
    below.push(...outlines)
  }
  // Concrete slabs, on their bed; a levelled lawn or garden bed is its own finished ground.
  for (const a of plan.areas) {
    if (!levelsGround(a) || a.pts.length < 3) continue
    if (a.rl === undefined && !levelById(plan, a.level)) continue
    const top = areaTopRL(plan, a)
    out.push({ id: slabPlatformId(a.id), include: [site(a.pts)], exclude: [], level: areaKind(a) === 'slab' ? top - SLAB_THICKNESS : top, fill: true })
  }
  out.push(...retainingBenches(plan, origin))
  return out
}

/** The step between two of the house's pads where they meet: a vertical edge that has to be retained. */
export interface PadStep {
  /** Its line in the survey's local frame, with the lower pad on its left. */
  a: Vec2
  b: Vec2
  /** The two pads (their platform ids) and their levels (RL). */
  lowId: string
  highId: string
  low: number
  high: number
}

/** Pads whose levels differ by less than this meet without a step worth a wall (m). */
const MIN_STEP = 0.15
/** How finely a pad's edge is read for where another pad lies beside it (m). */
const STEP_PROBE = 0.05

/**
 * Where two of the house's pads at different levels meet (a split level's slab beside a lower
 * one): along the lower pad's edge wherever the higher pad's own ground is just past it. The
 * earthworks stop each pad at that line (Platform.pad), so the step is a retained edge.
 */
export function padSteps(platforms: Platform[]): PadStep[] {
  const pads = platforms.filter(p => p.pad && p.id)
  const on = (p: Platform, q: Vec2) => p.include.some(r => pointInPolygon(q[0], q[1], r)) && !p.exclude.some(r => pointInPolygon(q[0], q[1], r))
  const out: PadStep[] = []
  for (const low of pads) {
    for (const high of pads) {
      if (high.level - low.level < MIN_STEP) continue
      for (const ring of low.include) {
        const ccw = signedArea(ring) > 0
        for (let i = 0; i < ring.length; i++) {
          // Walked with the lower pad on the left.
          const a = ccw ? ring[i] : ring[(i + 1) % ring.length]
          const b = ccw ? ring[(i + 1) % ring.length] : ring[i]
          const len = Math.hypot(b[0] - a[0], b[1] - a[1])
          if (len < 2 * STEP_PROBE) continue
          const d: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
          const n = Math.round(len / STEP_PROBE)
          let from = -1
          for (let k = 0; k <= n; k++) {
            const t = ((k + 0.5) / n) * len
            const m: Vec2 = [a[0] + d[0] * t, a[1] + d[1] * t]
            // Outward is to the right. The lower pad just inside the edge, the higher one just outside.
            const step = k < n && on(low, [m[0] - d[1] * 0.02, m[1] + d[0] * 0.02]) && on(high, [m[0] + d[1] * 0.02, m[1] - d[0] * 0.02])
            if (step && from < 0) from = k
            if (!step && from >= 0) {
              const t0 = (from / n) * len
              const t1 = (k / n) * len
              if (t1 - t0 >= MIN_BENCH) out.push({ a: [a[0] + d[0] * t0, a[1] + d[1] * t0], b: [a[0] + d[0] * t1, a[1] + d[1] * t1], lowId: low.id!, highId: high.id!, low: low.level, high: high.level })
              from = -1
            }
          }
        }
      }
    }
  }
  return mergeSteps(out)
}

/**
 * Pieces of one step that carry straight on from each other (the pad's outline has a corner on the
 * line, where another part of the house meets it) joined into one: one wall, listed and tagged once (CE-11).
 */
export function mergeSteps(steps: PadStep[]): PadStep[] {
  const out = steps.map(x => ({ ...x }))
  const near = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02
  const dir = (x: PadStep): Vec2 => {
    const l = Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) || 1
    return [(x.b[0] - x.a[0]) / l, (x.b[1] - x.a[1]) / l]
  }
  let joined = true
  while (joined) {
    joined = false
    for (let i = 0; i < out.length && !joined; i++)
      for (let j = 0; j < out.length && !joined; j++) {
        const x = out[i]
        const y = out[j]
        if (i === j || x.lowId !== y.lowId || x.highId !== y.highId || !near(x.b, y.a)) continue
        const [dx, dy] = [dir(x), dir(y)]
        if (dx[0] * dy[0] + dx[1] * dy[1] < 0.9998) continue
        out[i] = { ...x, b: y.b }
        out.splice(j, 1)
        joined = true
      }
  }
  return out
}

/** What a floor on piers does to the ground, in words; the gap is the one earthworksPlatforms cuts to. */
export function piersGroundNote(ew: Earthworks): string {
  return `A floor on piers leaves the ground as it is, except where it's less than ${Math.round(ew.subfloor * 1000)} mm under the floor framing; that ground is cut back to leave room underneath.`
}

/** Retaining walls, as lines in the survey's local frame that cut and fill stops at. */
export function earthworksBarriers(plan: Plan, origin: Vec2): Barrier[] {
  return plan.walls.filter(isRetaining).map(w => [toSite(w.a, plan.placement, origin), toSite(w.b, plan.placement, origin)])
}

/** Retaining walls' footprints in the survey's local frame, so the 3D ground keeps each wall's step inside it. */
export function retainingStrips(plan: Plan, origin: Vec2): WallStrip[] {
  return plan.walls.filter(isRetaining).map(w => ({ a: toSite(w.a, plan.placement, origin), b: toSite(w.b, plan.placement, origin), half: w.thickness / 2 }))
}

/** Grid spacing (m) that cutUnderPiers reads the ground at. */
const PIER_PROBE = 0.5

/**
 * How deep the ground has to be dug out under a floor on piers inside `rings` (house frame, on
 * `levelId`) to keep the gap under its framing: the most the natural ground rises above
 * the floor, less the framing and the gap. 0 when it's clear everywhere.
 */
export function cutUnderPiers(plan: Plan, levelId: string, rings: Vec2[][], origin: Vec2, ground: { sample: (x: number, y: number) => number }): number {
  const ew = earthworksOf(plan)
  const keep = floorRL(plan, levelId) - FLOOR_STRUCTURE - ew.subfloor
  let deepest = 0
  for (const ring of rings) {
    if (ring.length < 3) continue
    const xs = ring.map(p => p[0])
    const ys = ring.map(p => p[1])
    for (let x = Math.min(...xs) + PIER_PROBE / 2; x < Math.max(...xs); x += PIER_PROBE)
      for (let y = Math.min(...ys) + PIER_PROBE / 2; y < Math.max(...ys); y += PIER_PROBE) {
        if (!pointInPolygon(x, y, ring)) continue
        const s = toSite([x, y], plan.placement, origin)
        deepest = Math.max(deepest, ground.sample(s[0], s[1]) - keep)
      }
  }
  return deepest
}
