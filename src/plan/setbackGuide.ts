// Setbacks while drawing (U4): the lines the house has to keep behind, drawn in from each side of
// the block by the checks' own setback (src/checks/rules.ts, setbackNeeds), and the walls that cross
// one, or the boundary itself, picked out with a short label. Pure, in the survey's local frame.

import { pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import type { EdgeNeed } from '../checks/rules'

export interface SetbackLine {
  index: number
  role: EdgeNeed['role']
  need: number
  a: Vec2
  b: Vec2
}

/** A wall's trouble with the block: past the boundary, or in a side's setback. */
export interface SetbackHit {
  kind: 'over' | 'setback'
  /** "Over the boundary", "In the 4.5 m front setback". */
  label: string
  /** The side it's about. */
  index: number
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0]

/** Each side's setback as a line parallel to it, inside the block by its need; where two meet, they stop at each other. */
export function setbackLines(boundary: Vec2[], needs: EdgeNeed[]): SetbackLine[] {
  const n = boundary.length
  if (n < 3) return []
  const ccw = signedArea(boundary) > 0
  const byIndex = new Map(needs.map(x => [x.index, x]))
  // Each side moved in by its need (0 for a side with none), as a point and a direction.
  const moved = boundary.map((a, i) => {
    const b = boundary[(i + 1) % n]
    const d = sub(b, a)
    const len = Math.hypot(d[0], d[1]) || 1
    const inward: Vec2 = ccw ? [-d[1] / len, d[0] / len] : [d[1] / len, -d[0] / len]
    const need = byIndex.get(i)?.need ?? 0
    return { p: [a[0] + inward[0] * need, a[1] + inward[1] * need] as Vec2, d, len }
  })
  // Where two moved sides cross; a side nearly parallel to its neighbour keeps its own end.
  const meet = (i: number, j: number, fallback: Vec2): Vec2 => {
    const A = moved[i]
    const B = moved[j]
    const den = cross(A.d, B.d)
    if (Math.abs(den) < 1e-9 * A.len * B.len) return fallback
    const t = cross(sub(B.p, A.p), B.d) / den
    return [A.p[0] + A.d[0] * t, A.p[1] + A.d[1] * t]
  }
  const out: SetbackLine[] = []
  for (const x of needs) {
    const i = x.index
    if (i < 0 || i >= n || x.need <= 0) continue
    const m = moved[i]
    const a = meet(i, (i + n - 1) % n, m.p)
    const b = meet(i, (i + 1) % n, [m.p[0] + m.d[0], m.p[1] + m.d[1]])
    out.push({ index: i, role: x.role, need: x.need, a, b })
  }
  return out
}

/** The shortest distance from point p to the segment a–b. */
// Not lib/geom's segmentDistance: a segment under a micron long counts as its start point here.
function pointSeg(p: Vec2, a: Vec2, b: Vec2): number {
  const d = sub(b, a)
  const l2 = d[0] * d[0] + d[1] * d[1]
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2))
  return Math.hypot(a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1])
}

/** Whether segments a–b and c–d cross. */
function segsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const d1 = cross(sub(b, a), sub(c, a))
  const d2 = cross(sub(b, a), sub(d, a))
  const d3 = cross(sub(d, c), sub(a, c))
  const d4 = cross(sub(d, c), sub(b, c))
  return d1 * d2 < 0 && d3 * d4 < 0
}

const segSeg = (a: Vec2, b: Vec2, c: Vec2, d: Vec2) => (segsCross(a, b, c, d) ? 0 : Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b)))

/** What each side is called on its line. */
export const ROLE_WORD: Record<EdgeNeed['role'], string> = { front: 'front', side: 'side', rear: 'rear', second: 'second street' }

/** The setback's length as the label says it: "4.5 m", "900 mm". */
export const needText = (m: number) => (m < 1 ? `${Math.round(m * 1000)} mm` : `${Math.round(m * 100) / 100} m`)

/**
 * What a wall (its centre line a–b, `half` its half thickness, in the site frame) does wrong: its
 * outer face past the boundary, else inside the setback it's deepest into. Null when it keeps clear.
 */
export function wallSetbackHit(a: Vec2, b: Vec2, half: number, boundary: Vec2[], needs: EdgeNeed[]): SetbackHit | null {
  const n = boundary.length
  if (n < 3) return null
  const outside = (p: Vec2) => !pointInPolygon(p[0], p[1], boundary)
  let over: SetbackHit | null = null
  let worst: { short: number; hit: SetbackHit } | null = null
  const byIndex = new Map(needs.map(x => [x.index, x]))
  for (let i = 0; i < n; i++) {
    const c = boundary[i]
    const d = boundary[(i + 1) % n]
    const gap = segSeg(a, b, c, d) - half
    if (gap < -1e-6 || segsCross(a, b, c, d)) {
      over = { kind: 'over', label: 'Over the boundary', index: i }
      break
    }
    const need = byIndex.get(i)
    if (!need || need.need <= 0) continue
    const short = need.need - gap
    if (short > 0.005 && (!worst || short > worst.short)) worst = { short, hit: { kind: 'setback', label: `In the ${needText(need.need)} ${ROLE_WORD[need.role]} setback`, index: i } }
  }
  if (over) return over
  if (outside(a) || outside(b)) return { kind: 'over', label: 'Over the boundary', index: 0 }
  return worst?.hit ?? null
}
