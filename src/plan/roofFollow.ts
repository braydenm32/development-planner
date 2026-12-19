// Roofs that follow their walls. A roof whose outline is the outline of the walls it sits on
// (as Roof one building, Roof the whole house and Fit to walls make it) moves with them: when a wall
// under it is moved, added or deleted, the roof takes the walls' new outline in the same step, so
// one Undo puts both back. A roof whose outline has been reshaped by hand no longer matches its
// walls and is left alone; its panel offers Fit to walls again.

import { centroidOf, pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import type { Plan, Roof } from './model'
import { defaultGables, levelOutlines } from './roof'
import { wallsUnderRoofline } from './roofline'

/** How close (m) two corners are to count as the same. */
const SAME = 1e-3

/** Two outlines with the same corners in the same order, whichever corner each starts at. */
export function sameRing(a: Vec2[], b: Vec2[], tol = SAME): boolean {
  if (a.length !== b.length || a.length === 0) return false
  const n = a.length
  const near = (p: Vec2, q: Vec2) => Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol
  for (let k = 0; k < n; k++) if (a.every((p, i) => near(p, b[(i + k) % n]))) return true
  return false
}

/** The outlines of the walls a roof over `level` sits on, worked out once per plan and level. */
const cache = new WeakMap<Plan, Map<string, Vec2[][]>>()
function outlines(plan: Plan, level: string): Vec2[][] {
  let m = cache.get(plan)
  if (!m) cache.set(plan, (m = new Map()))
  let o = m.get(level)
  if (!o) m.set(level, (o = levelOutlines(wallsUnderRoofline(plan, level))))
  return o
}

/** Whether a roof's outline is its walls' outline, so it follows them. */
export function roofFollowsWalls(plan: Plan, roof: Roof): boolean {
  return outlines(plan, roof.level).some(o => sameRing(o, roof.pts))
}

/** The walls' outline a roof fits to: the one round its middle, or failing that the nearest. */
export function wallOutlineFor(plan: Plan, roof: Pick<Roof, 'level' | 'pts'>): Vec2[] | null {
  const all = outlines(plan, roof.level)
  if (!all.length || roof.pts.length < 3) return null
  const c = centroidOf(roof.pts)
  const round = all.filter(o => pointInPolygon(c[0], c[1], o))
  if (round.length) return round.reduce((a, b) => (Math.abs(signedArea(b)) < Math.abs(signedArea(a)) ? b : a))
  // The middle is outside every outline (an L whose walls moved): the one that holds most of its corners, then the nearest.
  const score = (o: Vec2[]) => roof.pts.filter(p => pointInPolygon(p[0], p[1], o)).length
  const dist = (o: Vec2[]) => {
    const m = centroidOf(o)
    return Math.hypot(m[0] - c[0], m[1] - c[1])
  }
  return [...all].sort((a, b) => score(b) - score(a) || dist(a) - dist(b))[0]
}

/**
 * Which old edge each new edge is: the one running the same way whose middle is nearest, or -1
 * for a new edge with none. So a roof's gable ends, low side and dormers stay on their walls.
 */
export function matchEdges(before: Vec2[], after: Vec2[]): number[] {
  const edge = (r: Vec2[], i: number) => {
    const a = r[i]
    const b = r[(i + 1) % r.length]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return { d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len], m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }
  }
  const old = before.map((_, i) => edge(before, i))
  return after.map((_, j) => {
    const e = edge(after, j)
    let best = -1
    let bestD = Infinity
    old.forEach((o, i) => {
      if (o.d[0] * e.d[0] + o.d[1] * e.d[1] < 0.99) return
      const dd = Math.hypot(o.m[0] - e.m[0], o.m[1] - e.m[1])
      if (dd < bestD) {
        bestD = dd
        best = i
      }
    })
    return best
  })
}

/** A roof given a new outline, its edges' settings carried over to the edges they became. */
export function refitRoof(roof: Roof, pts: Vec2[]): Roof {
  const map = matchEdges(roof.pts, pts)
  const fresh = defaultGables(pts)
  const gables = pts.map((_, j) => (map[j] >= 0 ? !!roof.gables[map[j]] : fresh[j]))
  // Two gable ends can't share a corner.
  for (let i = 0; i < gables.length; i++) if (gables[i] && gables[(i + 1) % gables.length]) gables[(i + 1) % gables.length] = false
  const back = (i: number) => map.indexOf(i)
  const low = back(roof.lowEdge)
  const len = pts.map((p, i) => Math.hypot(pts[(i + 1) % pts.length][0] - p[0], pts[(i + 1) % pts.length][1] - p[1]))
  const out: Roof = { ...roof, pts: pts.map(p => [p[0], p[1]] as Vec2), gables, lowEdge: low >= 0 ? low : len.indexOf(Math.max(...len)) }
  // Sides that met a storey keep doing so; a new edge is open eaves.
  if (roof.sides) {
    const sides = pts.map((_, j) => (map[j] >= 0 ? (roof.sides![map[j]] ?? 'eaves') : 'eaves'))
    if (sides.some(sd => sd !== 'eaves')) out.sides = sides
    else delete out.sides
  }
  // A dormer whose wall has gone goes with it.
  if (roof.dormers) out.dormers = roof.dormers.flatMap(d => (back(d.edge) >= 0 ? [{ ...d, edge: back(d.edge) }] : []))
  return out
}

/**
 * The plan after a change, with every roof that followed its walls before the change fitted to
 * them again. A roof the change itself touched (its corners dragged, or fitted) is left as the
 * change made it, and so is one whose walls are all gone.
 */
export function followWalls(next: Plan, before: Plan): Plan {
  if (next.walls === before.walls || !next.roofs.length) return next
  let changed = false
  const roofs = next.roofs.map(r => {
    const was = before.roofs.find(x => x.id === r.id)
    if (!was || was.level !== r.level || !sameRing(was.pts, r.pts, 0) || !roofFollowsWalls(before, was)) return r
    if (roofFollowsWalls(next, r)) return r
    const o = wallOutlineFor(next, r)
    if (!o) return r
    changed = true
    return refitRoof(r, o)
  })
  return changed ? { ...next, roofs } : next
}
