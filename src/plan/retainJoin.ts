// Retaining walls as a set: which walls are one wall, which can be joined, and which were drawn twice.
//
// A retaining wall is drawn corner by corner, and each straight run is its own piece in the plan.
// Pieces that meet end to end (sharing a corner), hold back the same side and are built the same
// way are one wall turning corners: a run. A piece whose end stops just short of another's end, or
// of the corner they turn, can be joined to it, which moves both ends onto the one corner. Nothing here joins walls by itself on
// load: an older plan opens as it was saved.

import type { Vec2 } from '../lib/geom'
import { isRetaining, type Plan, type Wall } from './model'

/** Ends this close (m) are one corner: the walls are joined there. */
export const SAME_END = 0.005
/** Ends this close (m) but not on one corner touch: they can be joined. */
export const JOIN_REACH = 0.5
/**
 * Walls at a corner whose ends both stop this close (m) to where their lines cross meet there:
 * pieces added round a pad's corner often stop a metre or so short of it.
 */
export const CORNER_REACH = 1.5
/** Walls this far off parallel (degrees) or more turn a corner, rather than running on. */
const CORNER_DEG = 45
/** Thicknesses this close (m) are the same kind of wall. */
const SAME_THICKNESS = 0.005
/** Walls whose lines are closer to parallel than this (degrees) run the same way. */
const PARALLEL_DEG = 30
/** A wall within this (m) of another's line for most of its length lies along it: it was drawn twice. */
export const COPY_NEAR = 0.15
/** "Most of its length": the share of a wall that has to lie along the other. */
const COPY_SHARE = 0.6

export type End = 'a' | 'b'
type Seg = Pick<Wall, 'a' | 'b'>
type RW = Pick<Wall, 'id' | 'a' | 'b' | 'thickness' | 'kind' | 'retain'>

const dist = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1])
const other = (e: End): End => (e === 'a' ? 'b' : 'a')
const len = (w: Seg) => dist(w.a, w.b)

function toSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

/** The angle between two walls' lines, 0 to 90 degrees. */
export function angleBetween(w: Seg, v: Seg): number {
  const a = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0])
  const b = Math.atan2(v.b[1] - v.a[1], v.b[0] - v.a[0])
  const d = Math.abs(((((a - b) * 180) / Math.PI) % 180) + 180) % 180
  return Math.min(d, 180 - d)
}

/** How long a stretch (m) of `w` runs beside `v`: `v` projected onto `w`'s line, overlapping it. */
function overlapAlong(w: Seg, v: Seg): number {
  const L = len(w)
  if (L < 1e-9) return 0
  const u: Vec2 = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L]
  const t = (p: Vec2) => (p[0] - w.a[0]) * u[0] + (p[1] - w.a[1]) * u[1]
  const lo = Math.max(0, Math.min(t(v.a), t(v.b)))
  const hi = Math.min(L, Math.max(t(v.a), t(v.b)))
  return hi - lo
}

/**
 * Two walls run side by side: about parallel, with a stretch of one alongside the other longer
 * than a corner's reach. Tiered walls do; walls meeting at a corner, or end to end, don't.
 */
export function sideBySide(w: Seg, v: Seg): boolean {
  return angleBetween(w, v) < PARALLEL_DEG && Math.min(overlapAlong(w, v), overlapAlong(v, w)) > JOIN_REACH
}

/** Where two walls' lines cross, or null for walls about parallel. */
function crossing(w: Seg, v: Seg): Vec2 | null {
  const d1: Vec2 = [w.b[0] - w.a[0], w.b[1] - w.a[1]]
  const d2: Vec2 = [v.b[0] - v.a[0], v.b[1] - v.a[1]]
  const den = d1[0] * d2[1] - d1[1] * d2[0]
  if (angleBetween(w, v) < 10 || Math.abs(den) < 1e-12) return null
  const t = ((v.a[0] - w.a[0]) * d2[1] - (v.a[1] - w.a[1]) * d2[0]) / den
  return [w.a[0] + d1[0] * t, w.a[1] + d1[1] * t]
}

/**
 * Two walls turning a corner whose ends stop short of it: they're well off parallel, and an end of
 * each is within CORNER_REACH of where their lines cross. The ends, and that corner.
 */
export function cornerGap(w: Seg, v: Seg): { wEnd: End; vEnd: End; at: Vec2 } | null {
  if (angleBetween(w, v) < CORNER_DEG) return null
  const x = crossing(w, v)
  if (!x) return null
  const wEnd: End = dist(w.a, x) <= dist(w.b, x) ? 'a' : 'b'
  const vEnd: End = dist(v.a, x) <= dist(v.b, x) ? 'a' : 'b'
  if (dist(w[wEnd], x) > CORNER_REACH || dist(v[vEnd], x) > CORNER_REACH) return null
  // The corner is past (or about at) each end, not back along the wall: a wall isn't cut short to join.
  const past = (s: Seg, e: End) => {
    const o = s[other(e)]
    return dist(o, x) >= dist(o, s[e]) - JOIN_REACH
  }
  return past(w, wEnd) && past(v, vEnd) ? { wEnd, vEnd, at: x } : null
}

/**
 * Two walls meet end to end or at a corner (or a T): an end of one is within JOIN_REACH of the
 * other, or both stop short of one corner (cornerGap) with nothing else at those ends, and they
 * don't run side by side. They're one structure there, however close they come. `all` is every
 * wall, to tell a free end from one another wall already meets.
 */
export function meetAtEnds(w: Seg, v: Seg, all: Seg[] = []): boolean {
  if (sideBySide(w, v)) return false
  if (Math.min(toSegment(w.a, v.a, v.b), toSegment(w.b, v.a, v.b), toSegment(v.a, w.a, w.b), toSegment(v.b, w.a, w.b)) <= JOIN_REACH) return true
  const c = cornerGap(w, v)
  if (!c) return false
  // A corner only between free ends: an end another wall already meets has its corner (a wall
  // beside a ring of walls isn't joined to the ring by where one of its sides would run on to).
  const free = (p: Vec2) => !all.some(u => u !== w && u !== v && toSegment(p, u.a, u.b) <= JOIN_REACH)
  return free(w[c.wEnd]) && free(v[c.vEnd])
}

/** The same kind of wall: built the same way (sleepers or block, by thickness). */
export const sameKind = (w: Pick<Wall, 'thickness'>, v: Pick<Wall, 'thickness'>) => Math.abs(w.thickness - v.thickness) < SAME_THICKNESS

/**
 * Whether two walls meeting at `wEnd` of `w` and `vEnd` of `v` hold back the same side of the
 * ground, taking which way each was drawn into account. A wall with no side set yet (an older
 * plan's, which follows the ground) can't disagree.
 */
export function sidesAgree(w: Pick<Wall, 'retain'>, wEnd: End, v: Pick<Wall, 'retain'>, vEnd: End): boolean {
  const hw = w.retain?.high
  const hv = v.retain?.high
  if (!hw || !hv) return true
  // One runs into the other (b to a, or a to b): drawn the same way round, so the same side.
  return wEnd !== vEnd ? hw === hv : hw !== hv
}

/** The closest pair of ends of two walls, and how far apart they are. */
export function nearestEnds(w: Seg, v: Seg): { wEnd: End; vEnd: End; gap: number } {
  let best = { wEnd: 'a' as End, vEnd: 'a' as End, gap: Infinity }
  for (const we of ['a', 'b'] as const)
    for (const ve of ['a', 'b'] as const) {
      const g = dist(w[we], v[ve])
      if (g < best.gap) best = { wEnd: we, vEnd: ve, gap: g }
    }
  return best
}

const retainingOf = (plan: Pick<Plan, 'walls'>) => plan.walls.filter(w => isRetaining(w) && len(w) > 1e-3)

/** The walls with an end on this corner (within SAME_END), and which end. */
function atCorner(walls: RW[], p: Vec2, but?: string): { w: RW; end: End }[] {
  const out: { w: RW; end: End }[] = []
  for (const w of walls) {
    if (w.id === but) continue
    if (dist(w.a, p) <= SAME_END) out.push({ w, end: 'a' })
    else if (dist(w.b, p) <= SAME_END) out.push({ w, end: 'b' })
  }
  return out
}

/**
 * The retaining walls as the walls a person sees: pieces that share a corner with exactly one other
 * piece, hold back the same side and are built the same way are one wall (a run), in order along
 * it. A corner three walls meet at (a T) keeps them apart. Each run lists its pieces' ids.
 */
export function retainingRuns(plan: Pick<Plan, 'walls'>): string[][] {
  const walls = retainingOf(plan)
  const link = new Map<string, Partial<Record<End, string>>>()
  for (const w of walls) {
    for (const end of ['a', 'b'] as const) {
      const at = atCorner(walls, w[end], w.id)
      if (at.length !== 1) continue
      const v = at[0]
      if (!sameKind(w, v.w) || !sidesAgree(w, end, v.w, v.end)) continue
      // A piece doubling straight back along the one before isn't a corner.
      if (angleBetween(w, v.w) < 1 && dist(w[other(end)], v.w[other(v.end)]) < Math.max(len(w), len(v.w))) continue
      link.set(w.id, { ...link.get(w.id), [end]: v.w.id })
    }
  }
  // Only links both pieces agree on.
  const linked = (id: string, to: string) => Object.values(link.get(to) ?? {}).includes(id)
  const next = (id: string, from: string | null): string | null => {
    const l = link.get(id) ?? {}
    for (const to of [l.a, l.b]) if (to && to !== from && linked(id, to)) return to
    return null
  }
  const seen = new Set<string>()
  const runs: string[][] = []
  const ends = walls.filter(w => {
    const l = link.get(w.id) ?? {}
    return [l.a, l.b].filter(to => to && linked(w.id, to)).length < 2
  })
  // Runs from a free end first, then any closed rings left.
  for (const start of [...ends, ...walls]) {
    if (seen.has(start.id)) continue
    const run: string[] = []
    let prev: string | null = null
    for (let id: string | null = start.id; id && !seen.has(id); ) {
      seen.add(id)
      run.push(id)
      const n: string | null = next(id, prev)
      prev = id
      id = n
    }
    runs.push(run)
  }
  return runs
}

/** Each retaining wall's run, by id. */
export function runsById(plan: Pick<Plan, 'walls'>): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const r of retainingRuns(plan)) for (const id of r) out.set(id, r)
  return out
}

/** An end of a wall is free: no other retaining wall has an end on that corner. */
function freeEnd(walls: RW[], w: RW, end: End): boolean {
  return atCorner(walls, w[end], w.id).length === 0
}

export interface JoinOffer {
  /** The other wall. */
  id: string
  end: End
  otherEnd: End
  gap: number
  /** Why they can't be one wall, or null when they can. */
  why: 'side' | 'kind' | null
}

/**
 * The walls the wall `id` touches at its ends without being joined to them: an end of each within
 * JOIN_REACH of the other's, or both stopping short of one corner (cornerGap), neither end on
 * another corner, not side by side. Each says why it
 * can't be joined when they hold back opposite sides or are built differently.
 */
export function joinOffers(plan: Pick<Plan, 'walls'>, id: string): JoinOffer[] {
  const walls = retainingOf(plan)
  const w = walls.find(x => x.id === id)
  if (!w) return []
  const out: JoinOffer[] = []
  for (const v of walls) {
    if (v.id === id || sideBySide(w, v)) continue
    const near = nearestEnds(w, v)
    const c = near.gap > JOIN_REACH ? cornerGap(w, v) : null
    const n = c ? { wEnd: c.wEnd, vEnd: c.vEnd, gap: dist(w[c.wEnd], v[c.vEnd]) } : near
    if (n.gap <= SAME_END || (n.gap > JOIN_REACH && !c)) continue
    if (!freeEnd(walls, w, n.wEnd) || !freeEnd(walls, v, n.vEnd)) continue
    if (c && !meetAtEnds(w, v, walls)) continue
    const why = !sameKind(w, v) ? 'kind' : !sidesAgree(w, n.wEnd, v, n.vEnd) ? 'side' : null
    out.push({ id: v.id, end: n.wEnd, otherEnd: n.vEnd, gap: n.gap, why })
  }
  return out.sort((p, q) => p.gap - q.gap)
}

const r3 = (p: Vec2): Vec2 => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]

/** Where two walls' ends meet once joined: where their lines cross when that's near both ends, else half way between. */
function cornerOf(w: Seg, wEnd: End, v: Seg, vEnd: End): Vec2 {
  const p = w[wEnd]
  const q = v[vEnd]
  const mid: Vec2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
  const x = crossing(w, v)
  return r3(x && dist(x, p) <= CORNER_REACH && dist(x, q) <= CORNER_REACH ? x : mid)
}

/**
 * The plan with two walls joined into one at the ends that touch: both ends moved onto the one
 * corner. Unchanged when they can't be (too far apart, holding back opposite sides, built
 * differently, or a piece would be squeezed to nothing).
 */
export function joinWalls(plan: Plan, id: string, otherId: string): Plan {
  const offer = joinOffers(plan, id).find(o => o.id === otherId && !o.why)
  if (!offer) return plan
  const w = plan.walls.find(x => x.id === id)!
  const v = plan.walls.find(x => x.id === otherId)!
  const c = cornerOf(w, offer.end, v, offer.otherEnd)
  if (dist(c, w[other(offer.end)]) < 0.05 || dist(c, v[other(offer.otherEnd)]) < 0.05) return plan
  return {
    ...plan,
    walls: plan.walls.map(x => (x.id === id ? { ...x, [offer.end]: c } : x.id === otherId ? { ...x, [offer.otherEnd]: c } : x)),
  }
}

/**
 * New walls (just drawn, or added from a suggestion) whose free end stops on or just short of the
 * free end of another wall are joined to it, where they hold back the same side and are built the
 * same way; where they don't, they're left as they are.
 */
export function joinNewWalls(plan: Plan, ids: string[]): Plan {
  let next = plan
  for (const id of ids) {
    for (let k = 0; k < 2; k++) {
      const offer = joinOffers(next, id).find(o => !o.why)
      if (!offer) break
      const after = joinWalls(next, id, offer.id)
      if (after === next) break
      next = after
    }
  }
  return next
}

/** What lies along what: `copy` lies along `of` for most of its length, as if drawn twice. */
export interface WallCopy {
  copy: string
  of: string
}

/** The share of `w`'s length within `near` of the wall `v`. */
function shareAlong(w: Seg, v: Seg, near: number): number {
  const L = len(w)
  const n = Math.max(2, Math.ceil(L / 0.1))
  let k = 0
  for (let i = 0; i <= n; i++) {
    const p: Vec2 = [w.a[0] + ((w.b[0] - w.a[0]) * i) / n, w.a[1] + ((w.b[1] - w.a[1]) * i) / n]
    if (toSegment(p, v.a, v.b) <= near) k++
  }
  return k / (n + 1)
}

/**
 * Retaining walls drawn twice: one lying along another, on the same line within COPY_NEAR for most
 * of its length. When each lies along the other, the one drawn later is the copy.
 */
export function wallCopies(plan: Pick<Plan, 'walls'>): WallCopy[] {
  const walls = retainingOf(plan)
  const out: WallCopy[] = []
  const taken = new Set<string>()
  for (let i = 0; i < walls.length; i++)
    for (let j = i + 1; j < walls.length; j++) {
      const w = walls[i]
      const v = walls[j]
      if (angleBetween(w, v) > 10) continue
      const wOnV = shareAlong(w, v, COPY_NEAR) >= COPY_SHARE
      const vOnW = shareAlong(v, w, COPY_NEAR) >= COPY_SHARE
      if (!wOnV && !vOnW) continue
      // A wall lying along a longer one is its copy; of two much the same length, the later.
      const wl = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
      const vl = Math.hypot(v.b[0] - v.a[0], v.b[1] - v.a[1])
      const copy = wOnV && vOnW ? (wl < vl * 0.95 ? w : v) : vOnW ? v : w
      const of = copy === v ? w : v
      if (taken.has(copy.id)) continue
      taken.add(copy.id)
      out.push({ copy: copy.id, of: of.id })
    }
  return out
}

/** The plan without one wall drawn twice: the copy goes, the wall it lies along stays. */
export function removeCopy(plan: Plan, copy: string): Plan {
  if (!plan.walls.some(w => w.id === copy)) return plan
  return { ...plan, walls: plan.walls.filter(w => w.id !== copy), openings: plan.openings.filter(o => o.wall !== copy) }
}
