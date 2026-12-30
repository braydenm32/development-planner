// Where a piece goes when it is put in a room from Design › Interior (no click on the plan): the
// room that suits it, and a spot in that room. A piece that stands against a wall (a bed's head, a
// wardrobe, a TV unit) goes flush to the longest wall it fits along, clear of doors; anything else
// goes in the middle of the room. Neither lands on furniture already there, or in a doorway.

import { pointInPolygon, type Vec2 } from '../lib/geom'
import { catalogItem, facingAway, furnitureCorners, newFurniture, type FurnitureGroup } from './furniture'
import { planarFaces, roomShape } from './geometry'
import { pointOnWall, sortedLevels, wallDir, type Furniture, type Plan, type Room } from './model'
import { roomTypeInfo } from './roomTypes'

type Poly = Vec2[]

/** Do two convex outlines overlap by more than a hair (touching doesn't count)? */
function overlaps(a: Poly, b: Poly): boolean {
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]
      const q = poly[(i + 1) % poly.length]
      const n: Vec2 = [q[1] - p[1], p[0] - q[0]]
      const len = Math.hypot(n[0], n[1])
      if (len < 1e-9) continue
      const proj = (pts: Poly) => pts.map(x => (x[0] * n[0] + x[1] * n[1]) / len)
      const pa = proj(a)
      const pb = proj(b)
      if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) < 0.005) return false
    }
  return true
}

/** Is the footprint wholly inside the room's inner outline (no corner of the room poking into it)? */
function insideRoom(foot: Poly, inner: Poly): boolean {
  // Measured a few millimetres in, so a piece flush to a wall counts as inside.
  const c: Vec2 = [foot.reduce((t, p) => t + p[0], 0) / foot.length, foot.reduce((t, p) => t + p[1], 0) / foot.length]
  const shrunk = foot.map((p): Vec2 => {
    const d = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1
    return [p[0] + ((c[0] - p[0]) / d) * 0.005, p[1] + ((c[1] - p[1]) / d) * 0.005]
  })
  if (!shrunk.every(p => pointInPolygon(p[0], p[1], inner))) return false
  return !inner.some(p => pointInPolygon(p[0], p[1], shrunk))
}

/** The floor kept clear in front of and behind each door, gap and garage door on the level: a square the door's width deep. A car stands behind its garage door. */
function doorways(plan: Plan, level: string, kind: string): Poly[] {
  const out: Poly[] = []
  for (const o of plan.openings) {
    if (o.kind === 'window' || (o.kind === 'garage' && kind === 'car')) continue
    const w = plan.walls.find(x => x.id === o.wall && x.level === level)
    if (!w) continue
    const c = pointOnWall(w, o.offset)
    const d = wallDir(w)
    const n: Vec2 = [-d[1], d[0]]
    const half = o.width / 2
    const deep = Math.max(o.width, 0.8)
    const at = (u: number, v: number): Vec2 => [c[0] + d[0] * u + n[0] * v, c[1] + d[1] * u + n[1] * v]
    out.push([at(-half, -deep), at(half, -deep), at(half, deep), at(-half, deep)])
  }
  return out
}

/** Furniture-to-room words: which room types (and, untyped, which names) suit each catalogue group. */
const SUITS: Partial<Record<FurnitureGroup, { types: string[]; name: RegExp }>> = {
  bedroom: { types: ['bedroom'], name: /\bbed|guest|master|nursery/i },
  living: { types: ['living', 'open'], name: /living|lounge|family|rumpus|media|theatre/i },
  dining: { types: ['dining', 'open', 'kitchen'], name: /dining|meals|kitchen/i },
  kitchen: { types: ['kitchen', 'open'], name: /kitchen/i },
  laundry: { types: ['laundry'], name: /laundry/i },
  bathroom: { types: ['bathroom', 'ensuite', 'toilet'], name: /bath|ensuite|en-suite|shower|toilet|wc|powder/i },
  study: { types: ['study'], name: /study|office/i },
  outdoor: { types: ['garage'], name: /garage|carport/i },
}

/** Does this room suit pieces of this group? */
export function roomSuits(room: Pick<Room, 'name' | 'type'>, group: FurnitureGroup | undefined): boolean {
  const s = group && SUITS[group]
  if (!s) return false
  const t = roomTypeInfo(room)
  return t ? s.types.includes(t.id) : s.name.test(room.name)
}

/**
 * The room a piece of this kind goes into unless the person picked one: one that suits it and has
 * nothing of its group yet (a bed goes to a bedroom with no bed), then one that suits it, then the
 * first room on the level being drawn on. Rooms on the level being drawn on come first.
 */
export function roomFor(plan: Plan, kind: string, level: string): Room | null {
  const group = catalogItem(kind)?.group
  const order = sortedLevels(plan).map(l => l.id)
  const rooms = [...plan.rooms].sort((a, b) => (a.level === level ? 0 : 1) - (b.level === level ? 0 : 1) || order.indexOf(a.level) - order.indexOf(b.level))
  const faces = new Map<string, ReturnType<typeof planarFaces>>()
  const has = (r: Room) => {
    if (!faces.has(r.level)) faces.set(r.level, planarFaces(plan.walls.filter(w => w.level === r.level)))
    const shape = roomShape(r, faces.get(r.level)!)
    return !!shape && plan.furniture.some(f => f.level === r.level && catalogItem(f.kind)?.group === group && pointInPolygon(f.at[0], f.at[1], shape.inner))
  }
  const suits = rooms.filter(r => roomSuits(r, group))
  return suits.find(r => !has(r)) ?? suits[0] ?? rooms.find(r => r.level === level) ?? rooms[0] ?? null
}

/** Spots from the middle out, along a run of `len` for something `w` long: the middle, then either side in 100 mm steps. */
function alongFromMiddle(len: number, w: number): number[] {
  const lo = w / 2
  const hi = len - w / 2
  if (hi < lo - 1e-9) return []
  const mid = (lo + hi) / 2
  const out = [mid]
  for (let k = 1; mid - k * 0.1 >= lo - 1e-9 || mid + k * 0.1 <= hi + 1e-9; k++) {
    if (mid - k * 0.1 >= lo - 1e-9) out.push(mid - k * 0.1)
    if (mid + k * 0.1 <= hi + 1e-9) out.push(mid + k * 0.1)
  }
  return out
}

/**
 * Where piece `f` (its kind, size and turn) goes in the room: its centre and turn. Null when the
 * room isn't closed in by walls, or nothing clear is found: the caller then puts it at the room's
 * middle as before.
 */
export function spotInRoom(plan: Plan, room: Room, f: Furniture): { at: Vec2; rotation: number } | null {
  const shape = roomShape(room, planarFaces(plan.walls.filter(w => w.level === room.level)))
  if (!shape) return null
  const inner = shape.inner
  const others = plan.furniture.filter(x => x.level === room.level && x.id !== f.id).map(furnitureCorners)
  const doors = doorways(plan, room.level, f.kind)
  const clear = (at: Vec2, rotation: number) => {
    const foot = furnitureCorners({ ...f, at, rotation })
    return insideRoom(foot, inner) && !others.some(o => overlaps(foot, o)) && !doors.some(d => overlaps(foot, d))
  }
  const round = (p: Vec2): Vec2 => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]

  if (catalogItem(f.kind)?.wall) {
    // Its back to a wall: the longest walls first, from each one's middle out.
    const edges = inner
      .map((p, i) => {
        const q = inner[(i + 1) % inner.length]
        const len = Math.hypot(q[0] - p[0], q[1] - p[1])
        return { p, d: [(q[0] - p[0]) / len, (q[1] - p[1]) / len] as Vec2, len }
      })
      .filter(e => e.len >= f.width)
      .sort((a, b) => b.len - a.len)
    for (const e of edges) {
      // The room's outline runs anticlockwise: into the room is to the left of each wall.
      const n: Vec2 = [-e.d[1], e.d[0]]
      const rotation = facingAway(n)
      for (const t of alongFromMiddle(e.len, f.width)) {
        const at = round([e.p[0] + e.d[0] * t + (n[0] * f.depth) / 2, e.p[1] + e.d[1] * t + (n[1] * f.depth) / 2])
        if (clear(at, rotation)) return { at, rotation }
      }
    }
  }

  // Anywhere else: the room's middle, else the nearest clear spot to it on a 100 mm grid.
  const xs = inner.map(p => p[0])
  const ys = inner.map(p => p[1])
  const mid: Vec2 = [inner.reduce((t, p) => t + p[0], 0) / inner.length, inner.reduce((t, p) => t + p[1], 0) / inner.length]
  const spots: Vec2[] = []
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.1) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.1) spots.push([x, y])
  spots.sort((a, b) => Math.hypot(a[0] - mid[0], a[1] - mid[1]) - Math.hypot(b[0] - mid[0], b[1] - mid[1]))
  for (const s of [mid, ...spots]) {
    const at = round(s)
    if (clear(at, f.rotation)) return { at, rotation: f.rotation }
  }
  return null
}

/** A new piece of this kind in the room, placed as spotInRoom finds, and whether it found one (else it's at `fallback`); null for an unknown kind. */
export function pieceInRoom(plan: Plan, room: Room, kind: string, rotation: number, fallback: Vec2): { piece: Furniture; fits: boolean } | null {
  const f = newFurniture(kind, room.level, fallback, rotation)
  if (!f) return null
  const spot = spotInRoom(plan, room, f)
  return { piece: spot ? { ...f, ...spot } : f, fits: !!spot }
}
