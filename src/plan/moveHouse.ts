// Moving the house on the block (the Move house tool, turning it, Centre on block, the distances to
// the boundary, Best spot's Move the house here): what goes with it and what stays. The house's
// own things are in its frame, so they go with it. Outdoor things go with it only when they belong
// with the house: paths, outdoor steps, decks, slabs, lawns and garden beds that touch the house or
// touch a thing that does. Things out in the yard that touch nothing stay where they are on the
// block, and so do fences. A driveway keeps its street end where it is and stretches or shortens
// at the house end, keeping its width and its join to the garage; when the move would leave it too
// short or running through the house it stays as it was, and the move says so. One change, so one
// undo step.

import { bounds, pathLength, pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { landOf, type LandPiece } from '../landscape/model'
import { driveEndPoints } from './driveway'
import { buildingOutline, closestOnSegment, planarFaces } from './geometry'
import { areaKind, fromSite, houseWalls, toSite, type Area, type Placement, type Plan } from './model'

/** The block the house sits on: its survey origin and boundary, in the survey's local frame. */
export interface SiteFrame {
  origin: Vec2
  boundary: Vec2[]
}

/** Why a driveway couldn't follow the house. */
export type KeptWhy = 'short' | 'house'

export interface HouseMove {
  plan: Plan
  /** Driveways left where they were on the block, and why. */
  kept: { id: string; name: string; why: KeptWhy }[]
}

/** How near the house's outside an outdoor thing's edge has to come to touch it (m), as an area drawn against it does. */
const TOUCH_HOUSE = 0.3
/** How near two outdoor things have to come to touch (m). */
const TOUCH_THING = 0.15
/** A driveway shorter than this (m) after a move is too short to be one. */
const MIN_DRIVE = 1
/** A driveway running this much further into the house (m²) than it did is running through it. */
const INTO_HOUSE = 0.5

/** A shape to test touching with: an outline, or a line with a width, in the house's frame. */
interface Shape {
  id: string
  /** An outline (closed) or a centreline (open). */
  pts: Vec2[]
  closed: boolean
  /** Half its width, for a line. */
  r: number
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0]

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const d1 = cross(sub(b, a), sub(c, a))
  const d2 = cross(sub(b, a), sub(d, a))
  const d3 = cross(sub(d, c), sub(a, c))
  const d4 = cross(sub(d, c), sub(b, c))
  return d1 * d2 < 0 && d3 * d4 < 0
}

function segDist(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number {
  if (segmentsCross(a, b, c, d)) return 0
  return Math.min(closestOnSegment(a, c, d).dist, closestOnSegment(b, c, d).dist, closestOnSegment(c, a, b).dist, closestOnSegment(d, a, b).dist)
}

const edges = (s: Pick<Shape, 'pts' | 'closed'>): [Vec2, Vec2][] => {
  const out: [Vec2, Vec2][] = []
  const n = s.pts.length
  for (let i = 0; i + (s.closed ? 0 : 1) < n; i++) out.push([s.pts[i], s.pts[(i + 1) % n]])
  return out
}

/** How far apart two shapes' edges or lines are: 0 where they cross or one is inside the other. */
function gap(p: Pick<Shape, 'pts' | 'closed'>, q: Pick<Shape, 'pts' | 'closed'>): number {
  if (q.closed && q.pts.length >= 3 && p.pts.some(v => pointInPolygon(v[0], v[1], q.pts))) return 0
  if (p.closed && p.pts.length >= 3 && q.pts.some(v => pointInPolygon(v[0], v[1], p.pts))) return 0
  let best = Infinity
  for (const [a, b] of edges(p)) for (const [c, d] of edges(q)) best = Math.min(best, segDist(a, b, c, d))
  return best
}

/** How far a point is from an outline: 0 inside it. */
function pointGap(q: Vec2, ring: Vec2[]): number {
  if (ring.length >= 3 && pointInPolygon(q[0], q[1], ring)) return 0
  return Math.min(...ring.map((a, i) => closestOnSegment(q, a, ring[(i + 1) % ring.length]).dist))
}

/** The house's outline on every level, in its own frame. */
function houseOutlines(plan: Plan): Vec2[][] {
  return plan.levels.flatMap(l => buildingOutline(planarFaces(houseWalls(plan.walls.filter(w => w.level === l.id)))).outlines)
}

/** A landscaping piece as a shape in the house's frame (paths and steps as a line with their width), or null for a fence, which stays. */
function landShape(p: LandPiece, pl: Placement): Shape | null {
  const pts = p.pts.map(q => fromSite(q, pl, [0, 0]))
  if (p.kind === 'path' || p.kind === 'steps') return { id: p.id, pts, closed: false, r: p.width / 2 }
  if (p.kind === 'bed') return { id: p.id, pts, closed: true, r: 0 }
  return null
}

/**
 * The outdoor things that belong with the house: those touching it, and those touching one of
 * them, and so on. Driveways aren't among them (they stretch) and neither are fences (they stay).
 */
export function thingsWithHouse(plan: Plan): Set<string> {
  const house = houseOutlines(plan).map(r => ({ pts: r, closed: true }))
  const shapes: Shape[] = [
    ...plan.areas.filter(a => areaKind(a) !== 'driveway' && a.pts.length >= 3).map(a => ({ id: a.id, pts: a.pts, closed: true, r: 0 })),
    ...landOf(plan).flatMap(p => {
      const s = landShape(p, plan.placement)
      return s ? [s] : []
    }),
  ]
  const carried = new Set<string>()
  let wave = shapes.filter(s => house.some(h => gap(s, h) <= s.r + TOUCH_HOUSE))
  while (wave.length) {
    for (const s of wave) carried.add(s.id)
    const from = wave
    wave = shapes.filter(s => !carried.has(s.id) && from.some(f => gap(s, f) <= s.r + f.r + TOUCH_THING))
  }
  return carried
}

/** Further inside the house's outline than this (m) is past its walls, not just up against them. */
const DEEP = 0.3

/** How much of an outline (survey frame) is well inside the house's outlines (m²), past its walls, on a 0.25 m grid. */
function intoHouse(poly: Vec2[], house: Vec2[][]): number {
  const h = 0.25
  const p = bounds(poly)
  const b = bounds(house.flat())
  // Only the squares over the house can count: a drive stretched to a house sent kilometres off (a
  // coordinate typed wrong) covers millions of others.
  const first = (lo: number, from: number) => Math.max(0, Math.floor((from - lo) / h - 0.5))
  let n = 0
  for (let i = first(p.minX, b.minX), x; (x = p.minX + (i + 0.5) * h) < p.maxX && x <= b.maxX; i++)
    for (let j = first(p.minY, b.minY), y; (y = p.minY + (j + 0.5) * h) < p.maxY && y <= b.maxY; j++) {
      if (!pointInPolygon(x, y, poly)) continue
      const r = house.find(q => pointInPolygon(x, y, q))
      if (r && r.every((a, i) => closestOnSegment([x, y], a, r[(i + 1) % r.length]).dist > DEEP)) n++
    }
  return n * h * h
}

/** Chainage along a line of the point on it nearest `p`. */
function chainage(p: Vec2, line: Vec2[]): number {
  let best = { d: Infinity, s: 0 }
  let run = 0
  for (let i = 0; i + 1 < line.length; i++) {
    const c = closestOnSegment(p, line[i], line[i + 1])
    const l = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1])
    if (c.dist < best.d - 1e-9) best = { d: c.dist, s: run + c.t * l }
    run += l
  }
  return best.s
}

/**
 * A driveway after the house moves from `from` to `to`, its street end staying where it is on the
 * block: each corner goes with the house by how near it is to the garage end along the drive, all
 * the way at the garage end and not at all at the street end. Its outline in the house's new frame,
 * or why it can't (too short, or it would run through the house).
 */
function stretchDrive(plan: Plan, area: Area, to: Placement, site: SiteFrame): { pts: Vec2[] } | { why: KeptWhy } | null {
  const o = site.origin
  const ends = driveEndPoints(plan, area, o, site.boundary)
  if (!ends || !ends.atHouse) return null
  const line = ends.path ?? [ends.garage, ends.street]
  const length = pathLength(line)
  if (length < 1e-6) return null
  const carry = (q: Vec2): Vec2 => toSite(fromSite(q, plan.placement, o), to, o)
  const before = houseOutlines(plan).map(r => r.map(p => toSite(p, plan.placement, o)))
  const moved = ends.poly.map(q => {
    // Corners up against the house go with it; the rest by how near the garage end they are along the drive.
    const atHouse = before.some(r => pointInPolygon(q[0], q[1], r) || r.some((a, i) => closestOnSegment(q, a, r[(i + 1) % r.length]).dist <= TOUCH_HOUSE))
    const t = atHouse ? 1 : Math.min(1, Math.max(0, 1 - chainage(q, line) / length))
    const m = carry(q)
    return [q[0] + (m[0] - q[0]) * t, q[1] + (m[1] - q[1]) * t] as Vec2
  })
  // Too short: turned inside out, or the garage end comes up to (or past) the street end.
  const a0 = signedArea(ends.poly)
  const a1 = signedArea(moved)
  if (Math.sign(a0) !== Math.sign(a1) || Math.abs(a1) < 0.5) return { why: 'short' }
  // Through the house: further into its outline than it was.
  const now = houseOutlines(plan).map(r => r.map(p => toSite(p, to, o)))
  if (intoHouse(moved, now) > intoHouse(ends.poly, before) + INTO_HOUSE) return { why: 'house' }
  const next: Plan = { ...plan, placement: to, areas: plan.areas.map(a => (a.id === area.id ? { ...a, pts: moved.map(q => fromSite(q, to, o)) } : a)) }
  const after = driveEndPoints(next, next.areas.find(a => a.id === area.id)!, o, site.boundary)
  const run = (e: { garage: Vec2; street: Vec2 }) => sub(e.street, e.garage)
  if (!after || Math.hypot(...sub(after.street, ends.street)) > 0.5 || after.length < MIN_DRIVE) return { why: 'short' }
  const r0 = run(ends)
  const r1 = run(after)
  if (r0[0] * r1[0] + r0[1] * r1[1] <= 0) return { why: 'short' }
  return { pts: moved.map(q => fromSite(q, to, o)) }
}

const sameSpot = (a: Placement, b: Placement) => a.e === b.e && a.n === b.n && a.rotation === b.rotation

/**
 * The plan with the house moved to `to` (see the file's note). A floor raised or lowered with the
 * move takes the levels of the things that go with the house with it.
 */
export function moveHouse(plan: Plan, to: Placement, site: SiteFrame): HouseMove {
  const from = plan.placement
  if (sameSpot(from, to)) return { plan: from.ffl === to.ffl ? plan : { ...plan, placement: to }, kept: [] }
  const o = site.origin
  const carried = thingsWithHouse(plan)
  const up = Math.round((to.ffl - from.ffl) * 1000) / 1000
  const lift = (rl: number | undefined) => (rl === undefined || !up ? rl : Math.round((rl + up) * 1000) / 1000)
  // A point that stays where it is on the block, in the house's new frame.
  const stay = (p: Vec2): Vec2 => {
    const q = fromSite(toSite(p, from, o), to, o)
    return [Math.round(q[0] * 1e4) / 1e4, Math.round(q[1] * 1e4) / 1e4]
  }
  const kept: HouseMove['kept'] = []
  const areas = plan.areas.map(a => {
    if (areaKind(a) === 'driveway') {
      const s = stretchDrive(plan, a, to, site)
      if (s && 'pts' in s) return { ...a, pts: s.pts }
      if (s) kept.push({ id: a.id, name: a.name, why: s.why })
      return { ...a, pts: a.pts.map(stay) }
    }
    if (carried.has(a.id)) return a.rl === undefined || !up ? a : { ...a, rl: lift(a.rl) }
    return { ...a, pts: a.pts.map(stay) }
  })
  const land = landOf(plan)
  // A path from the house out to the street (or to the driveway) keeps its far end there, as the
  // driveway does: its points go with the house by how near its house end they are along it.
  const houseNow = houseOutlines(plan)
  const drives = plan.areas.filter(a => areaKind(a) === 'driveway' && a.pts.length >= 3).map(a => ({ pts: a.pts, closed: true }))
  const toStreet = (p: LandPiece): Vec2[] | null => {
    const h = p.pts.map(q => fromSite(q, from, [0, 0]))
    const r = 'width' in p ? p.width / 2 : 0
    const touches = (q: Vec2) => houseNow.some(ring => pointGap(q, ring) <= r + TOUCH_HOUSE)
    const [a, b] = [h[0], h[h.length - 1]]
    const houseEnd = touches(a) ? 0 : touches(b) ? 1 : null
    if (houseEnd === null) return null
    const far = houseEnd === 0 ? p.pts[p.pts.length - 1] : p.pts[0]
    const farLocal: Vec2 = [far[0] - o[0], far[1] - o[1]]
    const farHouse = houseEnd === 0 ? b : a
    const atStreet = site.boundary.length >= 2 && site.boundary.some((q, i) => closestOnSegment(farLocal, q, site.boundary[(i + 1) % site.boundary.length]).dist <= r + 1)
    const atDrive = drives.some(d => pointGap(farHouse, d.pts) <= r + TOUCH_THING)
    if (!atStreet && !atDrive) return null
    const runs = p.pts.slice(1).map((q, i) => Math.hypot(q[0] - p.pts[i][0], q[1] - p.pts[i][1]))
    const total = runs.reduce((t, l) => t + l, 0)
    if (total < 1e-6) return null
    let run = 0
    return p.pts.map((q, i) => {
      if (i) run += runs[i - 1]
      const t = houseEnd === 0 ? 1 - run / total : run / total
      const m = toSite(fromSite(q, from, [0, 0]), to, [0, 0])
      return [q[0] + (m[0] - q[0]) * t, q[1] + (m[1] - q[1]) * t] as Vec2
    })
  }
  const landscape = land.map(p => {
    if (!carried.has(p.id)) return p
    const pts = p.pts.map(q => toSite(fromSite(q, from, [0, 0]), to, [0, 0]))
    if (p.kind === 'steps') return { ...p, pts: pts as [Vec2, Vec2], ...(p.at && up ? { at: { ...(p.at.a !== undefined ? { a: lift(p.at.a) } : {}), ...(p.at.b !== undefined ? { b: lift(p.at.b) } : {}) } } : {}) }
    if (p.kind === 'path') return { ...p, pts: toStreet(p) ?? pts, ...(p.from !== undefined && up ? { from: lift(p.from) } : {}) }
    return { ...p, pts } as LandPiece
  })
  return {
    plan: { ...plan, placement: to, areas, ...(plan.landscape ? { landscape } : {}) },
    kept,
  }
}

/** What a move that left a driveway behind says, or null when every driveway followed. */
export function keptText(kept: HouseMove['kept']): string | null {
  if (!kept.length) return null
  const one = kept.length === 1
  const name = one ? kept[0].name.trim() || 'The driveway' : 'The driveways'
  const why = kept.every(k => k.why === 'house') ? `${one ? 'it' : 'they'} would run through the house` : kept.every(k => k.why === 'short') ? `${one ? 'it' : 'they'} would be too short` : 'they would be too short or run through the house'
  return `${name} stayed where ${one ? 'it was' : 'they were'}: ${why}. Redraw ${one ? 'it' : 'them'} to the garage, or Undo the move.`
}
