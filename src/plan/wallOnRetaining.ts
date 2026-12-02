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
import { isRetaining, padLevelOf, type Plan, type Wall } from './model'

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
