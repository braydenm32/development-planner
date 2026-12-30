// What the checks measure about the design, worked out once from the same helpers the
// rest of the app uses (CALM 8): floor areas from levelSummaries, the roof's height from
// roofAboveGround, distances to the boundary from boundaryClearances, retaining walls from
// retainingProfiles and the finished ground from the cut and fill.

import { drawingFacts, type DrawingFact } from './drawing'
import type { PlanningFacts } from '../map/planning'
import { evaluateEarthworks, groundSourceAt, prepWithout, type EarthworksResult, type PreparedEarthworks } from '../lib/earthworks'
import { bounds, closestOnRing, closestOnSegment, pointInPolygon, signedArea, unionArea, type Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { buildingOutline, planarFaces } from '../plan/geometry'
import { buildingHeight, floorAreasOf, levelSummaries, roomsTotal, sideLabel } from '../plan/keyNumbers'
import { areaKind, earthworksOf, fromSite, houseWalls, isRetaining, sortedLevels, toSite, wallLength, type Plan, type Wall } from '../plan/model'
import { coveredArea } from '../plan/hardGround'
import { driveLines, type DriveLine } from '../plan/crossing'
import { sweptPaths, type SweptImplied, type SweptPath } from '../plan/swept'
import { driveGround } from '../plan/driveway'
import { boundaryClearances, outsideLot, signedClearance, type BoundaryClearance } from '../plan/placement'
import { retainingProfiles } from '../plan/retaining'
import { retainingNames } from '../plan/wallNames'
import { runsById, wallCopies } from '../plan/retainJoin'
import { impliedWalls } from '../grading/implied'
import { clipSuggestions, keepOutOf, suggestedWalls } from '../grading/walls'
import type { WallStrip } from '../lib/terrainMesh'
import type { Earth } from '../plan/useEarthworks'
import { segmentsOf } from '../grading/suggest'
import { roofGeometry } from '../plan/roof'
import type { SunFacts } from '../sun/facts'
import { checkSettingsOf } from './councils'
import { earthSource, worksNearBoundary, type EarthSource, type NearBoundary } from './earthSources'
import { isPadId } from '../plan/platforms'
import { isPieceId } from '../plan/groundPieces'
import { leftOutOfChecks } from '../grading/counted'
import { worksOf, type Works, type WorksGround } from './trees'
import type { CheckSettings, CheckTree } from './types'

/** 'second' is the second street of a corner lot, once it's picked. */
export type EdgeRole = 'front' | 'rear' | 'side' | 'second'

export interface Edge {
  index: number
  /** "North side", as the Place panel names it. */
  label: string
  length: number
  role: EdgeRole
  a: Vec2
  b: Vec2
  /**
   * Shortest distance from the house (every level) to this edge (m); null with no house.
   * Negative by how far the house goes past the edge, out of the lot.
   */
  clearance: number | null
  /** The same from the upper floor: the levels that sit over a lower one (see stacking). */
  upperClearance: number | null
  /** Where that distance is measured: the house's closest point and the boundary's (site frame), so Checks can draw it on the plan. */
  near?: [Vec2, Vec2]
}

/** A spot on the changed ground (site frame), and what changed it there. */
export interface EarthSpot {
  at: Vec2
  /** How much the ground changes there (m): + fill, − cut. */
  dz: number
  source: EarthSource | null
}

export interface EarthNumbers {
  /** Deepest cut (m) by distance to the nearest boundary: within 1 m, 1 to 1.5 m, beyond 1.5 m. */
  cutNear: number
  cutMid: number
  cutFar: number
  /**
   * Deepest cut (m) within 1 m of any boundary, the front included, and further than that from every
   * boundary: for a council whose limit near the boundary counts the front too (CutFillRule.nearEdges).
   */
  cutNearAny: number
  cutFarAny: number
  /** Highest fill (m) outside the house's footprint. */
  fillOutside: number
  /** Deepest cut (m) outside the house's footprint (inside it, the house's walls retain it). */
  cutOutside: number
  /** Ground the works disturb: the cut and fill and the house's footprint (m²). */
  disturbed: number
  /** Closest any change to the ground (over 50 mm) comes to the boundary (m); null with none. */
  closestWorks: number | null
  /** Where that is, the nearest point on the boundary, and which boundary edge (by index). */
  closestAt: (EarthSpot & { boundary: Vec2; edge: number }) | null
  /** Where the highest fill outside the house is, and the deepest cut in each band from the boundary. */
  fillOutsideAt: EarthSpot | null
  cutNearAt: EarthSpot | null
  cutMidAt: EarthSpot | null
  cutFarAt: EarthSpot | null
  cutNearAnyAt: EarthSpot | null
  cutFarAnyAt: EarthSpot | null
  /** Each part of the design whose works come within 1 m of a side or rear boundary (the whole boundary when every edge counts), closest first. */
  nearBoundary: NearBoundary[]
  /** Whether the distances above leave out the front boundary (false: no street side set, or a battle-axe lot, so every boundary counts). */
  sideRearOnly: boolean
  maxCut: number
  maxFill: number
  cutBatter: number
  fillBatter: number
}

export interface WallNumbers {
  id: string
  /** Ground held back (m), and the closest the wall comes to the boundary (m). */
  height: number
  toBoundary: number
  /**
   * The closest it comes to a side or rear boundary (m), the edges earthNumbers counts: set only when
   * the front boundary is left out (a street side set, not a battle-axe lot); missing is toBoundary.
   */
  toSideRear?: number
  /** Its ends (site frame), for the spacing between walls and the pins on the plan. */
  a: Vec2
  b: Vec2
  /** Not drawn: a wall the earthworks imply (src/grading/implied.ts). */
  implied?: true
  /** A drawn wall's name, as Design › Ground › Retaining walls lists it ("West wall by Living"): the checks name walls the same way. */
  name?: string
  /** A drawn wall lying along another for most of its length (src/plan/retainJoin.ts): drawn twice, the other's id. */
  copyOf?: string
  /** A drawn wall that turns a corner is several stretches: the first stretch's id, the same on each, so counts say one wall as the list does. */
  run?: string
  /**
   * What it holds back with a drive's (or a pool's or tank's) own cut and fill counted too, where
   * that's more: what Design › Ground › Retaining walls and the strip say, since they measure the
   * ground as it will be. The checks leave those works out (checkedEarth), so they say both.
   */
  heightWithLeftOut?: number
}

export interface Measures {
  settings: CheckSettings
  /** Lot area inside the survey boundary (m²): what the Housing Code counts on a battle-axe lot. */
  lotArea: number
  edges: Edge[]
  /** The outside walls make a closed outline on some level: there's a house to measure. */
  hasHouse: boolean
  /** A roof that builds: the house's height is measured to its top, not the walls'. */
  hasRoof: boolean
  /** Rooms enclosed by walls, so the floor area inside the walls is known. */
  hasRooms: boolean
  /** The house reaches outside the lot: by how far (m), and whether none of it is inside. */
  outside: { by: number; all: boolean } | null
  /** Floor area to the outside of the walls, every level (m²). The rooms' own areas are a lower bound. */
  grossArea: number
  /**
   * Gross floor area as the rules count it (m²): inside the outside walls, less one car space of
   * garage (src/plan/keyNumbers.ts, floorAreasOf). `garageSpace` is what was left out.
   */
  gfa: number
  garageSpace: number
  /** Area the house covers in plan (m²). */
  footprint: number
  /** Area the house, slabs, driveways and decks cover together with the pools, tanks, hard paths and the like on the block (m², see src/plan/hardGround.ts). */
  hardArea: number
  /** Highest point of the house above the natural ground under it (m). */
  height: number
  /**
   * Storeys as the Codes SEPP counts them: the most levels stacked over any one point, so split
   * levels side by side on a slope are one storey (see stacking).
   */
  storeys: number
  /** Levels that have walls. */
  levels: number
  /** Mean slope of the block (%). */
  slopePct: number
  earth: EarthNumbers | null
  walls: WallNumbers[]
  /**
   * The walls the earthworks imply but nobody has drawn (vertical edges of the cut and fill, the
   * step between two pads): counted by the retaining wall rows as the strip and Costs count them.
   */
  implied: WallNumbers[]
  /** Every level's outline rings, in the survey's local frame. */
  outlines: Vec2[][]
  /** What's built, named, in the survey's local frame (the house, slabs, decks, driveways, retaining walls): what a tree's zone is measured against. */
  works: Works[]
  /** The natural and finished ground once there's cut or fill, for the trees' zones too. */
  ground: WorksGround
  trees: CheckTree[]
  /** The sun on 21 June (src/sun/facts.ts), once worked out; the sun checks wait for it. */
  sun?: SunFacts | null
  /** Each driveway on the lowest level, out to where it meets the street (src/plan/crossing.ts). */
  drives: DriveLine[]
  /** Each driveway's swept path: the design car driven in, and on a battle-axe lot turned round to leave forwards (src/plan/swept.ts). */
  swept?: SweptPath[]
  /** The implied walls the swept paths were measured against, so they can be measured again with other trees (src/checks/kept.ts). */
  sweptImplied?: SweptImplied[]
  /** A driveway with levels is in the cut and fill, and the earthworks and retaining wall rows leave its works out (see checkedEarth). */
  drivesLeftOut?: boolean
  /** The same for a pool or tank set in or on the ground. */
  piecesLeftOut?: boolean
  /**
   * What the NSW planning maps say about the placed lot (Site › Map), when it's placed and read:
   * its mapped height, floor space ratio and lot size feed the checks (src/checks/lep.ts).
   */
  planning?: PlanningFacts | null
  /** What's wrong with the drawing itself: things drawn twice, stairs that can't be walked (./drawing.ts). */
  drawing?: DrawingFact[]
}

/** Grid step (m) for finding where levels stack, and how far inside an outline a point must be to count. */
const STACK_STEP = 0.25
const STACK_INSET = 0.5

/**
 * Storeys as the Codes SEPP counts them (a storey is the space between one floor and the next
 * above it): the most levels stacked over any one point of the plan, not how many levels there
 * are. Split levels beside each other on a slope are one storey; a level over part of another
 * makes two there. Also which levels sit over a lower one, which are the upper floor.
 *
 * `outlinesBy` is each level's outline rings, lowest level first. A point counts for a level
 * only STACK_INSET inside its outline, so the strip where two split levels share a wall line
 * doesn't count as stacked.
 */
export function stacking(outlinesBy: Vec2[][][]): { storeys: number; over: boolean[] } {
  const over = outlinesBy.map(() => false)
  const pts = outlinesBy.flat(2)
  if (!pts.length) return { storeys: 0, over }
  const b = bounds(pts)
  const within = (p: Vec2, rings: Vec2[][]) => rings.some(r => pointInPolygon(p[0], p[1], r) && closestOnRing(p, r).dist >= STACK_INSET)
  let storeys = 0
  for (let x = b.minX + STACK_STEP / 2; x < b.maxX; x += STACK_STEP) {
    for (let y = b.minY + STACK_STEP / 2; y < b.maxY; y += STACK_STEP) {
      const here: number[] = []
      outlinesBy.forEach((rings, i) => {
        if (rings.length && within([x, y], rings)) here.push(i)
      })
      if (here.length > storeys) storeys = here.length
      for (const i of here.slice(1)) over[i] = true
    }
  }
  // A house too slim for the inset anywhere is still one storey.
  return { storeys: Math.max(storeys, 1), over }
}

/** The rear edge: the one set, or the one facing most nearly away from the front. */
export function rearEdgeOf(sides: { inward: Vec2 }[], front: number | undefined, rear: number | undefined): number | undefined {
  if (rear !== undefined && rear < sides.length) return rear
  if (front === undefined || front >= sides.length) return undefined
  const f = sides[front].inward
  let best = -1
  let bestDot = Infinity
  sides.forEach((s, i) => {
    if (i === front) return
    const d = s.inward[0] * f[0] + s.inward[1] * f[1]
    if (d < bestDot) {
      bestDot = d
      best = i
    }
  })
  return best < 0 ? undefined : best
}

/**
 * The Housing Code's earthworks limits (cl 3.30) measure from the side and rear boundaries only, so
 * the front boundary is left out when it's known. Without a street side, or on a battle-axe lot (whose
 * access side isn't a road frontage), every boundary counts: the safer reading. The cut is also
 * banded by distance to every boundary, for a council whose limit counts the front too.
 */
function earthNumbers(plan: Plan, origin: Vec2, prep: PreparedEarthworks, result: EarthworksResult, boundary: Vec2[], footprint: Vec2[][], front: number | undefined): EarthNumbers {
  const n = prep.natural
  const f = result.grid
  const counted = boundary.map((_, i) => i).filter(i => i !== front)
  /** The nearest side or rear boundary edge to a point, and how far. */
  const nearestEdge = (p: Vec2) => counted.reduce((b, i) => {
    const d = closestOnSegment(p, boundary[i], boundary[(i + 1) % boundary.length]).dist
    return d < b.d ? { d, i } : b
  }, { d: Infinity, i: -1 })
  // The front edge, when it's left out above: cut beside it still counts for a council that measures to any boundary.
  const frontSeg: [Vec2, Vec2] | null = front !== undefined && front < boundary.length ? [boundary[front], boundary[(front + 1) % boundary.length]] : null
  const out = { cutNear: 0, cutMid: 0, cutFar: 0, cutNearAny: 0, cutFarAny: 0, fillOutside: 0, cutOutside: 0, closestWorks: null as number | null, disturbed: 0 }
  // The nodes (by index) of each worst spot; what changed the ground there is looked up once, at the end.
  let closestK = -1
  let closestEdge = -1
  let fillK = -1
  const cutK = [-1, -1, -1]
  const cutAnyK = [-1, -1]
  const a = n.cell * n.cell
  // Only a point within the footprint's own box can be in the house: most of the block isn't.
  let [hx0, hy0, hx1, hy1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const r of footprint)
    for (const q of r) {
      hx0 = Math.min(hx0, q[0])
      hy0 = Math.min(hy0, q[1])
      hx1 = Math.max(hx1, q[0])
      hy1 = Math.max(hy1, q[1])
    }
  const inHouse = (p: Vec2) => p[0] >= hx0 && p[0] <= hx1 && p[1] >= hy0 && p[1] <= hy1 && footprint.some(r => pointInPolygon(p[0], p[1], r))
  // Ground under a retaining wall's own body is the wall, not the yard: a node there (on a wall
  // hard against the house, say) isn't fill or cut outside the house.
  const bodies = plan.walls.filter(isRetaining).map(w => ({ a: toSite(w.a, plan.placement, origin), b: toSite(w.b, plan.placement, origin), half: w.thickness / 2 + 0.01 }))
  const underWall = (p: Vec2) => bodies.some(w => closestOnSegment(p, w.a, w.b).dist <= w.half)
  for (let j = 0; j < n.ny; j++) {
    for (let i = 0; i < n.nx; i++) {
      const k = j * n.nx + i
      if (!prep.inside[k]) continue
      const dz = f.z[k] - n.z[k]
      const p: Vec2 = [n.x0 + i * n.cell, n.y0 + j * n.cell]
      if (Math.abs(dz) <= 0.05) {
        if (inHouse(p)) out.disturbed += a
        continue
      }
      out.disturbed += a
      const near = nearestEdge(p)
      const d = near.d
      if (out.closestWorks === null || d < out.closestWorks) {
        out.closestWorks = d
        closestK = k
        closestEdge = near.i
      }
      if (dz < 0) {
        const c = -dz
        const band = d <= 1 ? 0 : d <= 1.5 ? 1 : 2
        const key = (['cutNear', 'cutMid', 'cutFar'] as const)[band]
        if (c > out[key]) {
          out[key] = c
          cutK[band] = k
        }
        const anyBand = d <= 1 || (frontSeg && closestOnSegment(p, frontSeg[0], frontSeg[1]).dist <= 1) ? 0 : 1
        const anyKey = (['cutNearAny', 'cutFarAny'] as const)[anyBand]
        if (c > out[anyKey]) {
          out[anyKey] = c
          cutAnyK[anyBand] = k
        }
        if (!inHouse(p) && !underWall(p)) out.cutOutside = Math.max(out.cutOutside, c)
      } else if (!inHouse(p) && dz > out.fillOutside && !underWall(p)) {
        out.fillOutside = dz
        fillK = k
      }
    }
  }
  const spot = (k: number): EarthSpot | null => {
    if (k < 0) return null
    const i = k % n.nx
    const at: Vec2 = [n.x0 + i * n.cell, n.y0 + ((k - i) / n.nx) * n.cell]
    const src = groundSourceAt(prep, k)
    const pf = src ? prep.platforms[src.platform] : undefined
    // A pad is level a margin past the walls: outside the house, that's the margin, not the pad.
    const how = src?.how === 'level' && isPadId(pf?.id) && !inHouse(at) ? 'margin' : src?.how
    return { at, dz: f.z[k] - n.z[k], source: src && pf && how ? earthSource(plan, pf.id, how) : null }
  }
  const closest = spot(closestK)
  const e0 = boundary[closestEdge]
  const e1 = boundary[(closestEdge + 1) % boundary.length]
  const ew = earthworksOf(plan)
  return {
    ...out,
    closestAt: closest && e0 ? { ...closest, boundary: closestOnSegment(closest.at, e0, e1).point, edge: closestEdge } : null,
    fillOutsideAt: spot(fillK),
    cutNearAt: spot(cutK[0]),
    cutMidAt: spot(cutK[1]),
    cutFarAt: spot(cutK[2]),
    cutNearAnyAt: spot(cutAnyK[0]),
    cutFarAnyAt: spot(cutAnyK[1]),
    nearBoundary: out.closestWorks !== null && out.closestWorks <= 1 ? worksNearBoundary(plan, prep, result, boundary, 1, counted) : [],
    sideRearOnly: front !== undefined,
    maxCut: result.maxCut,
    maxFill: result.maxFill,
    cutBatter: ew.cutBatter,
    fillBatter: ew.fillBatter,
  }
}

/**
 * The cut and fill the earthworks and retaining wall checks measure: the whole model without its
 * driveways, pools and tanks. A drive with levels is graded in with the rest (3D, sections, volumes
 * and costs), but the owner's call is that a drive's own cut and fill never fails or warns a check;
 * a pool's or tank's likewise, as a pool's dig is assessed under its own rules. Each platform's
 * level ground is worked out on its own, so leaving these out leaves the house pad and the rest as they are.
 */
function checkedEarth<E extends NonNullable<MeasureInput['earth']>>(plan: Plan, earth: E): E {
  // Pools and tanks too: a pool's dig is assessed under its own rules, not the house's earthworks limits.
  const leftOut = leftOutOfChecks(plan)
  if (!earth.prep.platforms.some(p => leftOut(p.id))) return earth
  const prep = prepWithout(earth.prep, p => leftOut(p.id))
  const platforms = earth.platforms.filter(p => !leftOut((p as { id?: string }).id))
  return { ...earth, prep, result: evaluateEarthworks(prep), platforms }
}

/**
 * How near a plan's earthworks come to a side or rear boundary (m), and to which edge, exactly as
 * "Earthworks clear of the boundary" measures it: null where none are counted. For trying a
 * change out (src/grading/boundaryTry.ts) without measuring everything else.
 */
export function worksToBoundary(plan: Plan, survey: Pick<Survey, 'origin' | 'boundary'>, earth: NonNullable<MeasureInput['earth']>): { d: number; edge: number } | null {
  const checked = checkedEarth(plan, earth)
  if (!checked.platforms.length) return null
  const s = checkSettingsOf(plan.checks)
  const front = !s.battleAxe && s.frontEdge !== undefined && s.frontEdge < survey.boundary.length ? s.frontEdge : undefined
  const n = earthNumbers(plan, survey.origin, checked.prep, checked.result, survey.boundary, [], front)
  return n.closestWorks === null || !n.closestAt ? null : { d: n.closestWorks, edge: n.closestAt.edge }
}

/** The house's highest point above the natural ground under it: the app's one building height (see buildingHeight). */
export const houseHeight = buildingHeight

export interface MeasureInput {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: { prep: PreparedEarthworks; result: EarthworksResult; platforms: unknown[]; strips?: WallStrip[] } | null
  trees?: CheckTree[]
  sun?: SunFacts | null
  /** The ground is the state's elevation data, not a survey, so it doesn't give the street's level at the boundary. */
  dem?: boolean
}

export function measure({ plan, survey, terrain, earth, trees = [], sun = null, dem = false }: MeasureInput): Measures {
  const settings = checkSettingsOf(plan.checks)
  const pl = plan.placement
  const site = (ring: Vec2[]) => ring.map(p => toSite(p, pl, survey.origin))
  const summaries = levelSummaries(plan)
  const levels = sortedLevels(plan)
  const outlinesBy = levels.map(l => buildingOutline(planarFaces(houseWalls(plan.walls).filter(w => w.level === l.id))).outlines)
  const all = outlinesBy.flat()
  const stack = stacking(outlinesBy)
  // The upper floor: levels over a lower one. A split level beside the others isn't one.
  const upper = outlinesBy.filter((_, i) => stack.over[i]).flat()
  const hardPolys = plan.areas.filter(a => areaKind(a) !== 'garden' && a.pts.length >= 3).map(a => a.pts)

  const clear = boundaryClearances(all, pl, survey)
  const clearUp = upper.length ? boundaryClearances(upper, pl, survey) : []
  // boundaryClearances gives every edge its inward normal even with no house, which the rear edge needs.
  const sides: BoundaryClearance[] = clear.length ? clear : boundaryClearances([[[0, 0], [0.001, 0]]], pl, survey)
  const front = settings.frontEdge !== undefined && settings.frontEdge < survey.boundary.length ? settings.frontEdge : undefined
  const rear = rearEdgeOf(sides, front, settings.rearEdge)
  // A battle-axe lot reaches the street only by its handle, so it has no second one. A side that is the front or the rear stays that.
  const second = settings.battleAxe ? undefined : settings.secondEdge
  const b = survey.boundary
  const edges: Edge[] = b.map((a, i) => {
    const q = b[(i + 1) % b.length]
    return {
      index: i,
      label: sides[i] ? sideLabel(sides, sides[i]) : `Side ${i + 1}`,
      length: Math.hypot(q[0] - a[0], q[1] - a[1]),
      role: i === front ? 'front' : i === rear ? 'rear' : i === second ? 'second' : 'side',
      a,
      b: q,
      clearance: clear[i] ? signedClearance(clear[i]) : null,
      upperClearance: clearUp[i] ? signedClearance(clearUp[i]) : null,
      ...(clear[i] ? { near: [clear[i].from, clear[i].to] as [Vec2, Vec2] } : {}),
    }
  })

  // The drives' own cut and fill is left out of what the earthworks and wall rows measure.
  const checked = earth && checkedEarth(plan, earth)
  const ground = checked?.result.grid ?? terrain.grid
  const wallNames = retainingNames(plan, survey)
  const copies = new Map(wallCopies(plan).map(c => [c.copy, c.of]))
  const runs = runsById(plan)
  const runOf = (id: string) => {
    const r = runs.get(id)
    return r && r.length > 1 ? { run: r[0] } : {}
  }
  // With the works left out counted too: the ground as built, which the wall list and the strip measure.
  const asBuilt = earth && checked !== earth ? new Map(retainingProfiles(plan, survey.origin, earth.result.grid).map(p => [p.wall.id, p.maxHeight])) : null
  const sideRear = settings.battleAxe ? undefined : front
  // A limit near the side and rear boundaries only (Wollongong's) measures to these edges, as earthNumbers does.
  const sideRearEdges = sideRear === undefined ? null : b.map((_, i) => i).filter(i => i !== sideRear)
  const toEdges = (p: Vec2, edges: number[]) => edges.reduce((d, i) => Math.min(d, closestOnSegment(p, b[i], b[(i + 1) % b.length]).dist), Infinity)
  const walls = retainingProfiles(plan, survey.origin, ground).map(p => {
    const a = toSite(p.wall.a, pl, survey.origin)
    const z = toSite(p.wall.b, pl, survey.origin)
    let d = Infinity
    let dsr = Infinity
    const steps = Math.max(1, Math.ceil(p.length / 0.25))
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const q: Vec2 = [a[0] + (z[0] - a[0]) * t, a[1] + (z[1] - a[1]) * t]
      d = Math.min(d, closestOnRing(q, b).dist)
      if (sideRearEdges) dsr = Math.min(dsr, toEdges(q, sideRearEdges))
    }
    // The wall's face is half its thickness nearer the boundary than its centreline.
    const built = asBuilt?.get(p.wall.id)
    return {
      id: p.wall.id,
      height: p.maxHeight,
      toBoundary: Math.max(0, d - p.wall.thickness / 2),
      ...(sideRearEdges ? { toSideRear: Math.max(0, dsr - p.wall.thickness / 2) } : {}),
      a,
      b: z,
      name: wallNames.get(p.wall.id),
      ...(copies.has(p.wall.id) ? { copyOf: copies.get(p.wall.id) } : {}),
      ...runOf(p.wall.id),
      ...(built !== undefined && built > p.maxHeight + 0.005 ? { heightWithLeftOut: built } : {}),
    }
  })

  // The earthworks as the app holds them (with the retaining walls' strips); a bare result has no walls drawn.
  const whole = checked ? (checked.strips ? (checked as Earth) : ({ ...checked, strips: [] } as Earth)) : null
  // With the drives left out of these earthworks, their outlines still say where a wall can't be: across a drive.
  const full = earth && earth !== checked && earth.strips ? (earth as Earth) : null
  // An open edge (level ground beside a retaining wall, its slopes not asked for) is flagged, not a wall to check.
  const built = impliedWalls(survey, whole).filter(w => w.edge !== 'open')
  const impliedList = full ? clipSuggestions(built, { ...keepOutOf(full), house: [], drawn: [] }) : built
  // Named as Design › Ground › Retaining walls names them, as they'd be once added.
  const impliedMain = impliedList.map(s => suggestedWalls(plan, s, survey.origin).reduce<Wall | null>((a, b) => (!a || wallLength(b) > wallLength(a) ? b : a), null))
  const impliedNames = impliedList.length ? retainingNames({ ...plan, walls: [...plan.walls, ...impliedMain.filter((w): w is Wall => !!w)] }, survey) : new Map<string, string>()
  const implied = impliedList.map((w, i): WallNumbers => {
    let d = Infinity
    let dsr = Infinity
    for (const [p, q] of segmentsOf(w.path)) {
      const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.25))
      for (let s = 0; s <= steps; s++) {
        const r: Vec2 = [p[0] + ((q[0] - p[0]) * s) / steps, p[1] + ((q[1] - p[1]) * s) / steps]
        d = Math.min(d, closestOnRing(r, b).dist)
        if (sideRearEdges) dsr = Math.min(dsr, toEdges(r, sideRearEdges))
      }
    }
    const name = impliedMain[i] && impliedNames.get(impliedMain[i]!.id)
    return { id: `implied:${i}`, height: w.height, toBoundary: Math.max(0, d), ...(sideRearEdges ? { toSideRear: Math.max(0, dsr) } : {}), a: w.a, b: w.b, implied: true, ...(name ? { name } : {}) }
  })

  const footprintSite = all.map(site)
  const numbersOf = (e: NonNullable<MeasureInput['earth']>) => earthNumbers(plan, survey.origin, e.prep, e.result, b, footprintSite, sideRear)
  /** The checked earthworks' numbers; the ground disturbed (for erosion control, which never fails) counts the drives too. */
  const earthOf = (c: MeasureInput['earth'], whole: MeasureInput['earth']): EarthNumbers | null => {
    if (!c || !whole) return null
    const n = c.platforms.length ? numbersOf(c) : null
    if (c === whole || !whole.platforms.length) return n
    return n ? { ...n, disturbed: numbersOf(whole).disturbed } : null
  }

  // The walls the earthworks need but nobody has drawn are in the car's way as a drawn one would be.
  const sweptImplied = impliedList.flatMap((w, i): SweptImplied[] => (w.step ? [] : [{ path: w.path, ...(implied[i]?.name ? { name: implied[i].name } : {}) }]))

  const out = outsideLot(all, pl, survey)
  const floors = floorAreasOf(summaries)
  return {
    settings,
    lotArea: Math.abs(signedArea(b)),
    edges,
    hasHouse: all.length > 0,
    hasRoof: plan.roofs.some(r => !roofGeometry(r).error),
    hasRooms: summaries.reduce((t, s) => t + roomsTotal(s.rooms), 0) > 0,
    outside: out.any ? { by: out.by, all: out.all } : null,
    grossArea: floors.outside,
    gfa: floors.gfa,
    garageSpace: floors.carSpace,
    footprint: all.length ? unionArea(all) : 0,
    hardArea: coveredArea(plan, [...all, ...hardPolys], b.map(p => fromSite(p, pl, survey.origin))),
    height: houseHeight(plan, survey, terrain),
    storeys: all.length ? stack.storeys : 0,
    levels: outlinesBy.filter(o => o.length > 0).length,
    slopePct: terrain.stats.meanSlopePct,
    // "Outside the house" is outside every level's outline: a split level's own slab is under the house too.
    earth: earthOf(checked, earth),
    walls,
    implied,
    outlines: all.map(site),
    works: worksOf(plan, survey.origin),
    // The ground Site › Existing features measures the zones on (src/site/sync.ts), so the shares agree.
    ground: earth && earth.platforms.length ? { natural: terrain.grid, finished: earth.result.grid } : null,
    trees,
    sun,
    drives: driveLines(plan, survey.origin, b, driveGround(earth, terrain.grid), {
      frontEdge: front,
      battleAxe: settings.battleAxe,
      natural: dem ? undefined : p => terrain.grid.sample(p[0], p[1]),
    }),
    swept: sweptPaths(plan, survey.origin, b, trees, { battleAxe: settings.battleAxe, implied: sweptImplied }),
    sweptImplied,
    ...(checked !== earth && earth?.prep.platforms.some(p => !isPieceId(p.id) && plan.areas.some(a => a.id === p.id && areaKind(a) === 'driveway')) ? { drivesLeftOut: true } : {}),
    ...(checked !== earth && earth?.prep.platforms.some(p => isPieceId(p.id)) ? { piecesLeftOut: true } : {}),
    drawing: drawingFacts(plan, survey.origin),
  }
}
