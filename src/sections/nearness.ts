// Which of an elevation's shapes is painted over which. Each shape is a set of flat pieces, and what
// decides is how far away two shapes are where they cover the same part of the drawing: a roof's
// face is further away on average than the wall under it, yet its eave hangs in front of that wall.

import type { Pt } from './common'

/** A flat, convex piece of a shape: its corners on the drawing, and its distance from the viewer at (s, z) = a·s + b·z + c. */
export interface Piece {
  pts: Pt[]
  a: number
  b: number
  c: number
}

/** Twice the signed area of a ring, and its centroid (weighted by that). */
function ring(pts: Pt[]): { area2: number; s: number; z: number } {
  let area2 = 0
  let s = 0
  let z = 0
  const [os, oz] = pts[0]
  for (let i = 1; i + 1 < pts.length; i++) {
    const [ps, pz] = pts[i]
    const [qs, qz] = pts[i + 1]
    const x = (ps - os) * (qz - oz) - (pz - oz) * (qs - os)
    area2 += x
    s += (x * (os + ps + qs)) / 3
    z += (x * (oz + pz + qz)) / 3
  }
  return area2 ? { area2, s: s / area2, z: z / area2 } : { area2: 0, s: os, z: oz }
}

/** The part of convex ring `p` inside convex ring `q` (which runs anticlockwise). */
function overlap(p: Pt[], q: Pt[]): Pt[] {
  let out = p
  for (let i = 0; i < q.length && out.length; i++) {
    const a = q[i]
    const b = q[(i + 1) % q.length]
    const side = (x: Pt) => (b[0] - a[0]) * (x[1] - a[1]) - (b[1] - a[1]) * (x[0] - a[0])
    const next: Pt[] = []
    for (let k = 0; k < out.length; k++) {
      const u = out[k]
      const v = out[(k + 1) % out.length]
      const du = side(u)
      const dv = side(v)
      if (du >= 0) next.push(u)
      if (du > 0 !== dv > 0 && du !== dv && du !== 0 && dv !== 0) {
        const t = du / (du - dv)
        next.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t])
      }
    }
    out = next
  }
  return out
}

interface Bounds {
  s0: number
  s1: number
  z0: number
  z1: number
}

function boundsOf(pts: Pt[]): Bounds {
  const b = { s0: Infinity, s1: -Infinity, z0: Infinity, z1: -Infinity }
  for (const [s, z] of pts) {
    if (s < b.s0) b.s0 = s
    if (s > b.s1) b.s1 = s
    if (z < b.z0) b.z0 = z
    if (z > b.z1) b.z1 = z
  }
  return b
}

const apart = (p: Bounds, q: Bounds) => p.s1 <= q.s0 || q.s1 <= p.s0 || p.z1 <= q.z0 || q.z1 <= p.z0

/** Overlaps smaller than this (m²) don't decide anything. */
const SLIVER = 1e-4
/** Nor do shapes this close to each other (m): they keep the order they came in. */
const TOUCHING = 1e-4

/**
 * Items in the order to paint them, far to near. They come in with their pieces, in the order to
 * keep where nothing decides (by average distance); each pair that covers the same part of the
 * drawing is then put in the order it has there. Where three or more go round in a ring, the
 * first of them in that order goes down first.
 */
export function farToNear<T>(items: T[], pieces: (item: T) => Piece[]): T[] {
  const all = items.map(item => {
    const ps = pieces(item).flatMap(p => {
      if (p.pts.length < 3) return []
      const { area2 } = ring(p.pts)
      if (Math.abs(area2) < 1e-9) return []
      const pts = area2 > 0 ? p.pts : [...p.pts].reverse()
      return [{ ...p, pts, box: boundsOf(pts) }]
    })
    return { item, ps, box: boundsOf(ps.flatMap(p => p.pts)) }
  })
  const n = all.length
  /** For each item, the ones that must be painted after it, and how many must come before it. */
  const after: number[][] = all.map(() => [])
  const waits = new Array<number>(n).fill(0)
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (apart(all[i].box, all[j].box)) continue
      let area = 0
      let further = 0
      for (const p of all[i].ps)
        for (const q of all[j].ps) {
          if (apart(p.box, q.box)) continue
          const o = overlap(p.pts, q.pts)
          if (o.length < 3) continue
          const r = ring(o)
          area += r.area2 / 2
          // Both are flat, so the mean gap over the overlap is the gap at its middle.
          further += (r.area2 / 2) * ((p.a - q.a) * r.s + (p.b - q.b) * r.z + p.c - q.c)
        }
      if (area < SLIVER || Math.abs(further / area) < TOUCHING) continue
      const [first, then] = further > 0 ? [i, j] : [j, i]
      after[first].push(then)
      waits[then]++
    }
  const done = new Array<boolean>(n).fill(false)
  const out: T[] = []
  while (out.length < n) {
    let k = waits.findIndex((w, i) => !done[i] && w === 0)
    if (k < 0) k = done.indexOf(false)
    done[k] = true
    out.push(all[k].item)
    for (const j of after[k]) waits[j]--
  }
  return out
}
