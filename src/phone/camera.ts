// The 3D view's camera presets as plain maths: Street view (at eye height), From above (north
// up), Rear, the opening view framed on the house, and turning north up, plus the smooth move between them and remembering the camera for
// each project. Scene units are metres: x = east, y = up, z = south (as SiteView draws).

import { ease } from './gestures'

export type Vec3 = [number, number, number]
type Vec2 = [number, number]

/**
 * `house` is where the 3D view opens: framed on the house, not the block. It has no button.
 * `front` and `aerial` are Present's own spots (src/present): square on from the street a little
 * above eye height, and high over a front corner.
 */
export type Preset = 'street' | 'above' | 'rear' | 'house' | 'front' | 'aerial'
export type CameraCommand = Preset | 'north'

export interface Pose {
  position: Vec3
  target: Vec3
}

export interface Frame {
  /** What the camera looks at: the middle of the house, or of the block before there is a house. */
  target: Vec3
  /** The radius of the house (or the block) to keep in view, in metres. */
  radius: number
  /** The radius of the whole block, in metres. */
  blockRadius: number
  /** Compass bearing (degrees) from the house towards the street. */
  street: number
  /** The ground's height at a point, in the view's units (stretched like the terrain); null off the survey. */
  ground?: (x: number, z: number) => number | null
  /** How much the view stretches heights, so eye height is stretched the same. */
  exaggeration?: number
  /** How far the block's boundary is from the target towards the street, in metres: Street view stands just inside it. */
  streetEdge?: number
  /** How far the house's front is from the target towards the street, in metres: Street view never stands inside it. */
  houseEdge?: number
  /** How wide the house is as seen from the street, in metres: Street view stands back until it fits. */
  width?: number
  /** The top of the house (roof or walls), in the view's units like the target: Street view stands back until it shows. */
  top?: number
}

export const PRESETS: { id: Exclude<Preset, 'house'>; label: string; long: string }[] = [
  { id: 'street', label: 'Street view', long: 'Street view' },
  { id: 'above', label: 'From above', long: 'From above, north up' },
  { id: 'rear', label: 'Rear', long: 'From the rear' },
]

/** The rear is most often the high side, so it looks down from higher, over the bank. */
export const REAR_ELEVATION = 34
/** Street view stands a person on the ground (C18): eyes this many metres above it. */
export const EYE_HEIGHT = 1.6
/** Street view stands this far inside the block's street boundary (m): on the footpath side of the front fence. */
export const STREET_INSET = 1.2
/** Street view never stands closer to the front of the house than this (m), so there's a house to see, not a wall: a house nearer the boundary is seen from out on the footpath. */
export const STREET_ROOM = 6
/** Street view leaves this much room round the house's front: 1.15 is the house and 15% more. */
export const STREET_MARGIN = 1.15
/** The furthest Street view steps out past the block's boundary to fit the house in (m): about across the road, where the footpath's ground still reads. */
export const STREET_REACH = 15
/** An upright phone is so narrow that across the road still shows half a house: there it may step out this far (m). */
export const STREET_REACH_UPRIGHT = 30
/** The opening view: a little higher than Street view, turned off square so two sides of the house show. */
export const HOUSE_ELEVATION = 28
export const HOUSE_TURN = 35
/** Present's Front: square on to the street side, a little above eye height. */
export const FRONT_ELEVATION = 14
/** Present's Aerial: high over a front corner, the house and the block round it. */
export const AERIAL_ELEVATION = 52
export const AERIAL_TURN = -45

const RAD = Math.PI / 180

/** A unit step along the ground towards a compass bearing. */
export function towards(bearing: number): Vec3 {
  return [Math.sin(bearing * RAD), 0, -Math.cos(bearing * RAD)]
}

/** The camera distance that fits a sphere of `r` into the view, whichever way the screen is turned. */
export function fitDistance(r: number, fovDeg: number, aspect: number): number {
  const v = (fovDeg / 2) * RAD
  const h = Math.atan(Math.tan(v) * Math.max(aspect, 0.1))
  return r / Math.sin(Math.min(v, h))
}

/** The camera `d` from `t`, towards a compass bearing and this many degrees up, looking at it. */
function orbitPose(t: Vec3, bearing: number, elevation: number, d: number): Pose {
  const dir = towards(bearing)
  const e = elevation * RAD
  return { position: [t[0] + dir[0] * d * Math.cos(e), t[1] + d * Math.sin(e), t[2] + dir[2] * d * Math.cos(e)], target: [...t] }
}

/**
 * Where a preset puts the camera. `fovDeg` and `aspect` are the open part of the view's (what no
 * panel covers); `freeHeight` is how much of the view's height that part is, which Street view
 * needs to know how much its wider, level lens shows there.
 */
export function presetPose(preset: Preset, f: Frame, fovDeg: number, aspect: number, freeHeight = 1): Pose {
  const t = f.target
  if (preset === 'above') {
    // Straight down, a hair south of the target, so north is at the top of the screen.
    const d = fitDistance(f.blockRadius * 1.02, fovDeg, aspect)
    return { position: [t[0], t[1] + d, t[2] + d * 1e-3], target: [...t] }
  }
  if (preset === 'street') return streetPose(f, fovDeg, aspect, freeHeight)
  if (preset === 'front' || preset === 'aerial') {
    const front = preset === 'front'
    const d = fitDistance(front ? f.radius * 1.2 : Math.max(f.radius * 1.6, f.blockRadius * 0.6), fovDeg, aspect)
    return orbitPose(t, f.street + (front ? 0 : AERIAL_TURN), front ? FRONT_ELEVATION : AERIAL_ELEVATION, d)
  }
  if (preset === 'house') {
    // The house filling the view, with a little of the ground round it: the block is a tap away (From above).
    const d = fitDistance(f.radius * 1.25, fovDeg, aspect)
    const dir = towards(f.street + HOUSE_TURN)
    const e = HOUSE_ELEVATION * RAD
    return { position: [t[0] + dir[0] * d * Math.cos(e), t[1] + d * Math.sin(e), t[2] + dir[2] * d * Math.cos(e)], target: [...t] }
  }
  const bearing = f.street + 180
  // The house, with enough of the block around it to read the slope.
  const r = Math.max(f.radius * 1.4, f.blockRadius * 0.45)
  const d = fitDistance(r, fovDeg, aspect)
  const dir = towards(bearing)
  const e = REAR_ELEVATION * RAD
  return {
    position: [t[0] + dir[0] * d * Math.cos(e), t[1] + d * Math.sin(e), t[2] + dir[2] * d * Math.cos(e)],
    target: [...t],
  }
}

/**
 * Street view: standing on the ground on the street side, just inside the block's boundary, eyes
 * at EYE_HEIGHT, looking at the house as someone on the footpath would. It used to stand back far
 * enough to take the whole house in, which was often out past the block, where the survey's ground
 * stops and the view looked at the block's cut side. It steps back from there only as far as it
 * takes to fit the whole front of the house in the view (HO-19, PH-22). Without the boundary (no house to stand in
 * front of yet), it stands back to take it all in. Without the ground (no survey under it), it
 * stands at the floor's level. It never looks up past level: the 3D view can't orbit below its target.
 */
function streetPose(f: Frame, fovDeg: number, aspect: number, freeHeight: number): Pose {
  const t = f.target
  const exag = f.exaggeration ?? 1
  const dir = towards(f.street)
  const groundAt = (d: number) => {
    const g = f.ground?.(t[0] + dir[0] * d, t[2] + dir[2] * d)
    // The frame's target is at eye height on the ground floor (siteFrame), 1.5 m over the floor.
    return g !== null && g !== undefined && Number.isFinite(g) ? g : t[1] - 1.5 * exag
  }
  // Where the house comes closer to the boundary than that leaves room for (or over it), it stands
  // far enough in front of the house to see it, on the footpath.
  const front = f.houseEdge ?? 0
  const inside = f.streetEdge !== undefined ? Math.max(f.streetEdge - STREET_INSET, front + STREET_ROOM) : fitDistance(f.radius * 1.2, fovDeg, aspect)
  let d = inside
  let eye: number | null = null
  if (f.streetEdge !== undefined) {
    // Then back until the whole front fits the view, sides, top and foot, with a margin: a
    // two-storey house 9 m behind its boundary was one blank wall, and a door and a strip of wall
    // on a phone held upright. Where the street is above the house, it looks down at it with the
    // view's own lens, not the wide one it has looking level (levelLens), and it was measured as
    // if it had that: it stood a few metres from the garage door. So each place is tried with
    // the lens it will have there. No further than across the road: past that the survey's
    // ground is long gone.
    const reach = Math.max(inside, f.streetEdge + (aspect < 1 ? STREET_REACH_UPRIGHT : STREET_REACH))
    d = reach
    for (let at = inside; at < reach; at += 0.25) {
      const there = groundAt(at) + EYE_HEIGHT * exag
      if (frontFits(f, at, there, fovDeg, aspect, freeHeight)) {
        d = at
        eye = there
        break
      }
    }
  }
  const x = t[0] + dir[0] * d
  const z = t[2] + dir[2] * d
  eye ??= groundAt(d) + EYE_HEIGHT * exag
  return { position: [x, eye, z], target: [t[0], Math.min(t[1], eye - d * 0.02), t[2]] }
}

/**
 * Does the front of the house fit Street view's picture from `d` out, eyes at `eye`: its sides,
 * its top and its foot (the ground floor), each inside the open part of the view with STREET_MARGIN
 * to spare, seen through the lens the 3D view has there (levelLens) and with its picture risen.
 */
function frontFits(f: Frame, d: number, eye: number, fovDeg: number, aspect: number, freeHeight: number): boolean {
  const t = f.target
  const exag = f.exaggeration ?? 1
  const front = f.houseEdge ?? 0
  // Nothing known of the house's size (no walls yet): nothing to fit.
  if (f.width === undefined && f.top === undefined) return true
  const D = d - front
  if (D <= 0) return false
  // Where it looks (streetPose) and how far down that is.
  const look = Math.min(t[1], eye - d * 0.02)
  const down = Math.atan2(eye - look, d)
  // The lens there: the view's own (`fovDeg` is the open part's), widening as the view comes level.
  const k = Math.min(Math.max((LENS_FROM * RAD - down) / (LENS_FROM * RAD), 0), 1)
  const e = k * k
  const own = 2 * Math.atan(Math.tan((fovDeg / 2) * RAD) / Math.max(freeHeight, 0.05))
  const lens = own + (Math.max(own, LEVEL_FOV * RAD) - own) * e
  const v = Math.tan(lens / 2) * freeHeight
  const h = v * Math.max(aspect, 0.1)
  // The picture rises by this much (in the same measure as v) as the view comes level.
  const rise = 2 * v * RISE_SHARE * e
  const cos = Math.cos(down)
  const sin = Math.sin(down)
  // A point on the house's front, `z` high (view units), as the camera sees it: across and up, over ahead.
  const seen = (z: number) => {
    const dz = z - eye
    const ahead = D * cos - dz * sin
    return { up: (D * sin + dz * cos) / ahead, across: f.width !== undefined ? f.width / 2 / ahead : 0, ahead }
  }
  const foot = seen(t[1] - 1.5 * exag)
  const top = seen(f.top ?? t[1])
  if (foot.ahead <= 0 || top.ahead <= 0) return false
  const sides = Math.max(foot.across, top.across) * STREET_MARGIN <= h
  return f.top === undefined ? sides : sides && top.up <= rise + v / STREET_MARGIN && foot.up >= rise - v / STREET_MARGIN
}

/** Looking level, the picture rises by this share of the view's height (see levelLens). */
export const RISE_SHARE = 0.3
/** Looking level, the lens widens to this field of view (degrees, top to bottom). */
export const LEVEL_FOV = 60
/** Looking down more than this (degrees below level), the lens is the view's own. */
const LENS_FROM = 15

/**
 * The lens for a camera looking level from near the ground (Street view), standing on the footpath
 * close to the house: wider, and with the picture moved down (px) so the eye line sits low in it, as
 * an architect's shift lens does, so the house above the eye line shows where the 3D view can't look
 * up. Looking down more than LENS_FROM degrees (From above, Rear, the opening view) it's the view's
 * own lens, and it changes smoothly as the view comes level, so orbiting never jumps. `phi` is the
 * camera's angle from straight up over its target.
 */
export function levelLens(phi: number, fov: number, height: number): { fov: number; rise: number } {
  const t = Math.min(Math.max((phi - (90 - LENS_FROM) * RAD) / (LENS_FROM * RAD), 0), 1)
  const e = t * t
  return { fov: fov + (Math.max(fov, LEVEL_FOV) - fov) * e, rise: e * height * RISE_SHARE }
}

/** Spherical parts of an offset from the target: distance, angle from straight up, and azimuth (0 = looking north). */
export function toSpherical(o: Vec3): { r: number; phi: number; theta: number } {
  const r = Math.hypot(o[0], o[1], o[2])
  if (r === 0) return { r: 0, phi: 0, theta: 0 }
  return { r, phi: Math.acos(Math.min(Math.max(o[1] / r, -1), 1)), theta: Math.atan2(o[0], o[2]) }
}

export function fromSpherical(r: number, phi: number, theta: number): Vec3 {
  return [r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.cos(theta)]
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

/** Turn the camera about its target so it looks north, keeping its height and distance. */
export function northUp(p: Pose): Pose {
  const s = toSpherical(sub(p.position, p.target))
  return { position: add(p.target, fromSpherical(s.r, s.phi, 0)), target: [...p.target] }
}

/** A step of the camera from a key or a button: a turn about the house, a tilt, a zoom. */
export interface CameraStep {
  /** Steps to the right about the target (negative: left), each TURN_STEP. */
  turn?: number
  /** Steps up, towards looking straight down (negative: lower), each TILT_STEP. */
  tilt?: number
  /** Steps in (negative: out), each ZOOM_STEP_3D closer. */
  zoom?: number
}

/** One press turns the view 15°, tilts it 10°, or moves a fifth closer. */
export const TURN_STEP = Math.PI / 12
export const TILT_STEP = Math.PI / 18
export const ZOOM_STEP_3D = 1.25

/**
 * The camera one step on, about the same target, kept within what dragging allows: no closer or
 * further than `min` and `max`, never under the ground (`maxPolar`), never quite straight down.
 */
export function steppedPose(p: Pose, by: CameraStep, limits: { min: number; max: number; maxPolar: number }): Pose {
  const s = toSpherical(sub(p.position, p.target))
  const r = Math.min(Math.max(s.r / ZOOM_STEP_3D ** (by.zoom ?? 0), limits.min), limits.max)
  const phi = Math.min(Math.max(s.phi - (by.tilt ?? 0) * TILT_STEP, 0.02), limits.maxPolar)
  // Turning right walks the camera to its right round the house, as dragging left does.
  const theta = s.theta + (by.turn ?? 0) * TURN_STEP
  return { position: add(p.target, fromSpherical(r, phi, theta)), target: [...p.target] }
}

/** The shortest turn from angle a to angle b, in radians. */
export function shortestTurn(a: number, b: number): number {
  let d = (b - a) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d < -Math.PI) d += 2 * Math.PI
  return d
}

/**
 * Part of the way from one pose to another (t from 0 to 1, eased): the camera swings
 * around the target the short way and closes the distance in equal ratios, so it arcs
 * over the block instead of cutting through it.
 */
export function between(a: Pose, b: Pose, t: number): Pose {
  const e = ease(t)
  const target: Vec3 = [a.target[0] + (b.target[0] - a.target[0]) * e, a.target[1] + (b.target[1] - a.target[1]) * e, a.target[2] + (b.target[2] - a.target[2]) * e]
  const sa = toSpherical(sub(a.position, a.target))
  const sb = toSpherical(sub(b.position, b.target))
  const r = sa.r > 0 && sb.r > 0 ? sa.r * (sb.r / sa.r) ** e : sa.r + (sb.r - sa.r) * e
  const phi = sa.phi + (sb.phi - sa.phi) * e
  // Looking straight down, the azimuth only says which way is up: turn it the short way too.
  const theta = sa.theta + shortestTurn(sa.theta, sb.theta) * e
  return { position: add(target, fromSpherical(r, phi, theta)), target }
}

/** Whether the person has asked their system for less motion: the view then cuts to a preset instead of swinging round. */
export function lessMotion(match: ((q: string) => { matches: boolean }) | undefined = globalThis.matchMedia?.bind(globalThis)): boolean {
  return !!match && match('(prefers-reduced-motion: reduce)').matches
}

/** How long the move between two poses takes, in ms: longer for bigger turns, never sluggish. */
export function moveDuration(a: Pose, b: Pose): number {
  const sa = toSpherical(sub(a.position, a.target))
  const sb = toSpherical(sub(b.position, b.target))
  const turn = Math.abs(shortestTurn(sa.theta, sb.theta)) + Math.abs(sb.phi - sa.phi)
  return Math.round(Math.min(900, 450 + turn * 160))
}

// ---------------------------------------------------------------------------
// Which way the street is

export type StreetSide = 'auto' | 'N' | 'E' | 'S' | 'W'
export const STREET_SIDES: StreetSide[] = ['auto', 'N', 'E', 'S', 'W']
const SIDE_BEARING = { N: 0, E: 90, S: 180, W: 270 }

/** The bearing straight out of each side of the block, with the side's length. */
export function edgeNormals(boundary: Vec2[]): { bearing: number; length: number }[] {
  const n = boundary.length
  let area = 0
  for (let i = 0; i < n; i++) {
    const [x1, y1] = boundary[i]
    const [x2, y2] = boundary[(i + 1) % n]
    area += x1 * y2 - x2 * y1
  }
  const ccw = area > 0
  const out: { bearing: number; length: number }[] = []
  for (let i = 0; i < n; i++) {
    const [x1, y1] = boundary[i]
    const [x2, y2] = boundary[(i + 1) % n]
    const dx = x2 - x1
    const dy = y2 - y1
    const length = Math.hypot(dx, dy)
    if (length < 1e-6) continue
    // Outward: to the right of the way round for an anticlockwise boundary, to the left otherwise.
    const nx = ccw ? dy : -dy
    const ny = ccw ? -dx : dx
    out.push({ bearing: ((Math.atan2(nx, ny) / RAD) % 360 + 360) % 360, length })
  }
  return out
}

/**
 * The side of the block the street is on, as the bearing straight out of that side. Until
 * the street is marked, it is taken to be the low side (where the block falls to, as most
 * blocks drain to the street), or the side picked by hand; either way it snaps to the
 * longest side that faces that way, so the view looks square across the block.
 */
export function streetBearing(boundary: Vec2[], fallBearing: number, side: StreetSide = 'auto'): number {
  const want = side === 'auto' ? fallBearing : SIDE_BEARING[side]
  let best: number | null = null
  let score = 0
  for (const e of edgeNormals(boundary)) {
    const c = Math.cos(shortestTurn(want * RAD, e.bearing * RAD))
    if (c <= 0.5) continue
    const s = e.length * c * c
    if (s > score) {
      score = s
      best = e.bearing
    }
  }
  return best ?? ((want % 360) + 360) % 360
}

/** A compass bearing in words: north, north-east, and so on. */
export function bearingWord(b: number): string {
  const names = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
  return names[Math.round((((b % 360) + 360) % 360) / 45) % 8]
}

// ---------------------------------------------------------------------------
// Remembering the camera, for each project

interface Store {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
  removeItem(k: string): void
}

const store = (): Store | null => {
  try {
    return localStorage
  } catch {
    return null
  }
}

/** A key for the project: its survey file, which a project keeps for life. */
export function projectKey(p: { fileName: string; dxfText: string }): string {
  let h = 0
  for (let i = 0; i < p.dxfText.length; i += 97) h = (h * 31 + p.dxfText.charCodeAt(i)) | 0
  return `${p.fileName}#${p.dxfText.length}:${(h >>> 0).toString(36)}`
}

const finite3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n))
const round = (v: Vec3): Vec3 => v.map(n => Math.round(n * 1000) / 1000) as Vec3

/** A remembered camera, with the Top of view bearing it was left under. */
export interface SavedPose extends Pose {
  up?: number
}

export function loadPose(key: string, s: Store | null = store()): SavedPose | null {
  try {
    const raw = s?.getItem(`camera-v1:${key}`)
    if (!raw) return null
    const p = JSON.parse(raw) as Partial<SavedPose>
    if (!finite3(p.position) || !finite3(p.target)) return null
    return typeof p.up === 'number' && Number.isFinite(p.up) ? { position: p.position, target: p.target, up: p.up } : { position: p.position, target: p.target }
  } catch {
    return null
  }
}

export function savePose(key: string, p: Pose, up?: number, s: Store | null = store()): void {
  try {
    s?.setItem(`camera-v1:${key}`, JSON.stringify({ position: round(p.position), target: round(p.target), up }))
  } catch {
    // Storage can be full or blocked; the camera then starts at Street view next time.
  }
}

/** Forget the camera, so the project's 3D view opens at Street view again. */
export function forgetPose(key: string, s: Store | null = store()): void {
  try {
    s?.removeItem(`camera-v1:${key}`)
  } catch {
    // as above
  }
}

export function loadStreetSide(key: string, s: Store | null = store()): StreetSide {
  try {
    const v = s?.getItem(`street-side-v1:${key}`) as StreetSide | null
    return v && STREET_SIDES.includes(v) ? v : 'auto'
  } catch {
    return 'auto'
  }
}

export function saveStreetSide(key: string, side: StreetSide, s: Store | null = store()): void {
  try {
    s?.setItem(`street-side-v1:${key}`, side)
  } catch {
    // as above
  }
}
