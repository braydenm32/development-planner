// House walls built on retaining walls: one wall that holds back the ground below the floor and is
// the house's wall above it (or, where the floor is below the retaining wall's top, the house's own
// lower wall cut into the slope). There's no link to keep: a house wall whose line runs along a
// retaining wall's, on the level the retaining wall is beside, stands on it, however it got there
// (ticked "House wall on top" in the retaining wall's panel, drawn along it and snapped on, or an
// older plan drawn that way by hand).
//
// Where a house wall stands on a retaining wall:
//  - the house's levelled ground stops at the wall: no margin, batter or fill past it
//    (./platforms.ts, and the pads trimmed at retaining walls in ../lib/earthworks.ts);
//  - the wall needs no strip footing of its own: the retaining wall is its footing;
//  - Costs count the two as one blockwork wall (../costs).

import type { Vec2 } from '../lib/geom'
import { isRetaining, newId, padLevelOf, type Plan, type Wall } from './model'

/** Walls this far off parallel (degrees) or less run along each other. */
const ALONG_DEG = 3
/** Stretches shorter than this (m) don't count: walls that only cross or touch at a corner. */
const MIN_SEAT = 0.3

/** A stretch of a house wall that stands on a retaining wall, measured along the house wall from its start (m). */
export interface Seat {
  wall: string
  retaining: string
  t0: number
  t1: number
}

type Line = Pick<Wall, 'a' | 'b' | 'thickness'>

const lengthOf = (w: Pick<Wall, 'a' | 'b'>) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])

/**
 * The stretch of `w` that stands on `r` (along `w` from its start, m), or null. They run the same way
 * and the thinner one's centreline is inside the thicker one's footprint, so the two are one wall in
 * plan; walls side by side with a gap or only touching faces don't count.
 */
export function seatAlong(w: Line, r: Line): [number, number] | null {
  const L = lengthOf(w)
  const M = lengthOf(r)
  if (L < 1e-6 || M < 1e-6) return null
  const u: Vec2 = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L]
  const v: Vec2 = [(r.b[0] - r.a[0]) / M, (r.b[1] - r.a[1]) / M]
  const cos = Math.abs(u[0] * v[0] + u[1] * v[1])
  if (cos < Math.cos((ALONG_DEG * Math.PI) / 180)) return null
  // How far off w's line each end of r is, and where along w it falls.
  const off = (p: Vec2) => (p[0] - w.a[0]) * -u[1] + (p[1] - w.a[1]) * u[0]
  const along = (p: Vec2) => (p[0] - w.a[0]) * u[0] + (p[1] - w.a[1]) * u[1]
  const reach = Math.max(w.thickness, r.thickness) / 2 + 0.03
  if (Math.abs(off(r.a)) > reach || Math.abs(off(r.b)) > reach) return null
  const t0 = Math.max(0, Math.min(along(r.a), along(r.b)))
  const t1 = Math.min(L, Math.max(along(r.a), along(r.b)))
  return t1 - t0 >= MIN_SEAT ? [t0, t1] : null
}

/** Is the retaining wall beside the level the house wall is on (its own level, or the house level it holds the ground for)? */
const sameFloor = (plan: Pick<Plan, 'levels'>, w: Wall, r: Wall) => r.level === w.level || padLevelOf(plan, r) === w.level

/** Every stretch of the plan's house walls that stands on a retaining wall. */
export function seatsOf(plan: Pick<Plan, 'walls' | 'levels'>): Seat[] {
  const rws = plan.walls.filter(isRetaining)
  if (!rws.length) return []
  const out: Seat[] = []
  for (const w of plan.walls) {
    if (isRetaining(w)) continue
    for (const r of rws) {
      if (!sameFloor(plan, w, r)) continue
      const s = seatAlong(w, r)
      if (s) out.push({ wall: w.id, retaining: r.id, t0: s[0], t1: s[1] })
    }
  }
  return out
}

/** The stretches of one house wall that stand on retaining walls, merged and in order along it. */
export function seatsOfWall(plan: Pick<Plan, 'walls' | 'levels'>, w: Wall): [number, number][] {
  if (isRetaining(w)) return []
  const spans: [number, number][] = []
  for (const r of plan.walls) {
    if (!isRetaining(r) || !sameFloor(plan, w, r)) continue
    const s = seatAlong(w, r)
    if (s) spans.push(s)
  }
  spans.sort((p, q) => p[0] - q[0])
  const merged: [number, number][] = []
  for (const s of spans) {
    const last = merged[merged.length - 1]
    if (last && s[0] <= last[1] + 0.01) last[1] = Math.max(last[1], s[1])
    else merged.push([s[0], s[1]])
  }
  return merged
}

/** How much of a house wall (0 to 1) stands on retaining walls. */
export function seatedShare(plan: Pick<Plan, 'walls' | 'levels'>, w: Wall): number {
  const L = lengthOf(w)
  if (L < 1e-6) return 0
  return Math.min(1, seatsOfWall(plan, w).reduce((t, s) => t + s[1] - s[0], 0) / L)
}

/** The stretches of a house wall that don't stand on a retaining wall (along it from its start, m). */
export function unseatedSpans(plan: Pick<Plan, 'walls' | 'levels'>, w: Wall): [number, number][] {
  const L = lengthOf(w)
  const out: [number, number][] = []
  let at = 0
  for (const [t0, t1] of seatsOfWall(plan, w)) {
    if (t0 - at > 0.05) out.push([at, t0])
    at = Math.max(at, t1)
  }
  if (L - at > 0.05) out.push([at, L])
  return out
}

/** The house walls standing on a retaining wall (by its id). */
export function wallsOnTop(plan: Pick<Plan, 'walls' | 'levels'>, retainingId: string): Wall[] {
  const r = plan.walls.find(x => x.id === retainingId)
  if (!r || !isRetaining(r)) return []
  return plan.walls.filter(w => !isRetaining(w) && sameFloor(plan, w, r) && seatAlong(w, r) !== null)
}

/** The retaining walls a house wall stands on. */
export function retainingUnder(plan: Pick<Plan, 'walls' | 'levels'>, w: Wall): Wall[] {
  if (isRetaining(w)) return []
  return plan.walls.filter(r => isRetaining(r) && sameFloor(plan, w, r) && seatAlong(w, r) !== null)
}

/** A house wall on top covers this much of a retaining wall, or more, for the retaining wall to have one (0 to 1). */
const ON_TOP_SHARE = 0.9

/** Does the retaining wall have a house wall standing on (nearly) all of it? */
export function hasHouseOnTop(plan: Pick<Plan, 'walls' | 'levels'>, retainingId: string): boolean {
  const r = plan.walls.find(x => x.id === retainingId)
  if (!r || !isRetaining(r)) return false
  const L = lengthOf(r)
  if (L < 1e-6) return false
  const spans = wallsOnTop(plan, retainingId)
    .map(w => seatAlong(r, w))
    .filter((s): s is [number, number] => !!s)
    .sort((p, q) => p[0] - q[0])
  let covered = 0
  let at = 0
  for (const [t0, t1] of spans) {
    covered += Math.max(0, t1 - Math.max(t0, at))
    at = Math.max(at, t1)
  }
  return covered / L >= ON_TOP_SHARE
}

/**
 * Put a house wall on top of each of these retaining walls that hasn't one: an outside wall along
 * its line, on the level of the house it's beside, `thickness` thick. Pieces of a wall that meet at
 * a corner give house walls that meet there too, so a ring of them closes into a room.
 */
export function putHouseOnTop(plan: Plan, retainingIds: string[], thickness: number): Plan {
  const add: Wall[] = []
  for (const id of retainingIds) {
    const r = plan.walls.find(x => x.id === id)
    if (!r || !isRetaining(r) || lengthOf(r) < 0.05 || hasHouseOnTop(plan, id)) continue
    add.push({ id: newId('wall'), level: padLevelOf(plan, r), a: [r.a[0], r.a[1]], b: [r.b[0], r.b[1]], thickness, kind: 'external' })
  }
  return add.length ? { ...plan, walls: [...plan.walls, ...add] } : plan
}

/** Take away the house walls standing on these retaining walls (the ones wholly on them), with their doors and windows. */
export function takeHouseOffTop(plan: Plan, retainingIds: string[]): Plan {
  const gone = new Set<string>()
  for (const id of retainingIds) for (const w of wallsOnTop(plan, id)) if (seatedShare(plan, w) >= ON_TOP_SHARE) gone.add(w.id)
  if (!gone.size) return plan
  return { ...plan, walls: plan.walls.filter(w => !gone.has(w.id)), openings: plan.openings.filter(o => !gone.has(o.wall)) }
}

/**
 * Where a house wall just drawn along a retaining wall, a little off its line, would go to stand on
 * it as one wall (null when it's on it already, or isn't along one). Only a wall that runs along one retaining wall for most of its length, and lies
 * within the retaining wall's thickness plus `reach` of its line, is moved; its ends slide along the
 * line, so its length stays as drawn.
 */
export function snapOntoRetaining(plan: Plan, wallId: string, reach = 0.3): { a: Vec2; b: Vec2 } | null {
  const w = plan.walls.find(x => x.id === wallId)
  if (!w || isRetaining(w)) return null
  const L = lengthOf(w)
  if (L < 0.3) return null
  let best: { r: Wall; off: number } | null = null
  for (const r of plan.walls) {
    if (!isRetaining(r) || !sameFloor(plan, w, r)) continue
    const M = lengthOf(r)
    if (M < 1e-6) continue
    const v: Vec2 = [(r.b[0] - r.a[0]) / M, (r.b[1] - r.a[1]) / M]
    const u: Vec2 = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L]
    if (Math.abs(u[0] * v[0] + u[1] * v[1]) < Math.cos((ALONG_DEG * Math.PI) / 180)) continue
    const off = (p: Vec2) => (p[0] - r.a[0]) * -v[1] + (p[1] - r.a[1]) * v[0]
    const oa = off(w.a)
    const ob = off(w.b)
    if (Math.abs(oa) > r.thickness / 2 + reach || Math.abs(ob) > r.thickness / 2 + reach) continue
    // Most of the house wall has to run beside the retaining wall.
    const along = (p: Vec2) => (p[0] - r.a[0]) * v[0] + (p[1] - r.a[1]) * v[1]
    const lo = Math.max(0, Math.min(along(w.a), along(w.b)))
    const hi = Math.min(M, Math.max(along(w.a), along(w.b)))
    if (hi - lo < 0.6 * L) continue
    const mean = Math.abs(oa + ob) / 2
    if (!best || mean < best.off) best = { r, off: mean }
  }
  if (!best) return null
  const r = best.r
  const M = lengthOf(r)
  const v: Vec2 = [(r.b[0] - r.a[0]) / M, (r.b[1] - r.a[1]) / M]
  const onto = (p: Vec2): Vec2 => {
    const t = (p[0] - r.a[0]) * v[0] + (p[1] - r.a[1]) * v[1]
    // An end within a short reach of the retaining wall's own end goes to it, so corners meet.
    const tt = Math.abs(t) < reach ? 0 : Math.abs(t - M) < reach ? M : t
    return [r.a[0] + v[0] * tt, r.a[1] + v[1] * tt]
  }
  const a = onto(w.a)
  const b = onto(w.b)
  if (Math.hypot(a[0] - w.a[0], a[1] - w.a[1]) < 1e-4 && Math.hypot(b[0] - w.b[0], b[1] - w.b[1]) < 1e-4) return null
  return { a, b }
}
