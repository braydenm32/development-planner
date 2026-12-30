// What the frame trade counts in the plan, for its build-up (../buildup/frame.ts): the walls drawn,
// level by level, outside and inside (length × that level's wall height); what each roof covers on
// plan; its eaves; and the openings in framed outside walls, for their lintels and beams. Worked out
// for the estimate only, from the settled plan.

import { signedArea, type Vec2 } from '../../lib/geom'
import type { Plan, Roof } from '../../plan/model'
import { isMasonryWall, type DesignQuantities } from '../../plan/quantities'
import { seatedShare } from '../../plan/wallOnRetaining'
import { roofGeometry, roofSide, simplifyRing } from '../../plan/roof'

/** The widest opening a lintel spans (m): wider, and every garage door, takes a beam. */
export const BEAM_OVER = 3
/** The lintel width bands (m): up to 1.2, up to 2.4, up to BEAM_OVER. */
export const LINTEL_BANDS = [1.2, 2.4, BEAM_OVER] as const
/** How far a beam bears on the wall at each end (m). */
export const BEAM_BEARING = 0.15

export interface FrameTakeoff {
  /** Wall frames (m²): centreline length × the level's wall height. */
  walls: {
    /** Outside walls not drawn as masonry. */
    outside: number
    /** Outside walls drawn as masonry (isMasonryWall): no frame. */
    masonry: number
    /** Inside walls. */
    inside: number
    /**
     * The part of `outside` between split levels (q.walls.between): inside the house, so it stays
     * framed whatever the outside walls are built of. Missing with none.
     */
    between?: number
  }
  /** What the roofs that build (q.roofs) cover on plan, inside their overhang (m²): the trusses and the ceiling under them. */
  roof: { count: number; plan: number }
  /** Open eaves: the length round the outside of the overhang where a roof ends in eaves (m), and the overhang's area (m²). */
  eaves: { length: number; area: number }
  /**
   * The openings in outside walls not drawn as masonry: how many fall in each lintel band (up to
   * 1.2 m, 2.4 m, 3 m), and the beams (garage doors and anything wider) with their length, bearing
   * included. Those in masonry are the cladding's to carry.
   */
  lintels: Lintels & {
    /** Those of them in the walls between split levels. Missing with none. */
    between?: Lintels
  }
}

export interface Lintels {
  bands: [number, number, number]
  beams: { count: number; length: number }
}

const noLintels = (): Lintels => ({ bands: [0, 0, 0], beams: { count: 0, length: 0 } })

/** An opening's lintel or beam, added to the count. */
function carry(into: Lintels, o: Pick<Plan['openings'][number], 'kind' | 'width'>): void {
  if (o.kind === 'garage' || o.width > BEAM_OVER) {
    into.beams.count++
    into.beams.length += o.width + 2 * BEAM_BEARING
  } else into.bands[o.width <= LINTEL_BANDS[0] ? 0 : o.width <= LINTEL_BANDS[1] ? 1 : 2]++
}

const len = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1])

/** A roof's eaves: the overhang's outer edge on each side that ends in open eaves, and the overhang's area. */
function eavesOf(r: Roof): { length: number; area: number } {
  if (!(r.overhang > 0)) return { length: 0, area: 0 }
  const simple = simplifyRing(r.pts)
  const outline = roofGeometry(r).outline
  if (outline.length !== simple.pts.length) return { length: 0, area: 0 }
  let length = 0
  for (let i = 0; i < outline.length; i++) if (roofSide(r, simple.edges[i]) === 'eaves') length += len(outline[i], outline[(i + 1) % outline.length])
  return { length, area: Math.max(0, Math.abs(signedArea(outline)) - Math.abs(signedArea(simple.pts))) }
}

export function frameTakeoff(plan: Plan, q: DesignQuantities): FrameTakeoff | null {
  const height = new Map(plan.levels.map(l => [l.id, l.height]))
  const walls = { outside: 0, masonry: 0, inside: 0 }
  const framedOutside = new Set<string>()
  for (const w of plan.walls) {
    const h = height.get(w.level)
    if (w.kind === 'retaining' || h === undefined) continue
    const a = len(w.a, w.b) * h
    if (w.kind === 'internal') walls.inside += a
    // A wall standing on a retaining wall is block with it: no frame.
    else if (isMasonryWall(w) || seatedShare(plan, w) >= 0.5) walls.masonry += a
    else {
      walls.outside += a
      framedOutside.add(w.id)
    }
  }

  const lintels = noLintels()
  // Openings from one split level to the other aren't in the outside walls the cladding carries.
  const between = q.walls.between ? noLintels() : null
  const out = new Set(q.outsideOpenings?.map(o => o.id))
  for (const o of plan.openings) {
    if (!framedOutside.has(o.wall)) continue
    carry(lintels, o)
    if (between && !out.has(o.id)) carry(between, o)
  }

  const roof = { count: 0, plan: 0 }
  const eaves = { length: 0, area: 0 }
  const ids = new Set(q.roofs.ids)
  for (const r of plan.roofs) {
    if (!ids.has(r.id)) continue
    roof.count++
    roof.plan += Math.abs(signedArea(simplifyRing(r.pts).pts))
    const e = eavesOf(r)
    eaves.length += e.length
    eaves.area += e.area
  }

  if (!(walls.outside + walls.masonry + walls.inside > 0) && !(roof.plan > 0)) return null
  return { walls: { ...walls, ...(q.walls.between ? { between: Math.min(q.walls.between, walls.outside) } : {}) }, roof, eaves, lintels: { ...lintels, ...(between ? { between } : {}) } }
}
