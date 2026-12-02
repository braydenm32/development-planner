// Key numbers the panels, the summary strip and the Overview all show. Each is worked out
// here once, so a number reads the same wherever it appears (moved out of PlanSections).

import { balancingShift, type EarthworksResult, type PreparedEarthworks } from '../lib/earthworks'
import { centroidOf, pointInPolygon, signedArea, unionArea, type Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { bearingName, type Terrain } from '../lib/terrain'
import { AREA_STEP } from './areaLevel'
import { levelBuildsAs } from './floorTypes'
import { buildingOutline, faceAround, islandFaces, islandsArea, levelFloorAreas, offsetPolygon, planarFaces, roomShape, type Face } from './geometry'
import { areaKind, areaTopRL, floorRL, houseWalls, sortedLevels, toSite, type Area, type Level, type Plan, type Placement, type Roof, type Room, type Wall } from './model'
import { boundaryClearances, type BoundaryClearance } from './placement'
import type { RetainingProfile } from './retaining'
import { roomIsGarage, roomTypeInfo } from './roomTypes'
import { roofGeometry, type RoofGeometry } from './roof'
import { roofEavesRL, wallTopRL } from './roofline'

export interface LevelSummary {
  level: Level
  /**
   * `sameAs` is set on a label that sits in a space another label already names (a wall between
   * them went): its area is that same space's, and totals count the space once, under the first.
   */
  rooms: { room: Room; area: number | null; sameAs?: Room; courtyard?: true }[]
  areas: { area: Area; size: number }[]
  /**
   * The outside of the walls: its rings and floor area. A wall shared with a lower level beside it
   * (a split level) is counted in that level's area, not twice (levelFloorAreas). Its courtyards
   * are off the area, though not cut out of the rings.
   */
  gross: { outlines: Vec2[][]; area: number }
  /** The same floor to the inside of its outside walls, the walls between rooms included (m²): what gross floor area counts. */
  inside: number
  /**
   * Spaces its walls close in all round that are outside all the same (courtyardsOf), each with its
   * ring to the courtyard side of its walls. Off `gross` and `inside`; their walls are outside walls.
   */
  courtyards: { face: Face; ring: Vec2[] }[]
}

/**
 * The level's floor inside its outside walls: the outline's inner face, where `outside` is to its outer
 * face, less its courtyards (`yards`) to the house side of their walls.
 */
function insideArea(faces: Face[], rawOutside: number, floorArea: number, yards: Iterable<Face>): number {
  // The outer face runs clockwise, so a negative offset moves the centreline in to the walls' inside face.
  // A group of walls standing free in a room is inside the house already (islandFaces).
  const islands = islandFaces(faces)
  const rings = faces.filter(f => f.area < 0 && !islands.has(f)).map(f => offsetPolygon(f.pts, f.thickness.map(t => -t / 2)))
  const within = rings.reduce((t, r) => t + Math.abs(signedArea(r)), 0)
  let inside = within
  // A courtyard against an outside wall stops at that wall's inside face: only the part within the rings comes off.
  for (const y of yards) {
    const round = offsetPolygon(y.pts, y.thickness.map(t => -t / 2))
    inside -= within + Math.abs(signedArea(round)) - unionArea([...rings, round]) - islandsArea(y, faces)
  }
  // A wall shared with a split level beside it is inside the house: its strip was taken off `floorArea`, and counts here
  // (with its two ends, 0.1 m² or so more than the wall between the inside faces).
  return Math.min(floorArea, Math.max(0, inside + (rawOutside - floorArea)))
}

/**
 * Is this outdoor area a level's floor: a concrete slab under the level's outline with its top within
 * one step (AREA_STEP) of its floor? A split level drawn before each level had a floor type has its
 * floor drawn that way, on a level built framed (designQuantities counts it as slab on ground).
 */
export function slabIsFloorOf(plan: Plan, a: Area, levelId: string, outlines: Vec2[][]): boolean {
  if (areaKind(a) !== 'slab' || a.pts.length < 3) return false
  const c = centroidOf(a.pts)
  if (!outlines.some(o => pointInPolygon(c[0], c[1], o))) return false
  return Math.abs(areaTopRL(plan, a) - floorRL(plan, levelId)) <= AREA_STEP + 1e-6
}

/** A name that says courtyard ("Courtyard", "Rear courtyard"), any case. */
const COURTYARD = /courtyard/i

/** A room labelled as a courtyard: by its name, unless its type says it is a room of another kind. */
const courtyardRoom = (r: Room) => COURTYARD.test(r.name) && (roomTypeInfo(r) === null || r.type === 'other')

/**
 * A level's courtyards: spaces its walls close in all round that are outside all the same. A space
 * with no room in it is one only when an outdoor area that goes with the level (or the site) has its
 * middle there and says so: a garden (a lawn or garden bed, which can't be a floor), or another kind
 * named a courtyard. Never a driveway, nor a slab that is an upper level's floor (`floorSlab`), and a
 * plain slab or deck stays floor: an older split level's floor was drawn that way. A room labelled as
 * a courtyard (courtyardRoom) makes its space one too.
 */
function courtyardsOf(plan: Plan, levelId: string, faces: Face[], floorSlab: (a: Area) => boolean): Set<Face> {
  const out = new Set<Face>()
  const roomed = new Set<Face>()
  for (const r of plan.rooms) {
    if (r.level !== levelId) continue
    const f = faceAround(r.at, faces)
    if (!f) continue
    if (courtyardRoom(r)) out.add(f)
    else roomed.add(f)
  }
  for (const a of plan.areas) {
    if (a.pts.length < 3 || (a.level !== levelId && !a.site)) continue
    const kind = areaKind(a)
    if (kind === 'driveway' || (kind !== 'garden' && !COURTYARD.test(a.name)) || floorSlab(a)) continue
    const f = faceAround(centroidOf(a.pts), faces)
    if (f) out.add(f)
  }
  for (const f of roomed) out.delete(f)
  return out
}

/**
 * The last summaries, by the parts of the plan they're worked out from: the strip, the checks,
 * Costs and the plan's own words all ask after each change, and most changes (a slope, a floor
 * level, a cost choice) leave the levels, walls, rooms and outdoor areas as they were. `ffl` is the
 * floor level they were worked out at when they depend on it (fflMatters), else null.
 */
let lastSummaries: { of: [Plan['levels'], Plan['walls'], Plan['rooms'], Plan['areas']]; ffl: number | null; out: LevelSummary[] } | null = null

/**
 * Whether the summaries depend on where the floors are as well: a slab named a courtyard with an RL
 * of its own is an upper level's floor, or not, as the floors move (slabIsFloorOf), and so a
 * courtyard or not. Other areas' tops move with the floors.
 */
const fflMatters = (plan: Plan) => plan.areas.some(a => a.rl !== undefined && areaKind(a) === 'slab' && COURTYARD.test(a.name))

/** Rooms, outdoor areas and floor area of each level, lowest first. */
export function levelSummaries(plan: Plan): LevelSummary[] {
  const of: [Plan['levels'], Plan['walls'], Plan['rooms'], Plan['areas']] = [plan.levels, plan.walls, plan.rooms, plan.areas]
  const ffl = fflMatters(plan) ? plan.placement.ffl : null
  if (lastSummaries && lastSummaries.ffl === ffl && lastSummaries.of.every((x, i) => x === of[i])) return lastSummaries.out
  const out = summariesOf(plan)
  lastSummaries = { of, ffl, out }
  return out
}

function summariesOf(plan: Plan): LevelSummary[] {
  const floor = levelFloorAreas(plan)
  const levels = sortedLevels(plan)
  const facesOf = levels.map(l => planarFaces(plan.walls.filter(w => w.level === l.id)))
  const outlineOf = facesOf.map(faces => buildingOutline(faces))
  // Levels built framed, whose floor a slab area under them can be (as designQuantities counts it).
  const framed = levels.flatMap((l, i) => (levelBuildsAs(plan, l.id) === 'framed' && outlineOf[i].area > 0 ? [{ id: l.id, outlines: outlineOf[i].outlines }] : []))
  const floorSlab = (a: Area) => framed.some(u => slabIsFloorOf(plan, a, u.id, u.outlines))
  return levels.map((l, i) => {
    const faces = facesOf[i]
    const yards = courtyardsOf(plan, l.id, faces, floorSlab)
    const named = new Map<Face, Room>()
    const rooms = plan.rooms
      .filter(r => r.level === l.id)
      .map(r => {
        const face = faceAround(r.at, faces)
        const first = face ? named.get(face) : undefined
        if (face && !first) named.set(face, r)
        return { room: r, area: roomShape(r, faces)?.area ?? null, ...(first ? { sameAs: first } : {}), ...(face && yards.has(face) ? { courtyard: true as const } : {}) }
      })
    const areas = plan.areas.filter(a => a.level === l.id).map(a => ({ area: a, size: Math.abs(signedArea(a.pts)) }))
    const outline = outlineOf[i]
    const floorArea = floor.get(l.id) ?? 0
    // A courtyard comes off the floor to the outside of the walls round it: the courtyard side.
    const courtyards = [...yards].map(face => ({ face, ring: offsetPolygon(face.pts, face.thickness.map(t => t / 2)) }))
    const area = Math.max(0, courtyards.reduce((t, c) => t - (Math.abs(signedArea(c.ring)) - islandsArea(c.face, faces)), floorArea))
    return { level: l, rooms, areas, gross: { outlines: outline.outlines, area }, inside: Math.min(area, insideArea(faces, outline.area, floorArea, yards)), courtyards }
  })
}

/** One car space of a garage or carport stays out of gross floor area, up to this much (m²): the Housing Code's definition. */
export const GFA_CAR_SPACE = 18

export interface FloorAreas {
  /** Every level to the outside of its walls (m²): the app's "Floor area", which Costs price. */
  outside: number
  /** Every level to the inside of its outside walls, the walls between rooms included (m²). */
  inside: number
  /** Rooms that are a garage or carport, inside their own walls (m²). */
  garages: number
  /** The part of the garages gross floor area leaves out: one car space, up to GFA_CAR_SPACE. */
  carSpace: number
  /**
   * Gross floor area as the planning rules count it: inside the outside walls, less one car space.
   * The one figure for the floor area check, the floor space ratio and (less the whole garage)
   * BASIX's conditioned area. Stairs and voids over a floor below aren't taken off: the plan
   * doesn't say which they are, and leaving them in errs on the safe side.
   */
  gfa: number
}

/** The house's floor areas on each basis, from its level summaries. */
export function floorAreasOf(summaries: LevelSummary[]): FloorAreas {
  const outside = summaries.reduce((t, s) => t + s.gross.area, 0)
  const inside = summaries.reduce((t, s) => t + s.inside, 0)
  const garages = summaries.reduce((t, s) => t + s.rooms.reduce((a, r) => a + (roomIsGarage(r.room) && !r.sameAs ? (r.area ?? 0) : 0), 0), 0)
  const carSpace = Math.min(garages, GFA_CAR_SPACE)
  return { outside, inside, garages, carSpace, gfa: Math.max(0, inside - carSpace) }
}

/** Gross floor area and the areas it comes from (see FloorAreas). */
export const grossFloorArea = (plan: Plan): FloorAreas => floorAreasOf(levelSummaries(plan))

/**
 * All the rooms on a level together (m²), each enclosed space counted once however many labels sit
 * in it. Each room goes in as it is shown, to 0.01 m², so the total is the sum of the list above it
 * and the levels' totals add to the house's (169.55 used to sit over 70.43 + 99.11).
 */
export const roomsTotal = (rooms: LevelSummary['rooms']): number => Math.round(rooms.reduce((t, r) => t + (r.sameAs ? 0 : Math.round((r.area ?? 0) * 100)), 0)) / 100

/** The room label that already names the space this one sits in (the first drawn there), or null when it has the space to itself. */
export function sameSpaceAs(plan: Plan, room: Room): Room | null {
  const faces = planarFaces(plan.walls.filter(w => w.level === room.level))
  const face = faceAround(room.at, faces)
  if (!face) return null
  const first = plan.rooms.find(r => r.level === room.level && faceAround(r.at, faces) === face)
  return first && first.id !== room.id ? first : null
}

/** A room's floor area, as the Rooms & areas panel works it out; null when its walls don't enclose it. */
export function roomArea(plan: Plan, room: Room): number | null {
  return roomShape(room, planarFaces(plan.walls.filter(w => w.level === room.level)))?.area ?? null
}

/** The most a roof rises above the natural ground directly under it, checked at every corner and ridge point. */
export function roofAboveGround(plan: Plan, r: Roof, g: RoofGeometry, survey: Survey, terrain: Terrain): number {
  const pl = plan.placement
  const base = roofEavesRL(plan, r)
  let aboveGround = 0
  for (let i = 0; i < g.mesh.pos.length; i += 3) {
    const q = toSite([g.mesh.pos[i], g.mesh.pos[i + 1]], pl, survey.origin)
    aboveGround = Math.max(aboveGround, base + g.mesh.pos[i + 2] - terrain.grid.sample(q[0], q[1]))
  }
  return aboveGround
}

/** The roof that rises highest above the ground, with its height; null with no roofs that build. */
export function tallestRoof(plan: Plan, survey: Survey, terrain: Terrain): { roof: Roof; height: number } | null {
  let best: { roof: Roof; height: number } | null = null
  for (const r of plan.roofs) {
    const g = roofGeometry(r)
    if (g.error) continue
    const height = roofAboveGround(plan, r, g, survey, terrain)
    if (!best || height > best.height) best = { roof: r, height }
  }
  return best
}

/**
 * Building height: the highest point of the house above the natural ground straight under it,
 * read at every roof's corners and ridges and at the tops of the walls. The one figure for the
 * summary strip, the Overview, Design › Roofs, Review › Checks and Design › Sections, so a
 * storey with no roof yet (or a roof left on the storey below) still counts. 0 with nothing drawn.
 */
export function buildingHeight(plan: Plan, survey: Survey, terrain: Terrain): number {
  let h = 0
  for (const r of plan.roofs) {
    const g = roofGeometry(r)
    if (!g.error) h = Math.max(h, roofAboveGround(plan, r, g, survey, terrain))
  }
  for (const w of houseWalls(plan.walls)) {
    const level = plan.levels.find(l => l.id === w.level)
    if (!level) continue
    const top = wallTopRL(plan, w)
    for (const p of [w.a, w.b]) {
      const s = toSite(p, plan.placement, survey.origin)
      h = Math.max(h, top - terrain.grid.sample(s[0], s[1]))
    }
  }
  return h
}

/** Which sides of the block the batters run into, by the way each side faces ("north"). */
export function boundarySides(r: Pick<EarthworksResult, 'boundaryEdges'>, survey: Survey): string[] {
  return [
    ...new Set(
      r.boundaryEdges.map(i => {
        const a = survey.boundary[i]
        const b = survey.boundary[(i + 1) % survey.boundary.length]
        return bearingName(((Math.atan2(b[1] - a[1], -(b[0] - a[0])) * 180) / Math.PI + 360) % 360)
      }),
    ),
  ]
}

/** "east, north and west" */
export const andList = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

const ALL = ['', '', 'both', 'all three', 'all four', 'all five', 'all six']

/**
 * Which boundaries the batters cross, in words: "the south boundary", "the north and east
 * boundaries", "all four boundaries". Null when they cross none.
 */
export function crossedBoundaries(r: Pick<EarthworksResult, 'boundaryEdges'>, survey: Survey): string | null {
  const edges = new Set(r.boundaryEdges)
  if (!edges.size) return null
  const n = survey.boundary.length
  if (edges.size === n && n > 1) return ALL[n] ? `${ALL[n]} boundaries` : 'every boundary'
  const sides = boundarySides(r, survey)
  return `the ${andList(sides)} boundar${sides.length > 1 ? 'ies' : 'y'}`
}

export interface PlacementInfo {
  /** Natural ground at the outline's corners. */
  minRL: number
  maxRL: number
  /** Natural ground at the middle of the house. */
  centreRL: number
  /** Distance from the house to each side of the block. */
  sides: BoundaryClearance[]
}

/**
 * The ground under the house and its distance to each side of the block, from the house's outline
 * rings (every level's, lowest first: see houseOutline). With `names` (each ring's level), each
 * side also says which level is nearest it, when the rings are on more than one.
 */
export function placementInfo(gross: Vec2[][], pl: Placement, survey: Survey, terrain: Terrain, names?: string[]): PlacementInfo | null {
  const outline = gross.flat()
  if (!outline.length) return null
  const site = outline.map(p => toSite(p, pl, survey.origin))
  const levels = site.map(p => terrain.grid.sample(p[0], p[1]))
  const centre = toSite(centroidOf(gross[0]), pl, survey.origin)

  // Distance from the house to each side of the block.
  const sides = boundaryClearances(gross, pl, survey)
  const levelNames = names ? [...new Set(names)] : []
  if (names && levelNames.length > 1) {
    const each = levelNames.map(name => ({ name, sides: boundaryClearances(gross.filter((_, i) => names[i] === name), pl, survey) }))
    sides.forEach((s, i) => {
      // The level that sets this side's number: furthest over it, or else nearest.
      const key = (c: BoundaryClearance) => (c.over > 0 ? -c.over : c.dist)
      const best = each.filter(e => e.sides[i]).sort((a, b) => key(a.sides[i]) - key(b.sides[i]))[0]
      if (best) s.level = best.name
    })
  }
  return {
    minRL: Math.min(...levels),
    maxRL: Math.max(...levels),
    centreRL: terrain.grid.sample(centre[0], centre[1]),
    sides,
  }
}

/** Label for a side of the block: "North side", or "North side (2)" when two sides face the same way. */
export function sideLabel(sides: BoundaryClearance[], s: BoundaryClearance): string {
  const same = sides.filter(x => x.name === s.name)
  return `${s.name[0].toUpperCase()}${s.name.slice(1)} side${same.length > 1 ? ` (${same.indexOf(s) + 1})` : ''}`
}

/** The floor RL Balance sets: the floor moved by the balancing shift, to the nearest 10 mm; null if there is no shift. */
export const balancedRL = (ffl: number, shift: number | null): number | null => (shift === null ? null : Math.round((ffl + shift) * 100) / 100)

/** The floor RL where cut and fill are about equal, to the 10 mm that Balance sets; null if it can't be found. */
export function balancedFloorRL(plan: Plan, prep: PreparedEarthworks): number | null {
  return balancedRL(floorRL(plan), balancingShift(prep))
}

/** Retaining walls holding back more than this (ground to ground) need an engineer: the app's one figure, from the checks. */
export { ENGINEER_HEIGHT, needsEngineer } from '../checks/engineer'

/**
 * How far the ground comes up a house wall above its floor (m): the most, along both faces, of
 * the ground just outside each face less the floor. Negative when the ground stays below the floor.
 * Where a retaining wall runs against the house wall (`retained`, measured on the same ground), the
 * earth there is what that wall holds back on its earth side, as its panel says (CE-03): just off
 * the house wall the ground is inside the retaining wall's own strip, where the grid blends both sides.
 */
export function earthAgainstWall(w: Wall, floor: number, groundAt: (p: Vec2) => number, retained: RetainingProfile[] = []): number {
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  if (len < 1e-6) return -Infinity
  const d: Vec2 = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len]
  const off = w.thickness / 2 + 0.2
  const n = Math.max(2, Math.ceil(len / 0.5))
  let most = -Infinity
  for (let i = 0; i <= n; i++) {
    const t = (len * i) / n
    const p: Vec2 = [w.a[0] + d[0] * t, w.a[1] + d[1] * t]
    for (const s of [1, -1]) {
      const q: Vec2 = [p[0] - d[1] * off * s, p[1] + d[0] * off * s]
      most = Math.max(most, (retainedAt(retained, q, w.thickness / 2 + 0.2) ?? groundAt(q)) - floor)
    }
  }
  return most
}

/** The earth a retaining wall holds back on its earth side beside `q`, when `q` is within `reach` (m) of one's line; else null. */
function retainedAt(walls: RetainingProfile[], q: Vec2, reach: number): number | null {
  for (const p of walls) {
    const w = p.wall
    if (!p.high || p.length < 1e-6) continue
    const d: Vec2 = [(w.b[0] - w.a[0]) / p.length, (w.b[1] - w.a[1]) / p.length]
    const along = (q[0] - w.a[0]) * d[0] + (q[1] - w.a[1]) * d[1]
    const across = Math.abs(-(q[0] - w.a[0]) * d[1] + (q[1] - w.a[1]) * d[0])
    if (along < -0.05 || along > p.length + 0.05 || across > w.thickness / 2 + reach) continue
    const x = p.samples.reduce((a, b) => (Math.abs(b.s - along) < Math.abs(a.s - along) ? b : a))
    return x[p.high]
  }
  return null
}
