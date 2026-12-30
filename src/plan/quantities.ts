// What the design has in it, measured for a cost estimate (Costs): floor areas, the outside
// walls less their openings, windows and doors, roofs, outdoor areas, cut and fill and the
// retaining walls. Every number the app already shows comes from the same helper that shows
// it (CALM 8): floor areas from levelSummaries, roof areas from roofGeometry, cut and fill
// from the earthworks result, retaining walls from their profiles. Only what nothing else
// measures yet (the outside walls' area, the openings, wet rooms) is worked out here.

import type { EarthworksResult } from '../lib/earthworks'
import type { LandQuantities } from '../landscape/calc'
import type { Takeoffs } from '../costs/takeoff'
import { pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { levelBuildsAs, roomFloorType, type FloorTypeId } from './floorTypes'
import { subfloorFraming } from './framing'
import { faceAround, islandFaces, islandsArea, levelsBeside, offsetPolygon, planarFaces, type Face } from './geometry'
import { levelSummaries, slabIsFloorOf, type LevelSummary } from './keyNumbers'
import { areaKind, areaTopRL, floorRL, isRetaining, levelById, toSite, type AreaKind, type Opening, type Plan, type Roof, type Wall } from './model'
import type { Heightfield } from '../lib/terrain'
import type { RetainingProfile } from './retaining'
import { seatsOfWall, wallsOnTop } from './wallOnRetaining'
import { wallCopies } from './retainJoin'
import { topsoilStrip, type Topsoil } from './topsoil'
import type { ImpliedTotals } from '../grading/implied'
import { isGarageRoom, roomIsGarage, roomWet, WET_ROOMS, wetRoomOf, type WetRoom } from './roomTypes'
import { roofGeometry } from './roof'
import { libraryQuantities, type LibraryQuantities } from './library'
import { openingStyle, stackerPanels } from './openingStyles'

/** Outside glass sliders and bifolds are priced by their area with the stackers, not as a hinged door (pricing check, Nov 2026). */
const GLASS_PANEL_DOORS = ['sliding', 'bifold']
import { ceilingRL, insideEdgeMid, roofCoveredBy, wallTopAt } from './roofline'
import { andList } from '../shell/format'

// A room's kind (wet rooms, garages) is its type's, or for a room with none its name's: src/plan/roomTypes.ts.
export { isGarageRoom, WET_ROOMS, wetRoomOf, type WetRoom }

/**
 * Outside walls this thick or more are masonry (the Wall tool's "External (masonry, 300 mm)"):
 * priced as masonry whatever Materials picks for the rest of the house (m).
 */
const MASONRY_MIN_THICKNESS = 0.295

/** An outside wall drawn as masonry. */
export const isMasonryWall = (w: Pick<Wall, 'kind' | 'thickness'>) => w.kind === 'external' && w.thickness >= MASONRY_MIN_THICKNESS

/** Retaining walls thinner than this (the 150 mm sleeper preset) are sleeper walls; thicker ones (the 200 mm preset) are concrete block (m). */
export const SLEEPER_MAX_THICKNESS = 0.175

/** Which retaining walls a wall is priced with: block under a house wall whatever its thickness (one blockwork wall with the house wall), else by its thickness. */
export const retainingSet = (plan: Pick<Plan, 'walls' | 'levels'>, wall: Pick<Wall, 'id' | 'thickness'>): 'sleeper' | 'block' =>
  wall.thickness < SLEEPER_MAX_THICKNESS && !wallsOnTop(plan, wall.id).length ? 'sleeper' : 'block'

export interface Counted {
  count: number
  /** m², where the thing has one. */
  area: number
  /** What was counted, by id, to point out on the plan. */
  ids: string[]
}

export interface RetainingSet extends Counted {
  /** Total length (m). */
  length: number
  /** Most ground held back, ground to ground (m). */
  maxHeight: number
  /** Walls here that lie along another, drawn twice (wallCopies): both are counted. */
  copies?: number
}

export interface DesignQuantities {
  /** Every level's floor area to the outside of its walls: the strip's Floor (levelSummaries). */
  floorArea: number
  /**
   * The floors built on the ground, by how they are built (Design › Floors): the lowest level's,
   * and any split level's given a floor type of its own. `level` is the lowest of them, `name`
   * their names together. Null before walls enclose one.
   */
  ground: { level: string; name: string; area: number; parts: { type: FloorTypeId; area: number }[] } | null
  /** Framed floors: their floor areas, less any slab on ground under them (slabUnder); `parts` each level's, by name. */
  upper: {
    area: number
    names: string[]
    parts?: { name: string; area: number }[]
    /** Piers under the parts of the framed upper floors with no floor under them, and those floors' names. */
    piers?: { count: number; names: string[] }
  }
  /**
   * Concrete slab areas that sit under an upper level's rooms: on a split level that level's floor
   * is a slab on the ground, drawn as a slab area. Counted once here, as slab on ground, and taken
   * out of both the framed upper floors and the outdoor slabs. `names` are the levels they're
   * under, `areas` the slab areas' own names.
   */
  slabUnder: Counted & { names: string[]; areas: string[] }
  /** Rooms with a floor finish: every enclosed room except garages, carports and courtyards (room areas, inside the walls). */
  finishes: Counted
  /**
   * Spaces the walls enclose with no room in them yet, bar courtyards (their areas, inside the walls):
   * they have a floor to finish all the same. Missing in quantities made before it was counted.
   */
  unroomed?: Counted
  /** Rooms with a fit-out of their own, by kind, with their names. */
  wet: Record<WetRoom, Counted & { names: string[] }>
  /** The outside walls: the outline's perimeter and its courtyards' times each level's height, less the openings in them (m, m²). */
  walls: {
    perimeter: number
    gross: number
    openings: number
    net: number
    ids: string[]
    /**
     * The part of them drawn as masonry (isMasonryWall), already in the figures above: how many
     * walls, their area, the openings in them and what's left. Missing in quantities made before it.
     */
    masonry?: { count: number; gross: number; openings: number; net: number; ids: string[] }
    /**
     * The part of them that stands on retaining walls (src/plan/wallOnRetaining.ts), already in the
     * figures above and not in `masonry`: one reinforced block wall with the retaining wall under it.
     * Missing in quantities made before it was counted.
     */
    block?: { count: number; gross: number; openings: number; net: number; ids: string[] }
    /**
     * The part of the framed walls drawn as outside ones that is really inside the house, where split
     * levels stand against each other: each wall's length × the height of it covered (m²). Not in the
     * figures above. Missing with none.
     */
    between?: number
  }
  windows: Counted
  externalDoors: Counted
  internalDoors: Counted
  garageDoors: Counted & { sizes: [number, number][] }
  /**
   * Stairs, with how far each one climbs (m), in the order of `ids`: its rise, or its level's height
   * where it has none to read. `rises` is missing in quantities made before stairs were priced by it.
   */
  stairs: Counted & { rises?: number[] }
  /**
   * The steps between levels built on the ground that stand beside each other (split levels): the
   * wall between them holds one floor up. Each pair once: the length their outlines share, less
   * any stretch a drawn retaining wall runs along, and the face that leaves (length × the step in
   * floor height). `ids` are the higher level's walls along it. Missing or null with none.
   */
  stepWalls?: { count: number; length: number; face: number; maxStep: number; pairs: string[]; ids: string[] } | null
  /**
   * Deck edges whose top is more than BALUSTRADE_OVER above the finished ground beside them, not
   * against the house: they need a balustrade (m). Missing or null when there's no ground to
   * measure against.
   */
  balustrades?: Counted & { length: number; names: string[] } | null
  /** Sloping roof area of every roof that builds (roofGeometry). */
  roofs: Counted & { first: Roof | null }
  /** Outdoor areas by kind: driveways, slabs, decks, gardens (their drawn areas). */
  outdoor: Record<AreaKind, Counted & { names: string[] }>
  /** Cut and fill (m³) from the earthworks, and the topsoil stripped first; null when nothing is levelled. */
  earth: { cut: number; fill: number; net: number; topsoil?: Topsoil | null } | null
  /** Retaining walls, by how they are built. */
  retaining: { sleeper: RetainingSet; block: RetainingSet }
  /** Stacker doors, and outside sliding and bifold doors, counted by their area apart from the other outside doors. Missing in quantities made before stackers. */
  stackers?: Counted
  /** The library's fixtures and outdoor structures the estimate prices (./library.ts). Missing in quantities made before them. */
  library?: LibraryQuantities
  /** Walls the earthworks imply but nobody has drawn: vertical edges of the cut and fill (src/grading/implied.ts). */
  impliedRetaining?: ImpliedTotals | null
  /** Paths, outdoor steps, garden beds and fences, and their own cut and fill (src/landscape/calc.ts). Missing or null with none. */
  landscape?: LandQuantities | null
  /**
   * Each opening whose area comes off the outside walls' (walls.openings): its width, the height
   * of it that is in its wall, and whether its wall is masonry. Missing in quantities made before it.
   */
  outsideOpenings?: OutsideOpening[]
  /**
   * What each trade's materials build-up counts (src/costs/takeoff), added for the estimate only
   * (src/costs/useEstimate.ts quantitiesFor). Missing: every line is priced at its flat rate.
   */
  takeoff?: Takeoffs | null
}

/** An opening in an outside wall, as the materials build-up counts it (m). */
export interface OutsideOpening {
  id: string
  kind: Opening['kind']
  width: number
  /** The part of its height that is in its wall. */
  height: number
  masonry: boolean
  /** In a wall standing on a retaining wall: block, with it. Missing is false. */
  block?: boolean
}

/** The part of an opening that is in its wall: no higher than the wall (m²). */
export function openingArea(o: Pick<Opening, 'width' | 'height' | 'sill'>, wallHeight: number): number {
  return o.width * Math.max(0, Math.min(o.height, wallHeight - o.sill))
}

/** The ids of the walls on a level's outside: those along the outer faces of its walls, bar a group standing free in a room (islandFaces). */
function outsideWallIds(faces: Face[]): Set<string> {
  const out = new Set<string>()
  const islands = islandFaces(faces)
  for (const f of faces) if (f.area < 0 && !islands.has(f)) for (const w of f.walls) out.add(w)
  return out
}

/** How finely an outline's edge is read for where another part of the house lies against it (m). */
const SHARED_PROBE = 0.02

/**
 * How much of an outline's edge p→q is outside wall, when other parts of the house stand beside
 * this level or under it: its length that shows at all, and its area. `coverAt` gives the RL the
 * part of the house against a spot rises to (read just past the edge and just inside it), or
 * -Infinity where there is none; the wall is outside only above that. `bandAt` gives how far below
 * the floor the face runs at a spot (the band where it stands on the storey below), from the spot
 * and the way out.
 */
function outsideRun(
  p: Vec2,
  q: Vec2,
  ccw: boolean,
  high: number,
  floor: number,
  coverAt: (out: Vec2, inn: Vec2) => number,
  /** Where along the edge to add up apart (`part`): the masonry walls. */
  apart?: (at: Vec2) => boolean,
  bandAt?: (at: Vec2, out: Vec2) => number,
): { length: number; area: number; part: number } {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1])
  const d: Vec2 = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]
  // Outward is to the right of a counter-clockwise ring.
  const n: Vec2 = ccw ? [d[1], -d[0]] : [-d[1], d[0]]
  const steps = Math.max(1, Math.round(len / SHARED_PROBE))
  const each = len / steps
  let length = 0
  let area = 0
  let part = 0
  for (let k = 0; k < steps; k++) {
    const t = (k + 0.5) * each
    const m: Vec2 = [p[0] + d[0] * t, p[1] + d[1] * t]
    const cover = coverAt([m[0] + n[0] * 0.05, m[1] + n[1] * 0.05], [m[0] - n[0] * 0.05, m[1] - n[1] * 0.05])
    const band = bandAt?.(m, n) ?? 0
    const shows = Math.max(0, Math.min(high + band, floor + high - cover))
    if (shows > 0.01) length += each
    area += each * shows
    if (shows > 0 && apart?.(m)) part += each * shows
  }
  return { length, area, part }
}

/** How far a point is from a wall's centreline, run on past each end by half its thickness to reach its outside corners (m). */
function fromCentreline(m: Vec2, w: Pick<Wall, 'a' | 'b' | 'thickness'>): number {
  const dx = w.b[0] - w.a[0]
  const dy = w.b[1] - w.a[1]
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return Math.hypot(m[0] - w.a[0], m[1] - w.a[1])
  const run = w.thickness / 2 / len
  const t = Math.max(-run, Math.min(1 + run, ((m[0] - w.a[0]) * dx + (m[1] - w.a[1]) * dy) / (len * len)))
  return Math.hypot(m[0] - w.a[0] - t * dx, m[1] - w.a[1] - t * dy)
}

/** The wall whose outside face a point on a level's outline is on: the one it is half a wall's thickness from. */
function wallOnOutline(walls: Wall[], m: Vec2): Wall | null {
  let best: Wall | null = null
  let off = 0.05
  for (const w of walls) {
    if (w.kind === 'retaining') continue
    const d = Math.abs(fromCentreline(m, w) - w.thickness / 2)
    if (d < off) {
      off = d
      best = w
    }
  }
  return best
}

/**
 * How far out from an upper storey's face the storey below is looked for (m): a face standing back
 * less than this from the one below stands on that storey's walls, with no roof between.
 */
const FLUSH_PROBE = 0.3

/** How far out from a wall's face an opening's sides are read (m). */
const OPENING_PROBE = 0.05

/**
 * Whether an opening is in an outside wall: along its width, one side of its wall is out in the
 * open on its own level. `open` says whether a spot is, for an opening whose bottom is at an RL.
 * Decided where the opening is, not for its whole wall: a wall can be inside the house along part
 * of its length (where a split level stands against it) and outside along the rest.
 */
function openingOutside(o: Pick<Opening, 'offset' | 'width'>, w: Pick<Wall, 'a' | 'b' | 'thickness'>, open: (p: Vec2) => boolean): boolean {
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  if (len < 1e-9) return false
  const d: Vec2 = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len]
  const n: Vec2 = [-d[1], d[0]]
  const off = w.thickness / 2 + OPENING_PROBE
  for (const f of [0.25, 0.5, 0.75]) {
    const t = Math.max(0, Math.min(len, o.offset + (f - 0.5) * o.width))
    const m: Vec2 = [w.a[0] + d[0] * t, w.a[1] + d[1] * t]
    if (open([m[0] + n[0] * off, m[1] + n[1] * off]) || open([m[0] - n[0] * off, m[1] - n[1] * off])) return true
  }
  return false
}

/**
 * How much of an outside wall is covered by another part of the house, along its centreline (m²).
 * `coverAt` gives the RL the part of the house standing at a spot rises to.
 */
function coveredPart(w: Pick<Wall, 'a' | 'b' | 'thickness'>, height: number, floor: number, own: (p: Vec2) => boolean, coverAt: (out: Vec2) => number): number {
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  if (len < 1e-9) return 0
  const d: Vec2 = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len]
  const off = w.thickness / 2 + 0.05
  const steps = Math.max(1, Math.round(len / SHARED_PROBE))
  let area = 0
  for (let k = 0; k < steps; k++) {
    const t = ((k + 0.5) * len) / steps
    const l: Vec2 = [w.a[0] + d[0] * t - d[1] * off, w.a[1] + d[1] * t + d[0] * off]
    const r: Vec2 = [w.a[0] + d[0] * t + d[1] * off, w.a[1] + d[1] * t - d[0] * off]
    const left = own(l)
    // Out on one side and in on the other, or it isn't on this level's outside here.
    if (left === own(r)) continue
    area += (len / steps) * Math.max(0, Math.min(height, coverAt(left ? r : l) - floor))
  }
  return area
}

/** Is this wall between two parts of the house: this level's floor on one side, a level beside it on the other? */
function betweenParts(w: Pick<Wall, 'a' | 'b' | 'thickness'>, own: (p: Vec2) => boolean, other: (p: Vec2) => boolean): boolean {
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  if (len < 1e-9) return false
  const n: Vec2 = [-(w.b[1] - w.a[1]) / len, (w.b[0] - w.a[0]) / len]
  const off = w.thickness / 2 + 0.05
  // Along most of its length: a wall that only touches another level at a corner is still outside.
  let between = 0
  const at = [0.2, 0.35, 0.5, 0.65, 0.8]
  for (const f of at) {
    const m: Vec2 = [w.a[0] + (w.b[0] - w.a[0]) * f, w.a[1] + (w.b[1] - w.a[1]) * f]
    const l: Vec2 = [m[0] + n[0] * off, m[1] + n[1] * off]
    const r: Vec2 = [m[0] - n[0] * off, m[1] - n[1] * off]
    const inside = (x: Vec2) => own(x) || other(x)
    if (inside(l) && inside(r) && (other(l) || other(r))) between++
  }
  return between > at.length / 2
}

const counted = (): Counted => ({ count: 0, area: 0, ids: [] })

/** Slab areas covering at least this share of an upper level's floor make all of it a slab on ground. */
const SLAB_LEVEL_SHARE = 0.8

/**
 * A floor built on the ground split by how each part is built: rooms whose own floor type differs
 * from their level's take their outline to the outside of their walls (as the earthworks leave the
 * ground natural under piers); the rest of the floor area is the level's own type.
 */
function groundParts(plan: Plan, s: LevelSummary): { type: FloorTypeId; area: number }[] {
  const levelId = s.level.id
  const own = levelBuildsAs(plan, levelId)
  if (own === 'framed') return []
  const levelType: FloorTypeId = own
  const faces = planarFaces(plan.walls.filter(w => w.level === levelId))
  const seen = new Set<Face>()
  const other = new Map<FloorTypeId, number>()
  // A courtyard has no floor (and is off the level's area already).
  for (const { room: r } of s.rooms.filter(x => !x.courtyard)) {
    const t = roomFloorType(plan, r)
    if (t === 'framed' || t === levelType) continue
    const f = faceAround(r.at, faces)
    if (!f || seen.has(f)) continue
    seen.add(f)
    const ring = offsetPolygon(
      f.pts,
      f.thickness.map(th => -th / 2),
    )
    other.set(t, (other.get(t) ?? 0) + Math.abs(signedArea(ring)) - islandsArea(f, faces))
  }
  const rest = Math.max(0, s.gross.area - [...other.values()].reduce((a, b) => a + b, 0))
  return [{ type: levelType, area: rest }, ...[...other].map(([type, area]) => ({ type, area }))].filter(p => p.area > 1e-9)
}

/** The floors built on the ground, their parts added up by type. */
function groundFloors(plan: Plan, levels: ReturnType<typeof levelSummaries>): NonNullable<DesignQuantities['ground']> {
  const byType = new Map<FloorTypeId, number>()
  for (const s of levels) for (const p of groundParts(plan, s)) byType.set(p.type, (byType.get(p.type) ?? 0) + p.area)
  const names = levels.map(s => s.level.name)
  return {
    level: levels[0].level.id,
    name: andList(names),
    area: levels.reduce((t, s) => t + s.gross.area, 0),
    parts: [...byType].map(([type, area]) => ({ type, area })),
  }
}

/** A deck whose top is more than this above the finished ground beside an edge needs a balustrade there (m). */
export const BALUSTRADE_OVER = 1

/** Steps between floor levels smaller than this aren't priced as a wall (m). */
const STEP_WALL_LEAST = 0.2

/** A retaining wall this close to the step between two levels (beyond its own half thickness) is drawn along it (m). */
const STEP_WALL_NEAR = 0.5

/** The stair's climb, or where it has none to read, its level's height (or a full flight). */
function stairRise(plan: Plan, s: Plan['stairs'][number]): number {
  if (Number.isFinite(s.rise) && s.rise > 0) return s.rise
  const h = levelById(plan, s.level)?.height
  return h && Number.isFinite(h) && h > 0 ? h : 3
}

/**
 * The steps between split levels both built on the ground, at least one of them a slab on it: for
 * each pair beside each other, the
 * stretch of the higher one's outline the lower one's lies against (outsideRun with the lower
 * level as the cover), less where a retaining wall is drawn along it.
 */
function stepWallsOf(
  plan: Plan,
  summaries: ReturnType<typeof levelSummaries>,
  onGround: ReturnType<typeof levelSummaries>,
  /** Levels whose whole floor is a slab area, poured on the ground. */
  slabLevels: ReturnType<typeof levelSummaries>,
): NonNullable<DesignQuantities['stepWalls']> | null {
  const out = { count: 0, length: 0, face: 0, maxStep: 0, pairs: [] as string[], ids: [] as string[] }
  const retaining = plan.walls.filter(isRetaining)
  const along = (m: Vec2) => retaining.some(w => fromCentreline(m, w) <= w.thickness / 2 + STEP_WALL_NEAR)
  const ids = new Set<string>()
  // A slab on the ground (or a waffle pod slab) holds its edge up; under piers the ground is left
  // natural, so between two pier floors nothing does.
  const onSlab = (s: (typeof onGround)[number]) => slabLevels.includes(s) || ['slab', 'waffle'].includes(levelBuildsAs(plan, s.level.id))
  for (let i = 0; i < onGround.length; i++)
    for (let j = i + 1; j < onGround.length; j++) {
      const [a, b] = [onGround[i], onGround[j]]
      if (!onSlab(a) && !onSlab(b)) continue
      if (!levelsBeside(plan, a.level.id).some(l => l.id === b.level.id)) continue
      const step = Math.abs(floorRL(plan, a.level.id) - floorRL(plan, b.level.id))
      if (step < STEP_WALL_LEAST) continue
      const [high, low] = floorRL(plan, a.level.id) > floorRL(plan, b.level.id) ? [a, b] : [b, a]
      const lowRings = summaries.find(x => x.level.id === low.level.id)?.gross.outlines ?? []
      const highWalls = plan.walls.filter(w => w.level === high.level.id)
      let length = 0
      for (const ring of high.gross.outlines) {
        const ccw = signedArea(ring) > 0
        for (let k = 0; k < ring.length; k++) {
          const p = ring[k]
          const q = ring[(k + 1) % ring.length]
          const len = Math.hypot(q[0] - p[0], q[1] - p[1])
          if (len < 1e-9) continue
          // Covered (no outside wall) where the lower level lies against it and no retaining wall
          // is drawn there: what's covered is the step's length.
          const run = outsideRun(p, q, ccw, 1, 0, (o, inn) => {
            // Just past the edge only: where the two outlines overlap by a wall's thickness, the ends
            // of that strip aren't part of the step.
            if (!lowRings.some(r => pointInPolygon(o[0], o[1], r))) return -Infinity
            const m: Vec2 = [(o[0] + inn[0]) / 2, (o[1] + inn[1]) / 2]
            if (along(m)) return -Infinity
            const w = wallOnOutline(highWalls, m)
            if (w) ids.add(w.id)
            return Infinity
          })
          length += len - run.length
        }
      }
      if (length < 0.05) continue
      out.count++
      out.length += length
      out.face += length * step
      out.maxStep = Math.max(out.maxStep, step)
      out.pairs.push(`${low.level.name} and ${high.level.name}, ${length.toFixed(1)} m long, ${step.toFixed(2)} m step`)
    }
  out.ids = [...ids]
  return out.count ? out : null
}

/**
 * The edges of the decks that stand more than BALUSTRADE_OVER above the finished ground just
 * outside them, read every quarter metre, leaving out edges against the house (any level's outline).
 */
function balustradesOf(plan: Plan, summaries: ReturnType<typeof levelSummaries>, ground: { grid: Heightfield; origin: Vec2 }): NonNullable<DesignQuantities['balustrades']> {
  const out = { count: 0, area: 0, ids: [] as string[], length: 0, names: [] as string[] }
  const house = summaries.flatMap(s => s.gross.outlines)
  const groundAt = (p: Vec2) => {
    const s = toSite(p, plan.placement, ground.origin)
    return ground.grid.sample(s[0], s[1])
  }
  for (const a of plan.areas) {
    if (areaKind(a) !== 'deck' || a.pts.length < 3) continue
    const top = areaTopRL(plan, a)
    const ccw = signedArea(a.pts) > 0
    let length = 0
    for (let i = 0; i < a.pts.length; i++) {
      const p = a.pts[i]
      const q = a.pts[(i + 1) % a.pts.length]
      const len = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (len < 1e-9) continue
      const d: Vec2 = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]
      const n: Vec2 = ccw ? [d[1], -d[0]] : [-d[1], d[0]]
      const steps = Math.max(1, Math.round(len / 0.25))
      for (let k = 0; k < steps; k++) {
        const t = ((k + 0.5) * len) / steps
        const m: Vec2 = [p[0] + d[0] * t, p[1] + d[1] * t]
        // Just past the edge: the house there means the edge is against it.
        const past: Vec2 = [m[0] + n[0] * 0.3, m[1] + n[1] * 0.3]
        if (house.some(r => pointInPolygon(past[0], past[1], r))) continue
        if (top - groundAt([m[0] + n[0] * 0.1, m[1] + n[1] * 0.1]) > BALUSTRADE_OVER) length += len / steps
      }
    }
    if (length < 0.05) continue
    out.count++
    out.length += length
    out.ids.push(a.id)
    out.names.push(a.name)
  }
  return out
}

/**
 * Everything a cost estimate counts in the design. `earth` is the earthworks result when there
 * is something levelled (as the strip's cut and fill); `retaining` the retaining walls' profiles
 * against the finished ground (as Design › Ground › Retaining walls measures them).
 */
export function designQuantities(
  plan: Plan,
  earth: (Pick<EarthworksResult, 'cut' | 'fill'> & Partial<Pick<EarthworksResult, 'grid' | 'disturbed'>>) | null,
  retaining: RetainingProfile[],
  implied: ImpliedTotals | null = null,
  /** The finished ground the retaining walls are measured against, for how high the decks stand; none, no balustrades. */
  finished: { grid: Heightfield; origin: Vec2 } | null = null,
): DesignQuantities {
  const summaries = levelSummaries(plan)

  const floorArea = summaries.reduce((t, s) => t + s.gross.area, 0)
  // Every level built on the ground counts as ground floor, by type; the rest are framed.
  const onGround = summaries.filter(s => s.gross.area > 0 && levelBuildsAs(plan, s.level.id) !== 'framed')
  const ground = onGround.length ? groundFloors(plan, onGround) : null
  const uppers = summaries.filter(s => s.gross.area > 0 && !onGround.includes(s))

  // A slab area under an upper level's outline, with its top at that level's floor, is that
  // level's floor, poured on the ground (a split level's way before each level had a floor type),
  // not an outdoor slab and not a framed floor. A level given a floor type of its own is counted
  // above instead. A slab lower down (an alfresco under a first floor's overhang) stays outdoors.
  const slabUnder = { ...counted(), names: [] as string[], areas: [] as string[] }
  const claimed = new Set<string>()
  // Levels whose whole floor is such a slab: built on the ground too, for the steps between levels.
  const slabLevels: typeof summaries = []
  const upperParts: { name: string; area: number }[] = []
  for (const s of uppers) {
    let covered = 0
    for (const a of plan.areas) {
      if (claimed.has(a.id) || !slabIsFloorOf(plan, a, s.level.id, s.gross.outlines)) continue
      claimed.add(a.id)
      covered += Math.abs(signedArea(a.pts))
      slabUnder.count++
      slabUnder.ids.push(a.id)
      slabUnder.areas.push(a.name)
    }
    if (covered <= 0) {
      upperParts.push({ name: s.level.name, area: s.gross.area })
      continue
    }
    slabUnder.names.push(s.level.name)
    // A slab drawn inside the walls leaves a strip under them: when it covers most of the level,
    // the whole floor is slab, measured to the outside of the walls as the lowest floor is.
    const whole = covered >= SLAB_LEVEL_SHARE * s.gross.area
    if (whole) slabLevels.push(s)
    slabUnder.area += whole ? s.gross.area : covered
    upperParts.push({ name: s.level.name, area: whole ? 0 : Math.max(0, s.gross.area - covered) })
  }
  const framed = upperParts.filter(u => u.area > 0.01)
  // Where a framed upper floor has no floor under it, it stands on piers of its own (./framing).
  const pierLevels = uppers.filter(s => levelBuildsAs(plan, s.level.id) === 'framed').map(s => ({ name: s.level.name, count: subfloorFraming(plan, s.level.id).piers.length })).filter(x => x.count > 0)
  const upper = {
    area: framed.reduce((t, u) => t + u.area, 0),
    names: framed.map(u => u.name),
    parts: framed,
    ...(pierLevels.length ? { piers: { count: pierLevels.reduce((t, x) => t + x.count, 0), names: pierLevels.map(x => x.name) } } : {}),
  }

  const finishes = counted()
  const wet = Object.fromEntries(WET_ROOMS.map(w => [w.id, { ...counted(), names: [] as string[] }])) as DesignQuantities['wet']
  for (const s of summaries)
    for (const r of s.rooms) {
      // A second label in a space already named adds no floor.
      if (r.area === null || r.sameAs) continue
      // A courtyard is outside: no floor finish.
      if (!roomIsGarage(r.room) && !r.courtyard) {
        finishes.count++
        finishes.area += r.area
        finishes.ids.push(r.room.id)
      }
      const kind = roomWet(r.room)
      if (kind) {
        wet[kind].count++
        wet[kind].area += r.area
        wet[kind].ids.push(r.room.id)
        wet[kind].names.push(r.room.name)
      }
    }

  // A space nobody has put a room in is still floor: without it, a house with two rooms labelled
  // had floor finishes for those two alone.
  const unroomed = counted()
  for (const s of summaries) {
    const faces = planarFaces(plan.walls.filter(w => w.level === s.level.id))
    const taken = new Set([...s.rooms.map(r => faceAround(r.room.at, faces)), ...s.courtyards.map(c => c.face)])
    for (const f of faces) {
      if (f.area <= 0 || taken.has(f)) continue
      const inner = offsetPolygon(
        f.pts,
        f.thickness.map(t => t / 2),
      )
      unroomed.count++
      unroomed.area += Math.abs(signedArea(inner)) - islandsArea(f, faces)
    }
  }

  // The outside walls and the openings in them, level by level.
  const walls = { perimeter: 0, gross: 0, openings: 0, net: 0, ids: [] as string[] }
  const masonry = { count: 0, gross: 0, openings: 0, net: 0, ids: [] as string[] }
  const masonryIds = new Set<string>()
  const block = { count: 0, gross: 0, openings: 0, net: 0, ids: [] as string[] }
  const blockIds = new Set<string>()
  let between = 0
  // The house walls standing on retaining walls, and where along each.
  const seats = new Map<string, [number, number][]>()
  for (const w of plan.walls) if (w.kind === 'external') {
    const sp = seatsOfWall(plan, w)
    if (sp.length) seats.set(w.id, sp)
  }
  const along = (w: Wall, m: Vec2) => {
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1
    return ((m[0] - w.a[0]) * (w.b[0] - w.a[0]) + (m[1] - w.a[1]) * (w.b[1] - w.a[1])) / L
  }
  const seatedAt = (w: Wall, t: number) => !!seats.get(w.id)?.some(([t0, t1]) => t >= t0 - 0.01 && t <= t1 + 0.01)
  const windows = counted()
  const externalDoors = counted()
  const internalDoors = counted()
  const garageDoors = { ...counted(), sizes: [] as [number, number][] }
  const stackers = counted()
  const outsideOpenings: OutsideOpening[] = []
  for (const s of summaries) {
    const height = s.level.height
    const levelWalls = plan.walls.filter(w => w.level === s.level.id)
    // Split levels are drawn as separate closed outlines, so the wall where two meet is on the
    // outside of both. It's inside the house: only what rises above the part beside it is an
    // outside wall, and the strip the two outlines share is the lower level's to count.
    const others = levelsBeside(plan, s.level.id).map(l => ({ lower: l.elevation < s.level.elevation, top: floorRL(plan, l.id) + l.height, rings: summaries.find(x => x.level.id === l.id)?.gross.outlines ?? [] }))
    const coverAt = (out: Vec2, inn: Vec2) => {
      let top = -Infinity
      for (const o of others) if (o.rings.some(r => pointInPolygon(out[0], out[1], r) || (o.lower && pointInPolygon(inn[0], inn[1], r)))) top = Math.max(top, o.top)
      return top
    }
    // Walls drawn as masonry, priced as masonry: where along the outline they are.
    const masonryOn = levelWalls.some(isMasonryWall)
    const onMasonry = (m: Vec2) => {
      const w = wallOnOutline(levelWalls, m)
      if (!w || !isMasonryWall(w) || seatedAt(w, along(w, m))) return false
      masonryIds.add(w.id)
      return true
    }
    // Walls standing on retaining walls: block, with the wall under them.
    const blockOn = levelWalls.some(w => seats.has(w.id))
    const onBlock = (m: Vec2) => {
      const w = wallOnOutline(levelWalls, m)
      if (!w || !seatedAt(w, along(w, m))) return false
      blockIds.add(w.id)
      return true
    }
    // Each face to its own top: up to a roof whose eaves sit above the ceiling, else the ceiling.
    // The outline's, and each courtyard's, whose outside is inside its ring: `ccw` says the outside
    // is to the right of the ring (outsideRun), `into` how far in from the ring the house is.
    const floor = floorRL(plan, s.level.id)
    // Down from the floor, the band between it and the ceiling of the storey below (the floor's
    // structure) is this storey's face too where that face is flush with the one below, or overhangs
    // it: the cladding runs on through. Where it stands back over the storey below, that storey's roof
    // is in front of it. Not against a level beside this one (a split level), nor under the lowest floor.
    const beside = new Set(levelsBeside(plan, s.level.id).map(l => l.id))
    const under = summaries
      .filter(o => o.level.elevation < s.level.elevation && !beside.has(o.level.id) && o.gross.area > 0)
      .map(o => ({ top: ceilingRL(plan, o.level.id), has: (x: Vec2) => o.gross.outlines.some(r => pointInPolygon(x[0], x[1], r)) && !o.courtyards.some(c => pointInPolygon(x[0], x[1], c.ring)) }))
    const bandAt = under.length
      ? (m: Vec2, n: Vec2) => {
          if (under.some(u => u.has([m[0] + n[0] * FLUSH_PROBE, m[1] + n[1] * FLUSH_PROBE]))) return 0
          // Down to the ceiling of the storey it stands on there, or (overhanging) of the highest below.
          const on = under.filter(u => u.has([m[0] - n[0] * 0.05, m[1] - n[1] * 0.05]))
          return Math.max(0, floor - Math.max(...(on.length ? on : under).map(u => u.top)))
        }
      : undefined
    const cover = others.length ? coverAt : () => -Infinity
    const rings = [
      ...s.gross.outlines.map(ring => ({ ring, ccw: signedArea(ring) > 0, into: 0.05 })),
      ...s.courtyards.map(c => ({ ring: c.ring, ccw: signedArea(c.ring) < 0, into: -0.05 })),
    ]
    for (const { ring, ccw, into } of rings) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i]
        const q = ring[(i + 1) % ring.length]
        const len = Math.hypot(q[0] - p[0], q[1] - p[1])
        const high = wallTopAt(plan, s.level.id, insideEdgeMid(ring, i, into)) - floor
        if ((!others.length && !bandAt) || len < 1e-9) {
          walls.perimeter += len
          walls.gross += len * high
          if (masonryOn && len >= 1e-9) masonry.gross += outsideRun(p, q, ccw, high, floor, () => -Infinity, onMasonry).part
          if (blockOn && len >= 1e-9) block.gross += outsideRun(p, q, ccw, high, floor, () => -Infinity, onBlock).part
          continue
        }
        const open = outsideRun(p, q, ccw, high, floor, cover, masonryOn ? onMasonry : undefined, bandAt)
        walls.perimeter += open.length
        walls.gross += open.area
        masonry.gross += open.part
        if (blockOn) block.gross += outsideRun(p, q, ccw, high, floor, cover, onBlock, bandAt).part
      }
    }
    const outside = outsideWallIds(planarFaces(levelWalls))
    for (const c of s.courtyards) for (const w of c.face.walls) outside.add(w)
    const outer = new Set(outside)
    if (others.length) {
      const own = (p: Vec2) => s.gross.outlines.some(r => pointInPolygon(p[0], p[1], r))
      const inHouse = (p: Vec2) => others.some(o => o.rings.some(r => pointInPolygon(p[0], p[1], r)))
      for (const w of levelWalls) if (outside.has(w.id) && betweenParts(w, own, inHouse)) outside.delete(w.id)
      for (const w of levelWalls) if (w.kind === 'external' && outer.has(w.id) && !isMasonryWall(w) && !seats.has(w.id)) between += coveredPart(w, height, floor, own, p => coverAt(p, p))
    }
    walls.ids.push(...outside)
    // An opening is in an outside wall where one side of it is out in the open on its own level:
    // outside this level's outline, or in a courtyard its walls close in, and not against a split
    // level beside it, unless it sits wholly above that level's ceiling. What other storeys over
    // or under it do makes no difference.
    const inside = (p: Vec2) => s.gross.outlines.some(r => pointInPolygon(p[0], p[1], r)) && !s.courtyards.some(c => pointInPolygon(p[0], p[1], c.ring))
    for (const o of plan.openings) {
      const w = levelWalls.find(x => x.id === o.wall)
      if (!w) continue
      const a = openingArea(o, height)
      const bottom = floor + o.sill
      const out = openingOutside(o, w, p => {
        if (inside(p)) return false
        let top = -Infinity
        for (const x of others) if (x.rings.some(r => pointInPolygon(p[0], p[1], r))) top = Math.max(top, x.top)
        return bottom >= top - 0.1
      })
      // Its area comes off the outside walls' where its wall is one of them.
      if (out && outer.has(w.id)) {
        walls.openings += a
        const onBlockWall = seatedAt(w, o.offset)
        if (onBlockWall) block.openings += a
        else if (isMasonryWall(w)) masonry.openings += a
        if (a > 0) outsideOpenings.push({ id: o.id, kind: o.kind, width: o.width, height: a / o.width, masonry: !onBlockWall && isMasonryWall(w), ...(onBlockWall ? { block: true } : {}) })
      }
      const add = (c: Counted) => {
        c.count++
        c.area += a
        c.ids.push(o.id)
      }
      if (o.kind === 'window') add(windows)
      else if (o.kind === 'garage') {
        add(garageDoors)
        garageDoors.sizes.push([o.width, o.height])
      } else if (o.kind === 'door' && (stackerPanels(openingStyle(o)) || (out && GLASS_PANEL_DOORS.includes(openingStyle(o) as string)))) add(stackers)
      else if (o.kind === 'door') add(out ? externalDoors : internalDoors)
    }
  }
  walls.net = Math.max(0, walls.gross - walls.openings)
  masonry.net = Math.max(0, masonry.gross - masonry.openings)
  masonry.ids = [...masonryIds]
  masonry.count = masonry.ids.length
  block.net = Math.max(0, block.gross - block.openings)
  block.ids = [...blockIds]
  block.count = block.ids.length

  const stairs = { count: plan.stairs.length, area: 0, ids: plan.stairs.map(s => s.id), rises: plan.stairs.map(s => stairRise(plan, s)) }

  const roofs = { ...counted(), first: null as Roof | null }
  for (const r of plan.roofs) {
    const g = roofGeometry(r)
    // A roof with a storey built over all of it isn't a roof that gets built (Design › Roofs flags it).
    if (g.error || roofCoveredBy(plan, r)) continue
    roofs.count++
    // Each roof as it is shown (to 0.1 m², the Overview and the PDF roof plan), so the priced total is their sum (LF-21).
    roofs.area = Math.round((roofs.area + Math.round(g.area * 10) / 10) * 10) / 10
    roofs.ids.push(r.id)
    roofs.first ??= r
  }

  const outdoor = Object.fromEntries((['slab', 'driveway', 'deck', 'garden'] as AreaKind[]).map(k => [k, { ...counted(), names: [] as string[] }])) as DesignQuantities['outdoor']
  for (const s of summaries)
    for (const a of s.areas) {
      if (claimed.has(a.area.id)) continue
      const c = outdoor[areaKind(a.area)]
      c.count++
      c.area += a.size
      c.ids.push(a.area.id)
      c.names.push(a.area.name)
    }

  const set = (): RetainingSet => ({ ...counted(), length: 0, maxHeight: 0 })
  const retain = { sleeper: set(), block: set() }
  for (const p of retaining) {
    const c = retain[retainingSet(plan, p.wall)]
    c.count++
    c.area += p.faceArea
    c.length += p.length
    c.maxHeight = Math.max(c.maxHeight, p.maxHeight)
    c.ids.push(p.wall.id)
  }
  for (const { copy } of wallCopies(plan)) {
    const w = retaining.find(p => p.wall.id === copy)?.wall
    if (w) {
      const c = retain[retainingSet(plan, w)]
      c.copies = (c.copies ?? 0) + 1
    }
  }

  return {
    floorArea,
    ground,
    upper,
    slabUnder,
    finishes,
    unroomed,
    wet,
    walls: { ...walls, masonry, ...(block.count ? { block } : {}), ...(between > 0.01 ? { between } : {}) },
    windows,
    externalDoors,
    internalDoors,
    garageDoors,
    stackers,
    library: libraryQuantities(plan),
    stairs,
    stepWalls: stepWallsOf(plan, summaries, [...onGround, ...slabLevels], slabLevels),
    balustrades: finished ? balustradesOf(plan, summaries, finished) : null,
    roofs,
    outdoor,
    earth: earth ? { cut: earth.cut, fill: earth.fill, net: earth.cut - earth.fill, topsoil: topsoilStrip(plan, earth) } : null,
    retaining: retain,
    impliedRetaining: implied,
    outsideOpenings,
  }
}
