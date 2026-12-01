// unionArea was made faster (it skips edge pairs and polygons that can't matter). The numbers it
// gives must not move at all, so this keeps the earlier, slower version and checks that the two
// agree to the last bit on the shapes the app feeds it: a tree's root zone (a many-sided circle),
// house and slab outlines, and the rows of grid strips where the ground is cut or filled.

import { describe, expect, it } from 'vitest'
import { unionArea, type Vec2 } from '../geom'

/** The version before the speed-up, kept word for word. */
function unionAreaBefore(polys: Vec2[][]): number {
  const edges: { a: Vec2; b: Vec2; poly: number }[] = []
  polys.forEach((p, k) => {
    if (p.length < 3) return
    for (let i = 0; i < p.length; i++) edges.push({ a: p[i], b: p[(i + 1) % p.length], poly: k })
  })
  const xs = edges.map(e => e.a[0])
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const { a: p, b: p2 } = edges[i]
      const { a: q, b: q2 } = edges[j]
      const r: Vec2 = [p2[0] - p[0], p2[1] - p[1]]
      const s: Vec2 = [q2[0] - q[0], q2[1] - q[1]]
      const den = r[0] * s[1] - r[1] * s[0]
      if (Math.abs(den) < 1e-12) continue
      const t = ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / den
      const u = ((q[0] - p[0]) * r[1] - (q[1] - p[1]) * r[0]) / den
      if (t > 0 && t < 1 && u > 0 && u < 1) xs.push(p[0] + t * r[0])
    }
  }
  xs.sort((a, b) => a - b)
  let area = 0
  for (let i = 0; i + 1 < xs.length; i++) {
    const w = xs[i + 1] - xs[i]
    if (w < 1e-12) continue
    const x = (xs[i] + xs[i + 1]) / 2
    const spans: [number, number][] = []
    for (let k = 0; k < polys.length; k++) {
      const ys: number[] = []
      for (const e of edges) {
        if (e.poly !== k || e.a[0] < x === e.b[0] < x) continue
        ys.push(e.a[1] + ((x - e.a[0]) / (e.b[0] - e.a[0])) * (e.b[1] - e.a[1]))
      }
      ys.sort((a, b) => a - b)
      for (let j = 0; j + 1 < ys.length; j += 2) spans.push([ys[j], ys[j + 1]])
    }
    spans.sort((a, b) => a[0] - b[0])
    let covered = 0
    let cur: [number, number] | null = null
    for (const [y0, y1] of spans) {
      if (cur && y0 <= cur[1]) cur[1] = Math.max(cur[1], y1)
      else {
        if (cur) covered += cur[1] - cur[0]
        cur = [y0, y1]
      }
    }
    if (cur) covered += cur[1] - cur[0]
    area += covered * w
  }
  return area
}

/** A repeatable stream of numbers in 0..1. */
function stream(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const circle = (at: Vec2, r: number, n: number): Vec2[] => Array.from({ length: n }, (_, i) => [at[0] + r * Math.cos((2 * Math.PI * i) / n), at[1] + r * Math.sin((2 * Math.PI * i) / n)] as Vec2)
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]
const turned = (poly: Vec2[], deg: number): Vec2[] => {
  const a = (deg * Math.PI) / 180
  return poly.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] as Vec2)
}

/** Rows of grid cells run together into strips, as the cut and fill near a tree is handed over. */
function strips(rnd: () => number, cell: number, cols: number, rows: number): Vec2[][] {
  const out: Vec2[][] = []
  for (let j = 0; j < rows; j++) {
    let i = 0
    while (i < cols) {
      if (rnd() < 0.45) {
        i++
        continue
      }
      const len = 1 + Math.floor(rnd() * 9)
      out.push(rect(i * cell - 4, j * cell - 4, Math.min(cols, i + len) * cell - 4, (j + 1) * cell - 4))
      i += len + 1
    }
  }
  return out
}

describe('unionArea after the speed-up', () => {
  it('gives the same number, to the last bit, as before', () => {
    const rnd = stream(20261201)
    let cases = 0
    for (let c = 0; c < 60; c++) {
      const polys: Vec2[][] = []
      if (rnd() < 0.8) polys.push(circle([rnd() * 2 - 1, rnd() * 2 - 1], 1 + rnd() * 7, 96))
      const houses = Math.floor(rnd() * 4)
      for (let h = 0; h < houses; h++) {
        const x = rnd() * 10 - 6
        const y = rnd() * 10 - 6
        polys.push(turned(rect(x, y, x + 1 + rnd() * 9, y + 1 + rnd() * 9), rnd() < 0.5 ? 0 : -10.3))
      }
      if (rnd() < 0.7) polys.push(...strips(rnd, 0.25, 12 + Math.floor(rnd() * 24), 6 + Math.floor(rnd() * 22)))
      // The odd shapes too: touching rectangles, one drawn twice, a sliver, a line with no area.
      if (rnd() < 0.3) polys.push(rect(0, 0, 2, 2), rect(2, 0, 4, 2), rect(0, 0, 2, 2), rect(1, 1, 1 + 1e-7, 3))
      if (rnd() < 0.2)
        polys.push([
          [0, 0],
          [3, 3],
        ])
      const now = unionArea(polys)
      const before = unionAreaBefore(polys)
      expect(Object.is(now, before), `case ${c}: ${now} vs ${before}`).toBe(true)
      cases++
    }
    expect(cases).toBe(60)
  })

  it('still gets the simple answers right', () => {
    expect(unionArea([])).toBe(0)
    expect(unionArea([rect(0, 0, 2, 3)])).toBeCloseTo(6, 12)
    expect(unionArea([rect(0, 0, 2, 2), rect(1, 1, 3, 3)])).toBeCloseTo(7, 12)
    expect(unionArea([rect(0, 0, 2, 2), rect(5, 5, 6, 6)])).toBeCloseTo(5, 12)
  })

  it('takes a tree zone over a few hundred cut and fill strips in a few milliseconds', () => {
    const rnd = stream(7)
    const polys = [circle([0, 0], 8.4, 96), ...strips(rnd, 0.25, 68, 68)]
    expect(polys.length).toBeGreaterThan(300)
    const t0 = performance.now()
    const now = unionArea(polys)
    const took = performance.now() - t0
    expect(now).toBeGreaterThan(0)
    // The earlier version takes seconds here; this leaves room for a slow test machine.
    expect(took).toBeLessThan(1500)
  })
})
