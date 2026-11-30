// A builder's plan's outline as a house in the app: outside walls round it (their outer face on
// the outline, as the drawing shows it) and one room inside, named for the plan. It's ordinary
// plan data, so it goes on the block the way a starter house does (src/starters/place.ts), and
// everything after (moving, the checks, the earthworks) treats it like walls drawn by hand.
//
// Flip and Rotate 90° act on the house once it's on the block: flipped about its own middle,
// turned about it, each one step to undo.

import { centroidOf, pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { rotateHouse } from '../components/planNumbers'
import type { Plan, Room, Wall } from '../plan/model'
import { flipPlan } from '../plan/transform'
import { EXT } from '../starters/build'

const L = 'level_ground'
const r3 = (v: number) => Math.round(v * 1000) / 1000

/** An outline in page points as metres in the house's frame: its lower left corner at (0, 0), anticlockwise. */
export function outlineInMetres(pts: Vec2[], metresPerPoint: number): Vec2[] {
  const minX = Math.min(...pts.map(p => p[0]))
  const minY = Math.min(...pts.map(p => p[1]))
  const out = pts.map(p => [r3((p[0] - minX) * metresPerPoint), r3((p[1] - minY) * metresPerPoint)] as Vec2)
  return signedArea(out) < 0 ? out.reverse() : out
}

/** A ring moved in (positive `d`) or out, each side parallel to itself; for an anticlockwise ring. */
export function insetRing(ring: Vec2[], d: number): Vec2[] {
  const n = ring.length
  const lines = ring.map((a, i) => {
    const b = ring[(i + 1) % n]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    // Inside an anticlockwise ring is on the left.
    const nx = -(b[1] - a[1]) / len
    const ny = (b[0] - a[0]) / len
    return { a: [a[0] + nx * d, a[1] + ny * d] as Vec2, b: [b[0] + nx * d, b[1] + ny * d] as Vec2 }
  })
  return ring.map((_, i) => {
    const p = lines[(i - 1 + n) % n]
    const q = lines[i]
    const d1: Vec2 = [p.b[0] - p.a[0], p.b[1] - p.a[1]]
    const d2: Vec2 = [q.b[0] - q.a[0], q.b[1] - q.a[1]]
    const den = d1[0] * d2[1] - d1[1] * d2[0]
    // Straight on: the corner just moves in.
    if (Math.abs(den) < 1e-12) return [r3(q.a[0]), r3(q.a[1])] as Vec2
    const t = ((q.a[0] - p.a[0]) * d2[1] - (q.a[1] - p.a[1]) * d2[0]) / den
    return [r3(p.a[0] + d1[0] * t), r3(p.a[1] + d1[1] * t)] as Vec2
  })
}

/** A point well inside a ring: its centroid when that's inside, else the inside point furthest from its sides on a coarse grid. */
export function insidePoint(ring: Vec2[]): Vec2 {
  const c = centroidOf(ring)
  const clearance = (p: Vec2) =>
    Math.min(
      ...ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length]
        const dx = b[0] - a[0]
        const dy = b[1] - a[1]
        const l2 = dx * dx + dy * dy || 1
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
        return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
      }),
    )
  if (pointInPolygon(c[0], c[1], ring) && clearance(c) > 1) return [r3(c[0]), r3(c[1])]
  const xs = ring.map(p => p[0])
  const ys = ring.map(p => p[1])
  let best: Vec2 = c
  let bestD = -1
  for (let i = 1; i < 40; i++)
    for (let j = 1; j < 40; j++) {
      const p: Vec2 = [Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 40, Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 40]
      if (!pointInPolygon(p[0], p[1], ring)) continue
      const d = clearance(p)
      if (d > bestD) {
        bestD = d
        best = p
      }
    }
  return [r3(best[0]), r3(best[1])]
}

export interface FitHouseOptions {
  /** What the plan is called, for its room: "Acacia". */
  name: string
  /** Floor to ceiling (m). */
  height?: number
}

/**
 * The house a builder's plan outline makes, at the origin: outside walls whose outer face is the
 * outline (in metres, anticlockwise), and one room. Null when the outline doesn't enclose a room.
 */
export function fitHouse(outline: Vec2[], o: FitHouseOptions): Plan | null {
  if (outline.length < 3 || Math.abs(signedArea(outline)) < 4) return null
  const ring = signedArea(outline) < 0 ? [...outline].reverse() : outline
  const centre = insetRing(ring, EXT / 2)
  const walls: Wall[] = centre.map((a, i) => ({ id: `fit_w${i + 1}`, level: L, a, b: centre[(i + 1) % centre.length], thickness: EXT, kind: 'external' }))
  const room: Room = { id: 'fit_r1', level: L, name: o.name.trim() || 'Builder’s plan', at: insidePoint(centre), type: 'other' }
  return {
    version: 1,
    levels: [{ id: L, name: 'Ground floor', elevation: 0, height: o.height ?? 2.7 }],
    walls,
    openings: [],
    rooms: [room],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    notes: [],
    placement: { e: 0, n: 0, rotation: 0, ffl: 0 },
    floorsByLevel: true,
  }
}

/** The house mirrored left to right about its middle, where it stands. */
export const flipHouse = (plan: Plan): Plan => flipPlan(plan, 'x')

/** The house turned a quarter turn clockwise about its middle, where it stands. */
export const turnHouseQuarter = (plan: Plan): Plan => {
  let r = plan.placement.rotation - 90
  if (r <= -180) r += 360
  return { ...plan, placement: rotateHouse(plan, Math.round(r * 10) / 10) }
}
