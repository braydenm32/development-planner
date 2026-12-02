// Swept path: does a car fit along the driveway and into the garage, the way AutoTURN shows it?
// A design car (the standard's B85 or B99) is driven along a path made from the drive (in from the
// street end, down the centreline and round its bends, square in through the garage door and
// parked), its body traced at every step, and each step measured to the walls, the boundary, the
// trees and the retaining walls. Backing out retraces the same ground (the bicycle model below runs the same way either
// way round). On a battle-axe lot it also searches for a way to turn and leave forwards (Housing
// Code cl 3.16(3)), forward and reverse arcs at full lock, as a driver shuffles round.
//
// The method is docs/research/compliance-and-swept-path-sources.md, "How to compute it": a
// kinematic bicycle model (heading turns at tan δ / L per metre), the rear axle chasing the path
// (pure pursuit), the body outline swept and obstacles grown by the clearance. The search is a
// small Hybrid A* (Dolgov, Thrun, Montemerlo and Diebel, IJRR 2010), from the same notes.
// The cars and their sources are in DESIGN_CARS. In the survey's local frame throughout.

import { driveWidth } from '../lib/drape'
import { pointInPolygon, type Vec2 } from '../lib/geom'
import { pathLength, pointAlong } from './drivePath'
import { driveEndPoints, houseRings, streetPastOf } from './driveway'
import { areaKind, floorRL, isRetaining, pointOnWall, toSite, wallLength, type Area, type Plan } from './model'
import { retainingNames } from './wallNames'
import { bearingName } from '../lib/terrain'
import { roomIsGarage } from './roomTypes'

// ---------------------------------------------------------------------------
// The design cars

export type CarId = 'B85' | 'B99'

/** A design car as a box on a bicycle: its size, overhangs and the turning circle its outer front tyre runs on. */
export interface DesignCar {
  id: CarId
  /** In plain words: "an ordinary car". */
  plain: string
  length: number
  width: number
  wheelbase: number
  /** Front and rear overhang past the axles (m). */
  front: number
  rear: number
  /** Kerb to kerb turning circle: the diameter the outer front tyre runs on at full lock (m). The body's front corner swings wider. */
  circle: number
}

/**
 * The AS/NZS 2890.1:2004 design cars. The standard is paid and not read; these are the commonly
 * quoted 2004 sizes (research doc, "Design vehicles", marked unverified): B85 4.91 × 1.87 m on a
 * 2.80 m wheelbase, B99 5.20 × 1.94 m on 3.05 m. The overhangs split what's left in the 2024
 * draft's B85 proportion (0.82 : 1.10, its Table 2.6). Turning circles: the B85's 11.5 m kerb to
 * kerb is the 2024 draft's A.3 (secondary); the B99's 12.5 m (about 6.25 m radius) is commonly
 * quoted, not read. These are the app's only B85 and B99: the crossing checks' car turning in and
 * their ground clearance template (src/checks/crossing.ts) are built from them.
 */
export const DESIGN_CARS: Record<CarId, DesignCar> = {
  B85: { id: 'B85', plain: 'an ordinary car', length: 4.91, width: 1.87, wheelbase: 2.8, front: 0.9, rear: 1.21, circle: 11.5 },
  B99: { id: 'B99', plain: 'a large car', length: 5.2, width: 1.94, wheelbase: 3.05, front: 0.92, rear: 1.23, circle: 12.5 },
}

/** Room to leave each side to anything over 150 mm high (the 2024 draft's swept path appendix, read). */
export const CLEARANCE = 0.3
/** At the garage door's sides, where the car creeps straight in: 150 mm, as the garage door check takes (a door at least the car's width plus 300 mm). */
export const DOOR_CLEARANCE = 0.15

/** How far in from the body's side each tyre runs (m). */
const TYRE_IN = 0.15

/**
 * The tightest the rear axle's middle can turn (m), from the turning circle. Kerb to kerb is the
 * outer front tyre's path, not the body's corner: the standard's B85 circle (11.5 m) is "based on
 * a maximum angle turned by the inner front wheel of 40 degrees" (the 2004 text's Appendix A, and
 * the 2024 draft's A.3), which only the tyre's path gives (about 39°; the corner would need 46°).
 * So (R + W/2 − 0.15)² + L² = (circle / 2)².
 */
export function minRadius(car: DesignCar): number {
  return Math.sqrt(Math.max((car.circle / 2) ** 2 - car.wheelbase ** 2, 0)) - (car.width / 2 - TYRE_IN)
}

// ---------------------------------------------------------------------------
// Poses and the car's outline

/** Where the car is: the middle of its rear axle, and the way it faces (radians). */
export interface Pose {
  p: Vec2
  h: number
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0]
const len = (a: Vec2) => Math.hypot(a[0], a[1])
const unit = (a: Vec2): Vec2 => {
  const l = len(a) || 1
  return [a[0] / l, a[1] / l]
}
/** An angle folded into −π..π. */
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** The body's four corners, grown by `grow` all round: rear left, front left, front right, rear right. */
export function corners(car: DesignCar, pose: Pose, grow = 0): Vec2[] {
  const c = Math.cos(pose.h)
  const s = Math.sin(pose.h)
  const x0 = -car.rear - grow
  const x1 = car.wheelbase + car.front + grow
  const y = car.width / 2 + grow
  const at = (x: number, yy: number): Vec2 => [pose.p[0] + x * c - yy * s, pose.p[1] + x * s + yy * c]
  return [at(x0, y), at(x1, y), at(x1, -y), at(x0, -y)]
}

/** Where the four tyres touch the ground. */
export function wheels(car: DesignCar, pose: Pose): Vec2[] {
  const c = Math.cos(pose.h)
  const s = Math.sin(pose.h)
  const y = car.width / 2 - TYRE_IN
  const at = (x: number, yy: number): Vec2 => [pose.p[0] + x * c - yy * s, pose.p[1] + x * s + yy * c]
  return [at(0, y), at(0, -y), at(car.wheelbase, y), at(car.wheelbase, -y)]
}

/** Move along an arc of curvature k (1/m, left positive) by s metres (negative backs up). */
export function move(pose: Pose, k: number, s: number): Pose {
  const { p, h } = pose
  if (Math.abs(k) < 1e-9) return { p: [p[0] + s * Math.cos(h), p[1] + s * Math.sin(h)], h }
  const h2 = h + k * s
  return { p: [p[0] + (Math.sin(h2) - Math.sin(h)) / k, p[1] + (Math.cos(h) - Math.cos(h2)) / k], h: h2 }
}

// ---------------------------------------------------------------------------
// Obstacles

export type ObstacleKind = 'wall' | 'boundary' | 'tree' | 'retaining'

/** Something the car mustn't touch: a line (a wall's face, a piece of boundary) or a circle (a trunk), with the room it wants. */
export interface Obstacle {
  kind: ObstacleKind
  /** In plain words, for the check's row: "the boundary", "the West yard wall", "the tree T3". */
  label: string
  /** The retaining wall it is, so Checks can pick it. */
  id?: string
  /** A wall the earthworks need that isn't drawn yet. */
  implied?: boolean
  a: Vec2
  b: Vec2
  /** Round it out by this (m): a trunk's radius; 0 for a line. */
  r: number
  clear: number
  box: [number, number, number, number]
}

export function obstacle(kind: ObstacleKind, label: string, a: Vec2, b: Vec2, r = 0, clear = CLEARANCE): Obstacle {
  return { kind, label, a, b, r, clear, box: [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r] }
}

/** Distance from a point to the box [x0, x1] × [−y, y]. */
function toBox(px: number, py: number, x0: number, x1: number, y: number): number {
  const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0
  const dy = py < -y ? -y - py : py > y ? py - y : 0
  return Math.sqrt(dx * dx + dy * dy)
}

/** Distance from a point to segment ab. */
function toSeg(px: number, py: number, ax: number, ay: number, dx: number, dy: number, l2: number): number {
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const ex = px - ax - t * dx
  const ey = py - ay - t * dy
  return Math.sqrt(ex * ex + ey * ey)
}

/** Distance from segment ab to the box [x0, x1] × [−y, y]; 0 when they touch. */
function segBoxDist(ax: number, ay: number, bx: number, by: number, x0: number, x1: number, y: number): number {
  // Liang–Barsky: does the segment cross the box?
  const dx = bx - ax
  const dy = by - ay
  let t0 = 0
  let t1 = 1
  let crosses = true
  const ps = [-dx, dx, -dy, dy]
  const qs = [ax - x0, x1 - ax, ay + y, y - ay]
  for (let i = 0; i < 4 && crosses; i++) {
    const pp = ps[i]
    const q = qs[i]
    if (Math.abs(pp) < 1e-12) {
      if (q < 0) crosses = false
      continue
    }
    const r = q / pp
    if (pp < 0) {
      if (r > t1) crosses = false
      else if (r > t0) t0 = r
    } else if (r < t0) crosses = false
    else if (r < t1) t1 = r
  }
  if (crosses && t0 <= t1) return 0
  const l2 = dx * dx + dy * dy
  return Math.min(
    toBox(ax, ay, x0, x1, y),
    toBox(bx, by, x0, x1, y),
    toSeg(x0, -y, ax, ay, dx, dy, l2),
    toSeg(x1, -y, ax, ay, dx, dy, l2),
    toSeg(x0, y, ax, ay, dx, dy, l2),
    toSeg(x1, y, ax, ay, dx, dy, l2),
  )
}

/** The gap from the car's bare body to an obstacle (m); negative inside it (only as deep as the trunk's radius tells). */
export function gapTo(car: DesignCar, pose: Pose, o: Obstacle): number {
  const c = Math.cos(pose.h)
  const s = Math.sin(pose.h)
  const ax = o.a[0] - pose.p[0]
  const ay = o.a[1] - pose.p[1]
  const bx = o.b[0] - pose.p[0]
  const by = o.b[1] - pose.p[1]
  const d = segBoxDist(ax * c + ay * s, -ax * s + ay * c, bx * c + by * s, -bx * s + by * c, -car.rear, car.wheelbase + car.front, car.width / 2)
  return d === 0 ? -Math.max(o.r, 0.01) : d - o.r
}

export interface PoseGap {
  gap: number
  /** Below the obstacle's clearance: tight; below 0: touches. Measured against the nearest such obstacle. */
  short: number
  ob: Obstacle | null
}

/** How the car sits at a pose: the obstacle it comes closest to, measured against each one's own clearance (one it touches first). */
export function poseGap(car: DesignCar, pose: Pose, obstacles: Obstacle[]): PoseGap {
  // The body's middle, and the circle round it: an obstacle further than that plus its clearance can't be the nearest that matters.
  const mid = (car.wheelbase + car.front - car.rear) / 2
  const cx = pose.p[0] + Math.cos(pose.h) * mid
  const cy = pose.p[1] + Math.sin(pose.h) * mid
  const half = Math.hypot((car.length) / 2, car.width / 2)
  let best: PoseGap = { gap: Infinity, short: Infinity, ob: null }
  for (const o of obstacles) {
    const reach = half + o.clear + 0.5
    if (cx + reach < o.box[0] || cx - reach > o.box[2] || cy + reach < o.box[1] || cy - reach > o.box[3]) continue
    const dx = o.b[0] - o.a[0]
    const dy = o.b[1] - o.a[1]
    if (toSeg(cx, cy, o.a[0], o.a[1], dx, dy, dx * dx + dy * dy) - o.r > reach) continue
    const g = gapTo(car, pose, o)
    const short = g - o.clear
    // Anything the body touches comes first, whatever room the rest want: a touch is a hit.
    if ((g < 0) !== (best.gap < 0) ? g < 0 : short < best.short) best = { gap: g, short, ob: o }
  }
  return best
}

// ---------------------------------------------------------------------------
// The site as the car sees it

export interface SweptDoor {
  /** The middle of the door, on its wall's centreline. */
  at: Vec2
  /** Square through the door, into the garage (unit). */
  n: Vec2
  width: number
  thickness: number
}

export interface SweptSite {
  id: string
  name: string
  poly: Vec2[]
  street: Vec2
  garage: Vec2
  /** Garage end to street end (unit); on a drive that bends, the way its last stretch runs out to the street. */
  u: Vec2
  /** Garage end to street end (m), along the centreline. */
  length: number
  /**
   * A drive that bends (down a battle-axe lot's access handle, say): its centreline from the
   * garage end to the street end (driveEndPoints' path), which the car follows. Missing for a
   * straight drive, which runs straight from `garage` to `street`.
   */
  path?: Vec2[]
  /** The drive's width at its street end (m). */
  width: number
  door: SweptDoor | null
  obstacles: Obstacle[]
  /** Where the wheels may run on the lot: the drives, slabs and paving, and the house (its garage floor). */
  paving: Vec2[][]
  /** Out past the street end, the drive's width: the crossing to the street, driven over but not turned round on. */
  mouth?: Vec2[]
  lot: Vec2[]
}

/** A tree as the swept path sees it: where the trunk is and how thick (m). */
export interface SweptTree {
  at: Vec2
  trunk: number
  label?: string
  remove?: boolean
}

/** Half a wall the earthworks need, as thick as a block wall (m). */
const IMPLIED_HALF = 0.1

/** A garage door (or a wide opening at floor level, as older plans drew them). */
const isCarDoor = (o: Plan['openings'][number]) => o.kind === 'garage' || (o.kind === 'opening' && o.width >= 2.1 && (o.sill ?? 0) <= 0.01)

/** A wall's floor this far (m) above the garage's is over the car's roof: an upper storey, not in the way. */
const OVERHEAD = 1.8

/**
 * The drive, its garage door, and what's in the way, in the survey's local frame. The boundary is
 * an obstacle everywhere except across the drive's mouth (where its centreline runs out past the
 * street end, as wide as the drive there), so the car can come in from the street.
 */
/** A wall the earthworks need but nobody has drawn, as the swept path sees it: its line (survey frame) and name. */
export interface SweptImplied {
  path: Vec2[]
  name?: string
}

/** What else the car is measured against: the retaining walls' names, and the walls the earthworks need that aren't drawn yet. */
export interface SweptExtras {
  names?: Map<string, string>
  implied?: SweptImplied[]
}

/** A house wall face or end, in words, by where it is from the middle of the house: "the house’s south wall". */
function houseWords(centre: Vec2 | null, at: Vec2, what: 'wall' | 'corner'): string {
  if (!centre || Math.hypot(at[0] - centre[0], at[1] - centre[1]) < 0.5) return what === 'wall' ? 'a wall of the house' : 'a corner of the house'
  return `the house’s ${bearingName(((Math.atan2(at[0] - centre[0], at[1] - centre[1]) * 180) / Math.PI + 360) % 360)} ${what}`
}

export function sweptSite(plan: Plan, area: Area, origin: Vec2, boundary: Vec2[], trees: SweptTree[] = [], extras: SweptExtras = {}): SweptSite | null {
  const ends = driveEndPoints(plan, area, origin, boundary)
  if (!ends) return null
  const run = sub(ends.street, ends.garage)
  if (len(run) < 0.5) return null
  const bent = ends.path && ends.path.length >= 2 ? streetEnd(ends.poly, ends.path, streetPastOf(area) > 0) : null
  const length = bent ? pathLength(ends.path!) : len(run)
  const u = bent ? bent.u : unit(run)
  const widths = bent ? null : driveWidth(ends.poly, ends.along)
  const width = bent ? bent.width : widths ? (ends.streetIsA ? widths.a : widths.b) : 3
  const site = (p: Vec2) => toSite(p, plan.placement, origin)

  // The garage door the drive leads to: the nearest one within 1.5 m of its outline, closest to its garage end.
  const centre: Vec2 = [ends.poly.reduce((t, p) => t + p[0], 0) / ends.poly.length, ends.poly.reduce((t, p) => t + p[1], 0) / ends.poly.length]
  let door: (SweptDoor & { d: number; wall: string }) | null = null
  for (const o of plan.openings) {
    if (!isCarDoor(o)) continue
    const w = plan.walls.find(x => x.id === o.wall)
    if (!w) continue
    const at = site(pointOnWall(w, o.offset))
    const near = distToPoly(at, ends.poly)
    if (near > 1.5) continue
    const d = near + len(sub(at, ends.garage)) * 0.1
    if (door && door.d <= d) continue
    const dir = unit(sub(site(w.b), site(w.a)))
    let n: Vec2 = [-dir[1], dir[0]]
    // Into the garage: away from the drive.
    if (dot(n, sub(centre, at)) > 0) n = [-n[0], -n[1]]
    door = { at, n, width: o.width, thickness: w.thickness, d, wall: w.id }
  }

  // The walls on the ground near the car: the garage's level and any level not over its roof, the
  // garage door (and other car-wide openings) left open, and every retaining wall.
  const garageRoom = plan.rooms.find(roomIsGarage)
  const doorWall = door ? plan.walls.find(w => w.id === door!.wall) : undefined
  const garageLevel = doorWall?.level ?? garageRoom?.level ?? area.level
  const floor = floorRL(plan, garageLevel)
  const obstacles: Obstacle[] = []
  // The middle of the house on the garage's level, to say which wall or corner is in the way.
  const rings = houseRings({ ...plan, levels: plan.levels.filter(l => l.id === garageLevel) }, origin)
  const ringPts = rings.flat()
  const houseMid: Vec2 | null = ringPts.length
    ? [(Math.min(...ringPts.map(p => p[0])) + Math.max(...ringPts.map(p => p[0]))) / 2, (Math.min(...ringPts.map(p => p[1])) + Math.max(...ringPts.map(p => p[1]))) / 2]
    : null
  for (const w of plan.walls) {
    const retaining = isRetaining(w)
    if (!retaining && floorRL(plan, w.level) > floor + OVERHEAD) continue
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
    if (L < 1e-6) continue
    const gaps = plan.openings
      .filter(o => o.wall === w.id && isCarDoor(o))
      .map(o => [Math.max(0, o.offset - o.width / 2), Math.min(L, o.offset + o.width / 2)] as [number, number])
      .sort((p, q) => p[0] - q[0])
    const pieces: [number, number][] = []
    let t = 0
    for (const [g0, g1] of gaps) {
      if (g0 > t + 1e-6) pieces.push([t, g0])
      t = Math.max(t, g1)
    }
    if (L > t + 1e-6) pieces.push([t, L])
    const kind: ObstacleKind = retaining ? 'retaining' : 'wall'
    const name = retaining ? extras.names?.get(w.id) : undefined
    const label = retaining ? (name ? `the ${name}` : 'a retaining wall') : gaps.length ? 'the side of the garage door' : houseWords(houseMid, site(pointOnWall(w, wallLength(w) / 2)), 'wall')
    const id = retaining ? { id: w.id } : {}
    // At the garage door the car creeps straight in: the door's own clearance there.
    const clear = gaps.length && !retaining ? DOOR_CLEARANCE : CLEARANCE
    const a = site(w.a)
    const dir = unit(sub(site(w.b), a))
    const nrm: Vec2 = [-dir[1] * (w.thickness / 2), dir[0] * (w.thickness / 2)]
    for (const [p0, p1] of pieces) {
      const s0: Vec2 = [a[0] + dir[0] * p0, a[1] + dir[1] * p0]
      const s1: Vec2 = [a[0] + dir[0] * p1, a[1] + dir[1] * p1]
      // The wall as its two faces and its two ends.
      const l0: Vec2 = [s0[0] + nrm[0], s0[1] + nrm[1]]
      const r0: Vec2 = [s0[0] - nrm[0], s0[1] - nrm[1]]
      const l1: Vec2 = [s1[0] + nrm[0], s1[1] + nrm[1]]
      const r1: Vec2 = [s1[0] - nrm[0], s1[1] - nrm[1]]
      // A house wall's ends are its corners: said as the corner, so a driver knows which to round.
      const endLabel = (p: Vec2) => (retaining || gaps.length ? label : houseWords(houseMid, p, 'corner'))
      obstacles.push(
        { ...obstacle(kind, label, l0, l1, 0, clear), ...id },
        { ...obstacle(kind, label, r0, r1, 0, clear), ...id },
        { ...obstacle(kind, endLabel(s0), l0, r0, 0, clear), ...id },
        { ...obstacle(kind, endLabel(s1), l1, r1, 0, clear), ...id },
      )
    }
  }

  // The walls the earthworks need that aren't drawn: in the way just as a drawn one would be.
  for (const im of extras.implied ?? []) {
    const label = im.name ? `the ${im.name} the earthworks need (not drawn yet)` : 'a retaining wall the earthworks need (not drawn yet)'
    for (let i = 0; i + 1 < im.path.length; i++) {
      const a = im.path[i]
      const b = im.path[i + 1]
      const d = unit(sub(b, a))
      const half = IMPLIED_HALF
      const n: Vec2 = [-d[1] * half, d[0] * half]
      obstacles.push(
        { ...obstacle('retaining', label, [a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]]), implied: true },
        { ...obstacle('retaining', label, [a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]]), implied: true },
      )
    }
  }

  // The boundary, open across the drive's mouth: where its centreline runs out to the street (on
  // a drive that bends, its last stretch, from where it leaves the lot).
  const base = bent ? bent.at : ends.garage
  const reach = bent ? 0 : length
  const open = (m: Vec2, across: boolean) => {
    const q = sub(m, base)
    if (Math.abs(cross(u, q)) >= width / 2 + 0.05) return false
    const along = dot(u, q)
    // A side of the block that crosses the drive at a slant: open where it runs through the drive's own outline.
    return along >= reach - 0.75 || (across && along >= reach - width && distToPoly(m, ends.poly) < 0.05)
  }
  for (let i = 0; i < boundary.length && boundary.length >= 3; i++) {
    const a = boundary[i]
    const b = boundary[(i + 1) % boundary.length]
    const L = len(sub(b, a))
    const n = Math.max(1, Math.ceil(L / 0.25))
    let from: number | null = null
    const at = (k: number): Vec2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]
    const across = L > 1e-9 && Math.abs(dot(sub(b, a), u)) / L < Math.cos(Math.PI / 6)
    for (let k = 0; k <= n; k++) {
      const shut = k < n && !open(at(k + 0.5), across)
      if (shut && from === null) from = k
      if (!shut && from !== null) {
        obstacles.push(obstacle('boundary', 'the boundary', at(from), at(k)))
        from = null
      }
    }
  }

  for (const t of trees) {
    if (t.remove || !(t.trunk > 0)) continue
    // "the tree T3"; a label that already says it's a tree ("Planted tree") reads "the planted tree".
    const label = !t.label ? 'a tree' : /\btree\b/i.test(t.label) ? `the ${t.label[0].toLowerCase()}${t.label.slice(1)}` : `the tree ${t.label}`
    obstacles.push(obstacle('tree', label, t.at, t.at, t.trunk / 2))
  }

  // Past the street end, out to the street: the crossing, which the drive runs on to wherever it stops short of the boundary.
  const from = bent ? bent.at : ends.street
  const side: Vec2 = [-u[1] * (width / 2), u[0] * (width / 2)]
  const far: Vec2 = [from[0] + u[0] * 10, from[1] + u[1] * 10]
  const mouth: Vec2[] = [
    [from[0] + side[0], from[1] + side[1]],
    [far[0] + side[0], far[1] + side[1]],
    [far[0] - side[0], far[1] - side[1]],
    [from[0] - side[0], from[1] - side[1]],
  ]
  const paving = [...plan.areas.filter(a => areaKind(a) === 'driveway' || areaKind(a) === 'slab').map(a => a.pts.map(site)), ...rings]
  return { id: area.id, name: area.name, poly: ends.poly, street: ends.street, garage: ends.garage, u, length, ...(bent ? { path: ends.path } : {}), width, mouth, door: door && { at: door.at, n: door.n, width: door.width, thickness: door.thickness }, obstacles, paving, lot: boundary }
}

/**
 * Where a drive that bends leaves the lot, as the car comes in: the way its last stretch runs out
 * to the street, from the drawn drive's street end (where a drive the survey stops short of the
 * street runs on past the boundary, its drawn end there), and the drive's width across it there.
 */
function streetEnd(poly: Vec2[], path: Vec2[], runsOn: boolean): { at: Vec2; u: Vec2; width: number } {
  const n = path.length
  const u = unit(sub(path[n - 1], path[n - 2]))
  const drawn = runsOn && n > 2 ? path.slice(0, n - 1) : path
  const total = pathLength(drawn)
  // Across the drawn drive over its last 3 m, in from its end: the middle reading.
  const ws: number[] = []
  for (let s = 0.5; s <= Math.min(3, total - 0.25) + 1e-9; s += 0.25) {
    const { at, dir } = pointAlong(drawn, total - s)
    const w = widthAcross(poly, at, dir)
    if (w !== null) ws.push(w)
  }
  ws.sort((a, b) => a - b)
  return { at: drawn[drawn.length - 1], u, width: ws.length ? ws[Math.floor(ws.length / 2)] : 3 }
}

/** How wide an outline is square across `dir` through `p` (m), or null when `p` isn't in it. */
function widthAcross(poly: Vec2[], p: Vec2, dir: Vec2): number | null {
  if (!pointInPolygon(p[0], p[1], poly)) return null
  const hit = (w: Vec2) => {
    let best: number | null = null
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]
      const e = sub(poly[(i + 1) % poly.length], a)
      const d = cross(w, e)
      if (Math.abs(d) < 1e-12) continue
      const ap = sub(a, p)
      const t = cross(ap, e) / d
      const q = cross(ap, w) / d
      if (q >= -1e-9 && q <= 1 + 1e-9 && t >= 0 && (best === null || t < best)) best = t
    }
    return best
  }
  const l = hit([-dir[1], dir[0]])
  const r = hit([dir[1], -dir[0]])
  return l === null || r === null ? null : l + r
}

/** The nearest point on a line to `p`: how far along it (m), how far off it, and the way it runs there. With `runOn`, its first and last stretches run on past its ends. */
function nearestOnLine(line: Vec2[], p: Vec2, runOn = false): { at: Vec2; s: number; off: number; dir: Vec2 } {
  let best = { at: line[0], s: 0, off: Infinity, dir: unit(sub(line[1], line[0])) }
  let run = 0
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]
    const d = sub(line[i + 1], a)
    const l = len(d)
    if (l < 1e-9) continue
    let t = dot(sub(p, a), d) / (l * l)
    t = Math.min(runOn && i + 2 === line.length ? Infinity : 1, Math.max(runOn && i === 0 ? -Infinity : 0, t))
    const at: Vec2 = [a[0] + d[0] * t, a[1] + d[1] * t]
    const off = len(sub(p, at))
    if (off < best.off - 1e-9) best = { at, s: run + t * l, off, dir: [d[0] / l, d[1] / l] }
    run += l
  }
  return best
}

function distToPoly(p: Vec2, poly: Vec2[]): number {
  if (poly.length >= 3 && pointInPolygon(p[0], p[1], poly)) return 0
  return toOutline(p, poly)
}

/** How far a point is from an outline's edges (m), inside it or out. */
function toOutline(p: Vec2, poly: Vec2[]): number {
  let best = Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const d = sub(poly[(i + 1) % poly.length], a)
    const l2 = dot(d, d)
    const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l2)) : 0
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]))
  }
  return best
}

/**
 * Whether a tyre is somewhere it may run: on paving, on the crossing out to the street, or off the
 * lot (the footpath and the road aren't ours to judge). Turning round, only the paving on the lot counts.
 */
function onPaving(site: Pick<SweptSite, 'paving' | 'lot' | 'mouth'>, q: Vec2, turning = false): boolean {
  const off = site.lot.length >= 3 && !pointInPolygon(q[0], q[1], site.lot)
  if (off) return !turning
  if (!turning && site.mouth && distToPoly(q, site.mouth) < 0.05) return true
  return site.paving.some(r => r.length >= 3 && (pointInPolygon(q[0], q[1], r) || distToPoly(q, r) < 0.05))
}

// ---------------------------------------------------------------------------
// The path in, and driving it

/** How far out past the drive's street end the car starts (m): its own length and a little. */
const LEAD = 1
/** On a drive that bends, how far out from the garage door the car would rather be square to it (m): straight before its nose reaches the door. */
const LEAD_IN = 5

/**
 * The path the rear axle's middle follows, street to garage: from a car length out past the street
 * end, down the drive's centreline (round its bends), then square in through the garage door and
 * parked with its back bumper clear of the door. With no garage door, it parks on the drive, its
 * front just short of the garage end. And the pose it should end in.
 */
export function drivePath(car: DesignCar, site: Pick<SweptSite, 'street' | 'garage' | 'u' | 'length' | 'door' | 'path' | 'poly'>): { path: Vec2[]; park: Pose } {
  const { u, street, garage, door } = site
  const reach = car.wheelbase + car.front
  const start: Vec2 = [street[0] + u[0] * (reach + LEAD), street[1] + u[1] * (reach + LEAD)]
  if (site.path) return bentPath(car, site.path, site.poly, start, door)
  if (!door) {
    const back = reach + CLEARANCE
    const end: Vec2 = [garage[0] + u[0] * back, garage[1] + u[1] * back]
    // A drive shorter than the car: it parks as far in as it goes.
    const path = dot(sub(end, street), u) < -0.01 ? [start, street, end] : [start, end]
    return { path, park: { p: end, h: Math.atan2(-u[1], -u[0]) } }
  }
  const inside = car.rear + CLEARANCE + door.thickness / 2
  const park: Vec2 = [door.at[0] + door.n[0] * inside, door.at[1] + door.n[1] * inside]
  // Lined up square to the door a wheelbase out, so the car comes in straight.
  const lead = car.wheelbase
  const lineUp: Vec2 = [door.at[0] - door.n[0] * lead, door.at[1] - door.n[1] * lead]
  const path: Vec2[] = [start]
  // Down the centreline as far as the lined up point is along it.
  const upTo = dot(sub(lineUp, garage), u)
  if (upTo < site.length - 0.3) path.push(street)
  const onLine: Vec2 = [garage[0] + u[0] * Math.max(upTo, 0), garage[1] + u[1] * Math.max(upTo, 0)]
  if (len(sub(onLine, lineUp)) > 0.05 && upTo < site.length - 0.3 && upTo > 0.3) path.push(onLine)
  path.push(lineUp, door.at, park)
  // Drop points closer than 5 cm together.
  const clean = path.filter((p, i) => i === 0 || len(sub(p, path[i - 1])) > 0.05)
  return { path: clean, park: { p: park, h: Math.atan2(door.n[1], door.n[0]) } }
}

/** drivePath for a drive that bends: in along its centreline (`way`, garage end to street end) from `start`. */
function bentPath(car: DesignCar, way: Vec2[], poly: Vec2[], start: Vec2, door: SweptDoor | null): { path: Vec2[]; park: Pose } {
  const into = way.slice().reverse()
  const cum = [0]
  for (let i = 1; i < into.length; i++) cum.push(cum[i - 1] + len(sub(into[i], into[i - 1])))
  const total = cum[cum.length - 1]
  // Down the centreline as far as `s` along it from the street end, then on to `to`.
  const upTo = (s: number, to: Vec2[]) => {
    const path: Vec2[] = [start, ...into.filter((_, i) => cum[i] < s - 0.3)]
    const on = pointAlong(into, s).at
    if (len(sub(on, to[0])) > 0.05 && s > 0.3 && s < total - 0.3) path.push(on)
    path.push(...to)
    return path.filter((p, i) => i === 0 || len(sub(p, path[i - 1])) > 0.05)
  }
  if (!door) {
    // Parked on the drive, its front just short of the garage end, facing it.
    const back = car.wheelbase + car.front + CLEARANCE
    const s = total - back
    if (s < 0) {
      // A drive shorter than the car: it parks as far in as it goes.
      const d = unit(sub(into[0], into[1]))
      const end: Vec2 = [into[0][0] - d[0] * s, into[0][1] - d[1] * s]
      return { path: [start, end], park: { p: end, h: Math.atan2(-d[1], -d[0]) } }
    }
    const { at, dir } = pointAlong(into, s)
    return { path: upTo(s, [at]), park: { p: at, h: Math.atan2(dir[1], dir[0]) } }
  }
  const inside = car.rear + CLEARANCE + door.thickness / 2
  const park: Vec2 = [door.at[0] + door.n[0] * inside, door.at[1] + door.n[1] * inside]
  // Lined up square to the door a wheelbase out, so the car comes in straight.
  const out = (d: number): Vec2 => [door.at[0] - door.n[0] * d, door.at[1] - door.n[1] * d]
  const lineUp = out(car.wheelbase)
  const h = Math.atan2(door.n[1], door.n[0])
  // Along the centreline until the driver can head straight for a point square out from the door
  // with the car over the drive (the centreline wanders over a wide apron): far enough out to be
  // straight before its nose reaches the door where the drive has room, else a wheelbase out.
  // Failing both, as far as the point on the centreline nearest the wheelbase.
  const over = (q: Vec2) => pointInPolygon(q[0], q[1], poly) && toOutline(q, poly) >= car.width / 2
  const sees = (p: Vec2, to: Vec2) => {
    const n = Math.max(1, Math.ceil(len(sub(to, p)) / 0.25))
    for (let k = 0; k <= n; k++) if (!over([p[0] + ((to[0] - p[0]) * k) / n, p[1] + ((to[1] - p[1]) * k) / n])) return false
    return true
  }
  for (const to of [out(LEAD_IN), lineUp]) {
    const k = into.findIndex((p, i) => i < into.length - 1 && sees(p, to))
    if (k >= 0) {
      const path = [start, ...into.slice(0, k + 1), to, lineUp, door.at, park]
      return { path: path.filter((p, i) => i === 0 || len(sub(p, path[i - 1])) > 0.05), park: { p: park, h } }
    }
  }
  return { path: upTo(nearestOnLine(into, lineUp).s, [lineUp, door.at, park]), park: { p: park, h } }
}

/**
 * A path with its corners rounded to arcs the car can turn (the rear axle at `radius`), as a driver
 * steers round a bend rather than at its point. Where the straights either side are too short for
 * the arc, it is as big as fits: tighter than the car turns, so the car strays off it and its
 * swept path shows where. Arcs drawn as short chords.
 */
export function roundCorners(path: Vec2[], radius: number): Vec2[] {
  if (path.length < 3) return path
  const out: Vec2[] = [path[0]]
  // How much of each straight each end's arc has used.
  const used = path.map(() => 0)
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1]
    const b = path[i]
    const c = path[i + 1]
    const d0 = unit(sub(b, a))
    const d1 = unit(sub(c, b))
    const turn = Math.atan2(cross(d0, d1), dot(d0, d1))
    if (Math.abs(turn) < 1e-3) {
      out.push(b)
      continue
    }
    // Each straight lends at most half of itself (all of it at the path's own ends).
    const room0 = len(sub(b, a)) * (i === 1 ? 1 : 0.5) - used[i - 1]
    const room1 = len(sub(c, b)) * (i + 1 === path.length - 1 ? 1 : 0.5)
    const want = radius * Math.tan(Math.abs(turn) / 2)
    const t = Math.max(0, Math.min(want, room0, room1))
    used[i] = t
    const r = t / Math.tan(Math.abs(turn) / 2)
    const p0: Vec2 = [b[0] - d0[0] * t, b[1] - d0[1] * t]
    const n = Math.max(2, Math.ceil((Math.abs(turn) * r) / 0.2))
    const side = Math.sign(turn)
    const centre: Vec2 = [p0[0] - d0[1] * r * side, p0[1] + d0[0] * r * side]
    const a0 = Math.atan2(p0[1] - centre[1], p0[0] - centre[0])
    for (let k = 0; k <= n; k++) {
      const ang = a0 + (turn * k) / n
      out.push([centre[0] + Math.cos(ang) * r, centre[1] + Math.sin(ang) * r])
    }
  }
  out.push(path[path.length - 1])
  return out.filter((p, i) => i === 0 || len(sub(p, out[i - 1])) > 1e-4)
}

/** A point `s` metres along a polyline, run on past its end. */
function along(path: Vec2[], cum: number[], s: number): Vec2 {
  const last = path.length - 1
  if (s >= cum[last]) {
    const d = unit(sub(path[last], path[last - 1]))
    const over = s - cum[last]
    return [path[last][0] + d[0] * over, path[last][1] + d[1] * over]
  }
  let i = 0
  while (i < last - 1 && cum[i + 1] < s) i++
  const t = (s - cum[i]) / (cum[i + 1] - cum[i] || 1)
  return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t]
}

export interface Drive {
  poses: Pose[]
  /** Whether it got to the end of the path lined up: within 150 mm and 5° of where it should park. */
  reached: boolean
  /** How far off the path the rear axle strayed at worst (m): where it couldn't turn tightly enough. */
  strayed: number
}

/**
 * Drive the car along a path, its rear axle chasing a point a little ahead (pure pursuit), never
 * turning tighter than full lock. Poses every `step` metres. It starts on the path, facing along
 * it, or at `from`.
 */
export function followPath(car: DesignCar, path: Vec2[], park?: Pose, step = 0.1, from?: Pose): Drive {
  if (path.length < 2) return { poses: [], reached: false, strayed: 0 }
  const cum = [0]
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + len(sub(path[i], path[i - 1])))
  const total = cum[cum.length - 1]
  const kMax = 1 / minRadius(car)
  const look = Math.max(1.2, car.wheelbase * 0.6)
  let pose: Pose = from ?? { p: path[0], h: Math.atan2(path[1][1] - path[0][1], path[1][0] - path[0][0]) }
  const poses: Pose[] = [pose]
  let s = 0
  let seg = 0
  let strayed = 0
  const end = path[path.length - 1]
  const endDir = unit(sub(end, path[path.length - 2]))
  const ds = 0.02
  let since = 0
  for (let n = 0; n < (total * 3 + 10) / ds; n++) {
    // Where the rear axle is along the path: the nearest point, from the segment it's on forward.
    let best = Infinity
    for (let i = seg; i < Math.min(path.length - 1, seg + 3); i++) {
      const a = path[i]
      const d = sub(path[i + 1], a)
      const l2 = dot(d, d)
      const t = l2 ? Math.max(0, Math.min(1, dot(sub(pose.p, a), d) / l2)) : 0
      const off = Math.hypot(pose.p[0] - a[0] - t * d[0], pose.p[1] - a[1] - t * d[1])
      if (off < best - 1e-9) {
        best = off
        seg = i
        s = cum[i] + t * Math.sqrt(l2)
      }
    }
    strayed = Math.max(strayed, best)
    if (dot(sub(pose.p, end), endDir) >= 0) break
    const target = along(path, cum, s + look)
    const to = sub(target, pose.p)
    const a = wrap(Math.atan2(to[1], to[0]) - pose.h)
    const k = Math.max(-kMax, Math.min(kMax, (2 * Math.sin(a)) / Math.max(len(to), 1e-6)))
    pose = move(pose, k, ds)
    since += ds
    if (since >= step - 1e-9) {
      poses.push(pose)
      since = 0
    }
  }
  if (poses[poses.length - 1] !== pose) poses.push(pose)
  const goal = park ?? { p: end, h: Math.atan2(endDir[1], endDir[0]) }
  const last = poses[poses.length - 1]
  const reached = len(sub(last.p, goal.p)) <= 0.15 && Math.abs(wrap(last.h - goal.h)) <= (5 * Math.PI) / 180
  return { poses, reached, strayed }
}

// ---------------------------------------------------------------------------
// Measuring a drive against the site

export type PoseState = 'clear' | 'tight' | 'hit'

export interface SweptHit {
  kind: ObstacleKind
  label: string
  /** The retaining wall it is, when it's a drawn one. */
  id?: string
  /** A wall the earthworks need that isn't drawn yet. */
  implied?: boolean
  /** The closest the bare body came (m); negative where it runs into it. */
  gap: number
  /** The clearance it wants (m). */
  clear: number
  /** Where on the obstacle, nearest the car. */
  at: Vec2
}

export interface SweptRun {
  poses: Pose[]
  /** Each pose: clear, inside an obstacle's clearance, or touching it. */
  states: PoseState[]
  /** The worst pass by each thing in the way, worst first. */
  hits: SweptHit[]
  /** A tyre leaves the paving on the lot (over a garden or lawn): the first place it does. */
  offPaving: Vec2 | null
  worst: PoseState
  /** The nearest it comes to anything (bare body), and what. */
  closest: { gap: number; label: string } | null
}

/** The point on an obstacle nearest a point. */
function nearestOn(o: Obstacle, p: Vec2): Vec2 {
  const d = sub(o.b, o.a)
  const l2 = dot(d, d)
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, o.a), d) / l2)) : 0
  return [o.a[0] + t * d[0], o.a[1] + t * d[1]]
}

/** Every pose measured to what's in the way, and where the tyres run. */
export function measureRun(car: DesignCar, poses: Pose[], site: Pick<SweptSite, 'obstacles' | 'paving' | 'lot' | 'mouth'>): SweptRun {
  const states: PoseState[] = []
  const worstBy = new Map<string, SweptHit & { short: number }>()
  let offPaving: Vec2 | null = null
  let closest: SweptRun['closest'] = null
  for (const pose of poses) {
    const g = poseGap(car, pose, site.obstacles)
    if (g.ob && (!closest || g.gap < closest.gap)) closest = { gap: g.gap, label: g.ob.label }
    const state: PoseState = g.ob && g.gap < 0 ? 'hit' : g.ob && g.short < 0 ? 'tight' : 'clear'
    states.push(state)
    if (g.ob && state !== 'clear') {
      const key = `${g.ob.kind}:${g.ob.label}`
      const was = worstBy.get(key)
      if (!was || g.short < was.short) {
        const mid = corners(car, pose).reduce<Vec2>((t, c) => [t[0] + c[0] / 4, t[1] + c[1] / 4], [0, 0])
        worstBy.set(key, { kind: g.ob.kind, label: g.ob.label, ...(g.ob.id ? { id: g.ob.id } : {}), ...(g.ob.implied ? { implied: true } : {}), gap: g.gap, clear: g.ob.clear, at: nearestOn(g.ob, mid), short: g.short })
      }
    }
    if (!offPaving) {
      const off = wheels(car, pose).find(q => !onPaving(site, q))
      if (off) offPaving = off
    }
  }
  const hits = [...worstBy.values()].sort((a, b) => a.short - b.short).map(({ short: _s, ...h }) => h)
  const worst: PoseState = states.includes('hit') ? 'hit' : states.includes('tight') ? 'tight' : 'clear'
  return { poses, states, hits, offPaving, worst, closest }
}

// ---------------------------------------------------------------------------
// Turning round to leave forwards: a small Hybrid A*

export interface TurnRound {
  /** The poses from parked to lined up on the drive facing the street, then out to the street end. */
  poses: Pose[]
  /** Moves forward or back, counted as a driver counts the points of a turn (out of the garage and away is 2). */
  moves: number
  /** Found keeping each obstacle's full clearance, or only by going closer. */
  tight: boolean
}

/** At most this many moves. The 2024 draft caps manoeuvres into an enclosed space at 3 (B85) and 5 (B99). */
export const MAX_MOVES = 6
const CELL = 0.3
const TURN_BIN = (7.5 * Math.PI) / 180
const ARC = 0.6
const EXPANSIONS = 20000

interface Node {
  pose: Pose
  g: number
  f: number
  dir: 0 | 1 | -1
  moves: number
  k: number
  parent: Node | null
}

/** A binary heap on f. */
class Heap {
  private a: Node[] = []
  get size() {
    return this.a.length
  }
  push(n: Node) {
    const a = this.a
    a.push(n)
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p].f <= a[i].f) break
      ;[a[p], a[i]] = [a[i], a[p]]
      i = p
    }
  }
  pop(): Node {
    const a = this.a
    const top = a[0]
    const last = a.pop()!
    if (a.length) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < a.length && a[l].f < a[m].f) m = l
        if (r < a.length && a[r].f < a[m].f) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }
}

/**
 * Whether the car can get from parked to facing the street on the drive, forwards and backwards at
 * up to full lock, then drive out forwards (on a drive that bends, along its centreline). Null
 * when no way is found within MAX_MOVES moves. `strict` keeps every obstacle's clearance;
 * otherwise only the body has to clear.
 */
export function turnRound(car: DesignCar, site: SweptSite, start: Pose, strict = true): TurnRound | null {
  const kMax = 1 / minRadius(car)
  const curves = [-kMax, -kMax / 2, 0, kMax / 2, kMax]
  const { u, garage, length } = site
  const out = Math.atan2(u[1], u[0])
  // Only what's near the paving can be in the way: the car's tyres stay on it.
  const box = site.paving.flat().reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity])
  const pad = car.length + 1
  const near = site.obstacles.filter(o => o.box[2] >= box[0] - pad && o.box[0] <= box[2] + pad && o.box[3] >= box[1] - pad && o.box[1] <= box[3] + pad)
  const fits = (pose: Pose, out = false) => {
    const g = poseGap(car, pose, out ? site.obstacles : near)
    if (g.ob && (strict ? g.short < 0 : g.gap < 0)) return false
    return wheels(car, pose).every(q => onPaving(site, q, !out))
  }
  const way = site.path
  // Facing the street, near the centreline, on the drive: from there it drives straight out (on a
  // drive that bends, out along its centreline).
  const lined = (pose: Pose) => {
    if (way) {
      // On a drive that bends: lined up on its centreline, facing the way it runs to the street there.
      const n = nearestOnLine(way, pose.p, true)
      return Math.abs(wrap(pose.h - Math.atan2(n.dir[1], n.dir[0]))) <= (8 * Math.PI) / 180 && n.off <= 0.35 && n.s >= -0.5 && n.s <= length
    }
    const q = sub(pose.p, garage)
    return Math.abs(wrap(pose.h - out)) <= (8 * Math.PI) / 180 && Math.abs(cross(u, q)) <= 0.35 && dot(u, q) >= -0.5 && dot(u, q) <= length
  }
  // Out along a drive that bends, as the car drives in: on along its centreline to past the street end.
  const followOut = (pose: Pose, way: Vec2[]): Pose[] | null => {
    const n = nearestOnLine(way, pose.p, true)
    const street = way[way.length - 1]
    const past: Vec2 = [street[0] + u[0] * (car.rear + 0.5), street[1] + u[1] * (car.rear + 0.5)]
    const ahead: Vec2[] = [pose.p]
    let run = 0
    for (let i = 1; i < way.length; i++) {
      run += len(sub(way[i], way[i - 1]))
      if (run > n.s + 0.3) ahead.push(way[i])
    }
    ahead.push(past)
    const pts = ahead.filter((p, i) => i === 0 || len(sub(p, ahead[i - 1])) > 0.05)
    if (pts.length < 2) return null
    const d = followPath(car, pts, undefined, 0.25, pose)
    // It got out past the street end, clear all the way.
    if (dot(sub(d.poses[d.poses.length - 1].p, past), unit(sub(past, pts[pts.length - 2]))) < 0) return null
    const rest = d.poses.slice(1)
    return rest.every(p => fits(p, true)) ? rest : null
  }
  const straightOut = (pose: Pose): Pose[] | null => {
    if (way) return followOut(pose, way)
    const poses: Pose[] = []
    let p = pose
    const until = length + car.rear + 0.5
    for (let n = 0; n < 400; n++) {
      if (dot(u, sub(p.p, garage)) >= until) return poses
      p = move(p, 0, 0.25)
      if (!fits(p, true)) return null
      poses.push(p)
    }
    return poses
  }
  const h = (pose: Pose) => {
    if (way) {
      const n = nearestOnLine(way, pose.p)
      return n.off + Math.abs(wrap(pose.h - Math.atan2(n.dir[1], n.dir[0]))) * 2
    }
    const q = sub(pose.p, garage)
    const t = Math.max(0, Math.min(length, dot(u, q)))
    const off = Math.hypot(q[0] - u[0] * t, q[1] - u[1] * t)
    return off + Math.abs(wrap(pose.h - out)) * 2
  }
  const key = (p: Pose, dir: number) => `${Math.round(p.p[0] / CELL)},${Math.round(p.p[1] / CELL)},${Math.round(wrap(p.h) / TURN_BIN)},${dir}`
  const seen = new Map<string, number>()
  const open = new Heap()
  open.push({ pose: start, g: 0, f: h(start), dir: 0, moves: 0, k: 0, parent: null })
  let n = 0
  while (open.size && n++ < EXPANSIONS) {
    const node = open.pop()
    if (node.dir !== 0 && lined(node.pose)) {
      const rest = straightOut(node.pose)
      if (rest) {
        const moves = node.moves + (node.dir === 1 ? 0 : 1)
        if (moves <= MAX_MOVES) return { poses: [...trace(node), ...rest], moves, tight: !strict }
      }
    }
    for (const dir of [1, -1] as const) {
      const moves = node.moves + (dir === node.dir ? 0 : 1)
      if (moves > MAX_MOVES) continue
      for (const k of curves) {
        const p = move(node.pose, k, dir * ARC)
        const g = node.g + ARC * (dir < 0 ? 1.3 : 1) + (dir !== node.dir && node.dir !== 0 ? 3 : 0) + (Math.abs(k) / kMax) * 0.1
        const id = key(p, dir)
        const was = seen.get(id)
        // Somewhere already reached as cheaply: no need to check it fits again.
        if (was !== undefined && was <= g) continue
        if (!fits(move(node.pose, k, (dir * ARC) / 3)) || !fits(move(node.pose, k, (dir * ARC * 2) / 3)) || !fits(p)) continue
        seen.set(id, g)
        open.push({ pose: p, g, f: g + h(p) * 2, dir, moves, k, parent: node })
      }
    }
  }
  return null
}

/** The poses from the start to a node, every 0.2 m. */
function trace(node: Node): Pose[] {
  const chain: Node[] = []
  for (let n: Node | null = node; n; n = n.parent) chain.unshift(n)
  const out: Pose[] = [chain[0].pose]
  for (let i = 1; i < chain.length; i++) {
    const from = chain[i - 1].pose
    for (let s = 1; s <= 3; s++) out.push(move(from, chain[i].k, (chain[i].dir * ARC * s) / 3))
  }
  return out
}

// ---------------------------------------------------------------------------
// The whole of it, for one drive

export interface SweptPath {
  site: SweptSite
  car: DesignCar
  path: Vec2[]
  park: Pose
  /** Forward in, street to garage. Backing out retraces it. */
  drive: Drive
  run: SweptRun
  /** On a battle-axe lot: turning round to leave forwards (null when no way was found). Undefined elsewhere. */
  turn?: (TurnRound & { run: SweptRun }) | null
}

/** Drive a car in along the drive, and on a battle-axe lot, look for a way to turn and leave forwards. */
export function sweptPath(site: SweptSite, car: DesignCar, opts: { battleAxe?: boolean } = {}): SweptPath {
  const { path: corners, park } = drivePath(car, site)
  const path = roundCorners(corners, minRadius(car) * 1.05)
  const drive = followPath(car, path, park)
  const run = measureRun(car, drive.poses, site)
  const out: SweptPath = { site, car, path, park, drive, run }
  if (opts.battleAxe) out.turn = turnCached(car, site, park)
  return out
}

/** The search takes a second or so where there's no way round, so the last few answers are kept: a change elsewhere in the plan doesn't search again. */
const turns = new Map<string, (TurnRound & { run: SweptRun }) | null>()

function turnCached(car: DesignCar, site: SweptSite, park: Pose): (TurnRound & { run: SweptRun }) | null {
  const key = JSON.stringify([car, park, site.u, site.garage, site.length, site.path, site.obstacles, site.paving, site.lot, site.mouth])
  const had = turns.get(key)
  if (had !== undefined) return had
  const t = turnRound(car, site, park, true) ?? turnRound(car, site, park, false)
  const got = t ? { ...t, run: measureRun(car, t.poses, site) } : null
  if (turns.size >= 8) turns.delete(turns.keys().next().value!)
  turns.set(key, got)
  return got
}

/** Each driveway's swept path, for a car (each drive's own pick, else B85). */
export function sweptPaths(plan: Plan, origin: Vec2, boundary: Vec2[], trees: SweptTree[], opts: { battleAxe?: boolean; implied?: SweptImplied[] } = {}): SweptPath[] {
  if (!plan.areas.some(a => areaKind(a) === 'driveway')) return []
  // The retaining walls by the names Design › Ground › Retaining walls gives them.
  const names = plan.walls.some(isRetaining) ? retainingNames(plan, { origin, boundary }) : undefined
  return plan.areas.flatMap(a => {
    if (areaKind(a) !== 'driveway') return []
    const site = sweptSite(plan, a, origin, boundary, trees, { names, implied: opts.implied })
    return site ? [sweptPath(site, DESIGN_CARS[a.crossing?.car ?? 'B85'], opts)] : []
  })
}

