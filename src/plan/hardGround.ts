// What covers the ground besides the house and the plan's outdoor areas: the pools, alfresco roofs
// and tanks from the Items list, and the hard paths and outdoor steps from the Yard tools. None of
// it is garden, so the landscaped area (src/checks/measure.ts) leaves it out and the stormwater's
// hard surface (src/drainage/clauses.ts) counts it: one list for both. A pergola's open roof, gravel
// and stepping stones let the rain through to the soil, so they stay garden.

import { unionArea, type Vec2 } from '../lib/geom'
import { landOf, type Paving } from '../landscape/model'
import { stepsOutline } from '../landscape/calc'
import { pieceRing } from './groundPieces'
import { fromSite, type Plan } from './model'

const HARD_PIECES = ['pool', 'alfresco', 'tank', 'tank-slimline']
const HARD_PAVING: Paving[] = ['concrete', 'pavers']

/** A path's outline as pieces: each straight, and the corner that fills the outside of each bend. */
function pathRings(pts: Vec2[], width: number): Vec2[][] {
  const h = width / 2
  const legs = pts.slice(1).flatMap((b, i): { a: Vec2; b: Vec2; d: Vec2 }[] => {
    const a = pts[i]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    return len > 1e-6 ? [{ a, b, d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] }] : []
  })
  const out = legs.map(l => stepsOutline(l.a, l.b, width))
  legs.slice(1).forEach((l, i) => {
    const [d0, d1] = [legs[i].d, l.d]
    const turn = d0[0] * d1[1] - d0[1] * d1[0]
    const dot = d0[0] * d1[0] + d0[1] * d1[1]
    // Straight on there's no corner to fill, and doubling back its point would run off for metres.
    if (Math.abs(turn) < 1e-6 || dot < -0.7) return
    // Out to the side away from the turn.
    const s = turn > 0 ? 1 : -1
    const n0: Vec2 = [d0[1] * s, -d0[0] * s]
    const n1: Vec2 = [d1[1] * s, -d1[0] * s]
    const k = h / (1 + dot)
    const p = l.a
    out.push([p, [p[0] + n0[0] * h, p[1] + n0[1] * h], [p[0] + (n0[0] + n1[0]) * k, p[1] + (n0[1] + n1[1]) * k], [p[0] + n1[0] * h, p[1] + n1[1] * h]])
  })
  return out
}

/** The outlines of everything on the list above, in the plan's own frame. */
export function builtRings(plan: Plan): Vec2[][] {
  // Yard pieces are kept in the survey's eastings and northings.
  const own = (p: Vec2) => fromSite(p, plan.placement, [0, 0])
  return [
    ...plan.furniture.filter(f => HARD_PIECES.includes(f.kind)).map(pieceRing),
    ...landOf(plan).flatMap(l => {
      if (l.kind === 'steps') return [stepsOutline(own(l.pts[0]), own(l.pts[1]), l.width)]
      return l.kind === 'path' && HARD_PAVING.includes(l.paving) ? pathRings(l.pts.map(own), l.width) : []
    }),
  ]
}

/**
 * The area `rings` cover together with the pieces on the list above, overlaps counted once (m²).
 * Of those pieces only what's on the block counts, as a path often runs on to the street. `lot` is
 * the boundary in the plan's own frame.
 */
export function coveredArea(plan: Plan, rings: Vec2[][], lot: Vec2[]): number {
  const base = rings.length ? unionArea(rings) : 0
  const built = builtRings(plan)
  if (!built.length) return base
  const block = unionArea([lot])
  /** The part of what `rs` cover that's on the block. */
  const onBlock = (rs: Vec2[][]) => (rs.length ? unionArea(rs) + block - unionArea([...rs, lot]) : 0)
  return base + onBlock([...rings, ...built]) - onBlock(rings)
}
