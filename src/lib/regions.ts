// Outlines of a region made from other outlines: what's left of one floor once the storey over
// part of it is taken away, or a ring cut in two. Every edge is split where another edge crosses
// or touches it, and each piece that has the region on one side and not the other is part of an
// outline. That copes with the edges two outlines share, which is where floors usually meet.

import { pointInPolygon, signedArea, type Vec2 } from './geom'

/** Points closer than this (m) are one point. */
const SAME = 1e-6

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0]
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]

/** Whether p is inside any of the rings. */
export const inAny = (rings: Vec2[][], p: Vec2) => rings.some(r => pointInPolygon(p[0], p[1], r))

/** Twice the area over the perimeter: about how wide a ring is, small for a sliver. */
export function meanWidth(ring: Vec2[]): number {
  let per = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    per += Math.hypot(b[0] - a[0], b[1] - a[1])
  }
  return per > 0 ? (2 * Math.abs(signedArea(ring))) / per : 0
}

/**
 * The rings with every corner within `tol` of a corner or an edge of `onto` moved onto it, so an
 * upper floor drawn a few millimetres off the walls below shares their lines exactly.
 */
export function snapRings(rings: Vec2[][], onto: Vec2[][], tol: number): Vec2[][] {
  const corners = onto.flat()
  const edges = onto.flatMap(r => r.map((p, i) => [p, r[(i + 1) % r.length]] as [Vec2, Vec2]))
  const snap = (p: Vec2): Vec2 => {
    let best: Vec2 = p
    let bestD = tol
    for (const c of corners) {
      const d = Math.hypot(c[0] - p[0], c[1] - p[1])
      if (d <= bestD) {
        best = c
        bestD = d
      }
    }
    if (best !== p) return [best[0], best[1]]
    for (const [a, b] of edges) {
      const ab = sub(b, a)
      const len2 = dot(ab, ab)
      if (len2 <= 0) continue
      const t = dot(sub(p, a), ab) / len2
      if (t <= 0 || t >= 1) continue
      const q: Vec2 = [a[0] + ab[0] * t, a[1] + ab[1] * t]
      const d = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (d <= bestD) {
        best = q
        bestD = d
      }
    }
    return [best[0], best[1]]
  }
  return rings.map(r => r.map(snap))
}

/**
 * The outlines of the region `inside` says is in, traced along the edges of `rings` and any
 * `cuts` (lines that cut the region apart): counter-clockwise outer rings and clockwise holes.
 * `inside` must agree with the rings: its answer may change only across one of their edges.
 */
export function regionRings(rings: Vec2[][], inside: (p: Vec2) => boolean, cuts: [Vec2, Vec2][] = []): Vec2[][] {
  const segs: [Vec2, Vec2][] = [...rings.flatMap(r => r.map((p, i) => [p, r[(i + 1) % r.length]] as [Vec2, Vec2])), ...cuts].filter(
    ([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > SAME,
  )
  // Where along each edge another one crosses, touches or runs along it.
  const cutsAt = segs.map(() => [0, 1])
  for (let i = 0; i < segs.length; i++) {
    const [a, b] = segs[i]
    const d = sub(b, a)
    const len = Math.hypot(d[0], d[1])
    for (let j = 0; j < segs.length; j++) {
      if (i === j) continue
      const [c, e] = segs[j]
      const f = sub(e, c)
      const den = cross(d, f)
      if (Math.abs(den) > 1e-12 * len * Math.hypot(f[0], f[1])) {
        const t = cross(sub(c, a), f) / den
        const u = cross(sub(c, a), d) / den
        const tolT = SAME / len
        const tolU = SAME / Math.hypot(f[0], f[1])
        if (t > tolT && t < 1 - tolT && u >= -tolU && u <= 1 + tolU) cutsAt[i].push(t)
      } else {
        // Parallel: where it runs along this one, its ends cut this one.
        for (const p of [c, e]) {
          const off = Math.abs(cross(d, sub(p, a))) / len
          if (off > SAME) continue
          const t = dot(sub(p, a), d) / (len * len)
          if (t > SAME / len && t < 1 - SAME / len) cutsAt[i].push(t)
        }
      }
    }
  }
  // One id per point, so pieces join exactly.
  const pts: Vec2[] = []
  const idOf = (p: Vec2): number => {
    for (let k = 0; k < pts.length; k++) if (Math.abs(pts[k][0] - p[0]) <= SAME && Math.abs(pts[k][1] - p[1]) <= SAME) return k
    pts.push(p)
    return pts.length - 1
  }
  const pieces = new Map<string, [number, number]>()
  segs.forEach(([a, b], i) => {
    const ts = [...new Set(cutsAt[i])].sort((x, y) => x - y)
    const at = (t: number): Vec2 => (t === 0 ? a : t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    let prev = idOf(at(ts[0]))
    for (let k = 1; k < ts.length; k++) {
      const next = idOf(at(ts[k]))
      if (next !== prev) pieces.set(prev < next ? `${prev},${next}` : `${next},${prev}`, [prev, next])
      prev = next
    }
  })
  // Keep the pieces with the region on one side only, turned so it's on their left.
  const out = new Map<number, [number, number][]>()
  const all: [number, number][] = []
  for (const [p, q] of pieces.values()) {
    const a = pts[p]
    const b = pts[q]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const e = Math.min(1e-3, len / 4)
    const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const n: Vec2 = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]
    const left = inside([m[0] + n[0] * e, m[1] + n[1] * e])
    const right = inside([m[0] - n[0] * e, m[1] - n[1] * e])
    if (left === right) continue
    const edge: [number, number] = left ? [p, q] : [q, p]
    all.push(edge)
    out.set(edge[0], [...(out.get(edge[0]) ?? []), edge])
  }
  // Walk them into rings. Where rings touch at a corner, turn as far left as possible, which
  // keeps each ring to itself.
  const used = new Set<[number, number]>()
  const rings2: Vec2[][] = []
  for (const first of all) {
    if (used.has(first)) continue
    const ring: number[] = []
    let cur = first
    let ok = false
    for (let guard = 0; guard <= all.length; guard++) {
      used.add(cur)
      ring.push(cur[0])
      const din = sub(pts[cur[1]], pts[cur[0]])
      const options = (out.get(cur[1]) ?? []).filter(e => e === first || !used.has(e))
      if (!options.length) break
      const turn = (e: [number, number]) => {
        const dout = sub(pts[e[1]], pts[e[0]])
        return Math.atan2(cross(din, dout), dot(din, dout))
      }
      const next = options.reduce((x, y) => (turn(y) > turn(x) ? y : x))
      if (next === first) {
        ok = true
        break
      }
      cur = next
    }
    if (ok && ring.length >= 3) rings2.push(ring.map(k => [pts[k][0], pts[k][1]] as Vec2))
  }
  return rings2.filter(r => Math.abs(signedArea(r)) > SAME)
}
