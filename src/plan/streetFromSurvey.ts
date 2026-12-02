// Which side of the block the street is on, from what the survey shows, before anyone is asked:
//  - a kerb, road edge or footpath drawn along one side, outside it (the survey's kerb layers);
//  - a driveway crossing (a layer named for the crossover) just outside one side;
//  - a battle-axe handle in the boundary itself: the short end of a long, narrow strip.
// When none of these points to one side (nothing drawn, or a corner block with a road along two
// sides), it's null, and the plan asks (src/start/streetQuestion.ts). The low side is never taken
// for the street: on the blocks the planner was tried on it was the wrong one.

import type { Vec2 } from '../lib/geom'

/** What a side was read from, for the words that say so. */
export type StreetClue = 'kerb' | 'road' | 'footpath' | 'crossing' | 'handle'

/** A line the survey draws near the street (a kerb, road edge or footpath), or a crossing's outline, in the survey's local frame. */
export interface StreetLine {
  kind: Exclude<StreetClue, 'handle'>
  pts: Vec2[]
}

export interface StreetFound {
  /** The side, by its index in the boundary. */
  edge: number
  from: StreetClue
}

/** How far out from a side a kerb or road still belongs to it (m). */
const REACH = 30
/** A side must win by this much over the next to be taken: a corner block's two roads are asked about. */
const CLEAR_WIN = 1.6
/** How much of a side a kerb must run along (a share of it, weighted by how near it is) to count. */
const ENOUGH = 0.25

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]

interface Side {
  a: Vec2
  u: Vec2
  /** Outward, away from the block. */
  n: Vec2
  length: number
}

function sidesOf(boundary: Vec2[]): (Side | null)[] {
  let area = 0
  boundary.forEach(([x1, y1], i) => {
    const [x2, y2] = boundary[(i + 1) % boundary.length]
    area += x1 * y2 - x2 * y1
  })
  return boundary.map((a, i) => {
    const b = boundary[(i + 1) % boundary.length]
    const d = sub(b, a)
    const length = Math.hypot(d[0], d[1])
    if (length < 1e-6) return null
    const u: Vec2 = [d[0] / length, d[1] / length]
    // Anticlockwise (positive area): outward is to the right of the way round.
    const n: Vec2 = area > 0 ? [u[1], -u[0]] : [-u[1], u[0]]
    return { a, u, n, length }
  })
}

/**
 * How well a kerb, road or footpath runs along each side, just outside it: the share of the side
 * the best one runs along, as near to parallel as it is, counting less the further out it is.
 * The share, not the length, so a corner block's long side and short side weigh the same.
 */
function alongScores(sides: (Side | null)[], lines: StreetLine[]): number[] {
  return sides.map(s => {
    if (!s || s.length < 2) return 0
    let best = 0
    for (const line of lines) {
      if (line.kind === 'crossing') continue
      let along = 0
      for (let i = 0; i + 1 < line.pts.length; i++) {
        const p = line.pts[i]
        const q = line.pts[i + 1]
        const d = sub(q, p)
        const len = Math.hypot(d[0], d[1])
        if (len < 0.2) continue
        const parallel = Math.abs(dot(d, s.u)) / len
        if (parallel < 0.8) continue
        const m: Vec2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
        const out = dot(sub(m, s.a), s.n)
        if (out < -1 || out > REACH) continue
        // The part of the side it runs beside.
        const t0 = Math.max(0, Math.min(dot(sub(p, s.a), s.u), dot(sub(q, s.a), s.u)))
        const t1 = Math.min(s.length, Math.max(dot(sub(p, s.a), s.u), dot(sub(q, s.a), s.u)))
        if (t1 <= t0) continue
        along += (t1 - t0) * parallel * (1 / (1 + Math.max(0, out) / 10))
      }
      best = Math.max(best, Math.min(1, along / s.length))
    }
    return best
  })
}

/** The side a crossing (or crossings) sits just outside of, or null. */
function crossingSide(sides: (Side | null)[], lines: StreetLine[]): number | null {
  const votes = new Map<number, number>()
  for (const line of lines) {
    if (line.kind !== 'crossing' || !line.pts.length) continue
    const c: Vec2 = [line.pts.reduce((t, p) => t + p[0], 0) / line.pts.length, line.pts.reduce((t, p) => t + p[1], 0) / line.pts.length]
    let best: number | null = null
    let bestOut = Infinity
    sides.forEach((s, i) => {
      if (!s) return
      const out = dot(sub(c, s.a), s.n)
      const t = dot(sub(c, s.a), s.u)
      if (out < -2 || out > 12 || t < -1 || t > s.length + 1) return
      if (Math.abs(out) < bestOut) {
        bestOut = Math.abs(out)
        best = i
      }
    })
    if (best !== null) votes.set(best, (votes.get(best) ?? 0) + 1)
  }
  return votes.size === 1 ? [...votes.keys()][0] : null
}

/**
 * A battle-axe handle in the boundary: a short side (2 to 8 m) between two long ones that run
 * back the other way, close together. That short side is where the handle meets the street.
 */
function handleSide(sides: (Side | null)[]): number | null {
  const n = sides.length
  const found: number[] = []
  sides.forEach((s, i) => {
    const before = sides[(i - 1 + n) % n]
    const after = sides[(i + 1) % n]
    if (!s || !before || !after || n < 5) return
    if (s.length < 2 || s.length > 8) return
    // The handle's two sides: long, running opposite ways, and as far apart as the short side is long.
    if (dot(before.u, after.u) > -0.95) return
    if (Math.min(before.length, after.length) < Math.max(10, 2.5 * s.length)) return
    const apart = Math.abs(dot(sub(after.a, before.a), before.n))
    if (apart > 8) return
    // A real handle: the lot beyond it is clearly wider than it (a narrow lot's front or back isn't one).
    const across = sides.flatMap(x => (x ? [dot(sub(x.a, s.a), before.n)] : []))
    if (Math.max(...across) - Math.min(...across) < 1.5 * s.length) return
    found.push(i)
  })
  return found.length === 1 ? found[0] : null
}

/** The street side as the survey shows it, or null when it can't tell. */
export function streetFromSurvey(boundary: Vec2[], lines: StreetLine[]): StreetFound | null {
  if (boundary.length < 3) return null
  const sides = sidesOf(boundary)
  const scores = alongScores(sides, lines)
  const order = scores.map((s, i) => ({ s, i })).sort((x, y) => y.s - x.s)
  const [first, second] = order
  if (first && first.s >= ENOUGH && (!second || first.s >= CLEAR_WIN * second.s)) {
    // Said by what most of it is: a kerb, a road edge or a footpath.
    const kinds = lines.filter(l => l.kind !== 'crossing').map(l => l.kind)
    const from = (['kerb', 'road', 'footpath'] as const).find(k => kinds.includes(k)) ?? 'kerb'
    return { edge: first.i, from }
  }
  // Two roads (a corner block) or none drawn: a crossing, or the handle, may still say which.
  const crossing = crossingSide(sides, lines)
  if (crossing !== null && (!first || first.s < ENOUGH || order.slice(0, 2).some(o => o.i === crossing))) return { edge: crossing, from: 'crossing' }
  if (first && first.s >= ENOUGH) return null
  const handle = handleSide(sides)
  return handle === null ? null : { edge: handle, from: 'handle' }
}

/** What a side was read from, in words: "the survey's kerb". */
export const STREET_CLUE_WORDS: Record<StreetClue, string> = {
  kerb: 'the kerb the survey shows',
  road: 'the road edge the survey shows',
  footpath: 'the footpath the survey shows',
  crossing: 'the driveway crossing the survey shows',
  handle: 'the end of the battle-axe handle',
}
