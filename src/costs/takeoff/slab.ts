// What the slabs and floors need counted, beside the areas the floor lines already use (q.ground,
// q.upper, q.slabUnder): the edge round each floor built on the ground, how many pours that is, and
// the edge round the framed upper floors. Worked out for the estimate only, from the settled plan.

import { bounds, centroidOf, perimeter, pointInPolygon, signedArea, type Vec2 } from '../../lib/geom'
import { levelBuildsAs } from '../../plan/floorTypes'
import { offsetPolygon, planarFaces } from '../../plan/geometry'
import { levelSummaries, type LevelSummary } from '../../plan/keyNumbers'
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
  /**
   * The framed upper floors: their area (q.upper), the edge round those levels (m), each level's
   * shared down to its framed part where a slab is drawn under some of it, and the beams under them.
   */
  upper: { area: number; edge: number; beams: UpperBeams }
}

/** The beams an upper floor needs over the spaces below it too wide for its joists to span. */
export interface UpperBeams {
  /** How many beams. */
  count: number
  /** Their lengths added up (m). */
  length: number
  /** How many spaces below need them. */
  spaces: number
}

/**
 * The longest clear span an upper floor joist takes between walls (m): a 240 mm deep I-joist or
 * 240 × 45 LVL joist at 450 mm centres, single span (LP SolidStart's Australian span tables: 4.8 m
 * for an LPI 53-T under a timber floor, and for a 240 × 45 E14 LVL under a tiled one).
 */
export const JOIST_SPAN = 4.8

/**
 * The beams under the framed upper levels: each space on the level below (a room, or an enclosed
 * space with no room yet) whose centre is under an upper level and whose shorter side, wall face to
 * wall face, is more than JOIST_SPAN. Beams run across its shorter side, wall to wall, as few as
 * bring the joists between them back under JOIST_SPAN along its longer side. Beams over wide
 * openings in the outside walls (a garage door) are the frame's, not counted here.
 */
function beamsUnder(plan: Plan, uppers: LevelSummary[], summaries: LevelSummary[]): UpperBeams {
  const out: UpperBeams = { count: 0, length: 0, spaces: 0 }
  for (const u of uppers) {
    const under = (c: Vec2) => u.gross.outlines.some(o => pointInPolygon(c[0], c[1], o))
    // The levels below, the nearest first: a space counts on the one just under the upper floor.
    const below = summaries.filter(s => s.level.elevation < u.level.elevation).sort((a, b) => b.level.elevation - a.level.elevation)
    const nearer: LevelSummary[] = []
    for (const l of below) {
      for (const f of planarFaces(plan.walls.filter(w => w.level === l.level.id))) {
        if (f.area <= 0) continue
        const c = centroidOf(f.pts)
        if (!under(c) || nearer.some(n => n.gross.outlines.some(o => pointInPolygon(c[0], c[1], o)))) continue
        const b = bounds(offsetPolygon(f.pts, f.thickness.map(t => t / 2)))
        const [short, long] = [b.maxX - b.minX, b.maxY - b.minY].sort((x, y) => x - y)
        if (!(short > JOIST_SPAN)) continue
        const n = Math.ceil(long / JOIST_SPAN) - 1
        out.spaces++
        out.count += n
        out.length += n * short
      }
      nearer.push(l)
    }
  }
  return out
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

  // The framed upper floors: round each level named, for the scaffold, shared down to the level's
  // framed part where a slab is drawn under some of it (levels of one name share theirs).
  const named = new Set(q.upper.names)
  const uppers = summaries.filter(s => s.gross.area > 0 && levelBuildsAs(plan, s.level.id) === 'framed' && named.has(s.level.name))
  const sum = (xs: { area: number }[]) => xs.reduce((t, x) => t + x.area, 0)
  const framedShare = (name: string) => {
    const parts = q.upper.parts?.filter(p => p.name === name)
    const gross = sum(uppers.filter(s => s.level.name === name).map(s => s.gross))
    return parts && gross > 0 ? Math.min(1, sum(parts) / gross) : 1
  }
  return {
    ground: byType,
    under: under.area > 0 ? { area: under.area, edge: share(under.area), pours: Math.max(1, under.names.length), visit: !first } : null,
    upper: { area: q.upper.area, edge: uppers.reduce((t, s) => t + ringsEdge(s.gross.outlines) * framedShare(s.level.name), 0), beams: beamsUnder(plan, uppers, summaries) },
  }
}
