// What the slabs and floors need counted, beside the areas the floor lines already use (q.ground,
// q.upper, q.slabUnder): the edge round each floor built on the ground, how many pours that is, and
// the edge round the framed upper floors. Worked out for the estimate only, from the settled plan.

import { perimeter, signedArea, type Vec2 } from '../../lib/geom'
import { levelBuildsAs } from '../../plan/floorTypes'
import { levelSummaries } from '../../plan/keyNumbers'
import type { Plan } from '../../plan/model'
import type { DesignQuantities } from '../../plan/quantities'

/** One kind of floor built on the ground. */
export interface GroundFloor {
  /** Its area (m²): the line's own quantity. */
  area: number
  /** Its edge (m): the outside of its walls, less the step between split levels (priced on its own line). */
  edge: number
  /** How many pours: one for each level built on the ground. */
  pours: number
  /** Whether the pump's visit is counted here: on the first floor poured (slab, then waffle, then a slab under a split level). */
  visit: boolean
}

export interface SlabTakeoff {
  /** The floors built on the ground, by how they're built ("slab", "waffle", "piers", …). */
  ground: Partial<Record<string, GroundFloor>>
  /** A split level's slab under an upper level (q.slabUnder). */
  under: GroundFloor | null
  /** The framed upper floors: their area (q.upper) and the edge round those levels (m). */
  upper: { area: number; edge: number }
}

const ringsEdge = (rings: Vec2[][]) => rings.reduce((t, r) => t + perimeter(r), 0)

export function slabTakeoff(plan: Plan, q: DesignQuantities): SlabTakeoff | null {
  const ground = q.ground
  const under = q.slabUnder
  if (!ground && !(under.area > 0) && !(q.upper.area > 0)) return null
  const summaries = levelSummaries(plan)

  // Every floor poured or built on the ground, levels and the slabs under split levels alike. The
  // edge they share with a split level beside them is the step wall's (its own line), so it comes
  // off once; what's left is shared out between the kinds of floor by area.
  const onGround = summaries.filter(s => s.gross.area > 0 && levelBuildsAs(plan, s.level.id) !== 'framed')
  let edge = onGround.reduce((t, s) => t + ringsEdge(s.gross.outlines), 0)
  // The slab areas drawn under an upper level: their own edge, grown to the walls' outside where
  // the whole level is counted as slab (the same shape, so the edge grows as the square root).
  const drawn = plan.areas.filter(a => under.ids.includes(a.id))
  const drawnArea = drawn.reduce((t, a) => t + Math.abs(signedArea(a.pts)), 0)
  const underEdge = drawnArea > 0 ? drawn.reduce((t, a) => t + perimeter(a.pts), 0) * Math.sqrt(Math.max(1, under.area / drawnArea)) : 0
  edge = Math.max(0, edge + underEdge - (q.stepWalls?.length ?? 0))
  const total = (ground?.area ?? 0) + (under.area > 0 ? under.area : 0)
  const share = (a: number) => (total > 0 ? (edge * a) / total : 0)

  const byType: SlabTakeoff['ground'] = {}
  for (const p of ground?.parts ?? []) {
    const levels = onGround.filter(s => levelBuildsAs(plan, s.level.id) === p.type).length
    byType[p.type] = { area: p.area, edge: share(p.area), pours: Math.max(1, levels), visit: false }
  }
  // One pump visit pours them all.
  const first = byType.slab ?? byType.waffle
  if (first) first.visit = true

  // The framed upper floors: round the whole of each level named, for the scaffold.
  const named = new Set(q.upper.names)
  const uppers = summaries.filter(s => s.gross.area > 0 && levelBuildsAs(plan, s.level.id) === 'framed' && named.has(s.level.name))
  return {
    ground: byType,
    under: under.area > 0 ? { area: under.area, edge: share(under.area), pours: Math.max(1, under.names.length), visit: !first } : null,
    upper: { area: q.upper.area, edge: uppers.reduce((t, s) => t + ringsEdge(s.gross.outlines), 0) },
  }
}
