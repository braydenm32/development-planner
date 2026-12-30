// Levelling ground by typing (AP-02): the grading brush paints only with a pointer, so the same
// painted ground can be made from the keyboard: pick an outdoor area, or give a rectangle by its
// size and where its middle is from the house's, then Cut or Fill and a level. It paints the
// squares inside as one stroke would, so it's one Undo and the area is like any painted one.

import { pointInPolygon, type Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { houseOutline } from '../components/planNumbers'
import { toSite, type Plan } from '../plan/model'
import { GRADE_CELL, paintPlan, type GradeMode } from './model'

/** What to level: a drawn outdoor area, or a rectangle square to east and north. */
export type TypedShape =
  | { kind: 'area'; id: string }
  /** Its middle this far east and north of the house's middle (m), and its size east–west and north–south (m). */
  | { kind: 'rect'; east: number; north: number; width: number; depth: number }

/** House frame to survey coordinates, the frame the grading grid is fixed to. */
const toAbs = (plan: Plan, p: Vec2): Vec2 => toSite(p, plan.placement, [0, 0])

/** The middle of the house (survey coordinates): the middle of the box round its walls; the placement point with none. */
function houseMiddle(plan: Plan): Vec2 {
  const pts = houseOutline(plan).rings.flat().map(p => toAbs(plan, p))
  if (!pts.length) return [plan.placement.e, plan.placement.n]
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

/** The outline a shape covers, in survey coordinates; null for an area that isn't there. */
export function shapeRing(plan: Plan, s: TypedShape): Vec2[] | null {
  if (s.kind === 'area') {
    const a = plan.areas.find(x => x.id === s.id)
    return a && a.pts.length >= 3 ? a.pts.map(p => toAbs(plan, p)) : null
  }
  if (!(s.width > 0 && s.depth > 0)) return null
  const [mx, my] = houseMiddle(plan)
  const cx = mx + s.east
  const cy = my + s.north
  const w = s.width / 2
  const d = s.depth / 2
  return [
    [cx - w, cy - d],
    [cx + w, cy - d],
    [cx + w, cy + d],
    [cx - w, cy + d],
  ]
}

/** The grading squares whose middles lie inside a ring (survey coordinates), as "i,j" keys. */
export function cellsInRing(ring: Vec2[], cell = GRADE_CELL): Set<string> {
  const out = new Set<string>()
  const xs = ring.map(p => p[0])
  const ys = ring.map(p => p[1])
  for (let j = Math.floor(Math.min(...ys) / cell); j <= Math.floor(Math.max(...ys) / cell); j++)
    for (let i = Math.floor(Math.min(...xs) / cell); i <= Math.floor(Math.max(...xs) / cell); i++)
      if (pointInPolygon((i + 0.5) * cell, (j + 0.5) * cell, ring)) out.add(`${i},${j}`)
  return out
}

/** Whether any of a shape is on the block (`boundary` in the survey's local frame): ground off it is never levelled. */
export function onBlock(plan: Plan, shape: TypedShape, survey: Pick<Survey, 'origin' | 'boundary'>): boolean {
  const ring = shapeRing(plan, shape)
  if (!ring) return false
  const cell = plan.grading?.cell ?? GRADE_CELL
  const [ox, oy] = survey.origin
  return [...cellsInRing(ring, cell)].some(k => {
    const [i, j] = k.split(',').map(Number)
    return pointInPolygon((i + 0.5) * cell - ox, (j + 0.5) * cell - oy, survey.boundary)
  })
}

/** The plan with the shape painted to a level: the same plan when it covers nothing. */
export function levelByTyping(plan: Plan, shape: TypedShape, mode: GradeMode, rl: number): Plan {
  const ring = shapeRing(plan, shape)
  if (!ring || !Number.isFinite(rl)) return plan
  return paintPlan(plan, { mode, rl, cells: cellsInRing(ring, plan.grading?.cell) })
}
