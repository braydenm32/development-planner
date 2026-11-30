// Reading a house's outline off a builder's floor plan PDF. Plans from CAD rarely hold the
// outline as one shape: walls are pairs of heavy lines (or solid fills) broken by doors and
// windows, with furniture, hatching, trees and the title block all round them. So the heavy
// line work is laid on a grid of 50 mm cells, gaps up to a doorway or two are closed over (a
// "closing": grow the walls, fill what the outside can't reach, shrink back), and the largest
// house-sized shape left is traced round and squared up to the drawing's own walls.
//
// Everything is in page points (y up) except where it says metres. A few readings with
// different line weights and gap sizes are offered, best first, since no one rule suits
// every drafter: the person picks one or traces the corners.

import { pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import type { VectorPage, VPath } from '../site/pdfVector'

export interface OutlineReading {
  /** Corners in page points, anticlockwise. */
  pts: Vec2[]
  /** Its area on the ground (m²). */
  area: number
  /** How it was read, in a few words: "heavy lines, gaps to 1.2 m". */
  how: string
}

/** Grid cell on the ground (m). */
const CELL = 0.05
/** A house's outline is at least this big, and at most (m²). */
const MIN_AREA = 25
const MAX_AREA = 2500
/** Closing gaps up to twice these (m): a door, then a run of sliding doors. */
const REACHES = [0.6, 1.2, 2]

const luminance = (hex: string | null) => {
  if (!hex || hex.length < 7) return 1
  const n = parseInt(hex.slice(1, 7), 16)
  return (0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255
}

function bbox(pts: Vec2[]) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of pts) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY }
}

/**
 * The stroke widths that draw walls on this page: the heaviest widths that are used for a fair
 * length of line, heaviest first. Title blocks and borders aside, walls are the heaviest lines
 * on a floor plan.
 */
export function wallWeights(page: VectorPage): number[] {
  const byWidth = new Map<number, number>()
  for (const p of page.paths) {
    if (!p.stroke || luminance(p.stroke) > 0.6 || p.dash.length) continue
    const w = Math.round(p.width * 50) / 50
    let L = 0
    for (let i = 1; i < p.pts.length; i++) L += Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1])
    byWidth.set(w, (byWidth.get(w) ?? 0) + L)
  }
  const total = [...byWidth.values()].reduce((t, v) => t + v, 0)
  // A width drawn for less than 1% of the line work is a symbol or a border, not walls.
  return [...byWidth.entries()]
    .filter(([w, L]) => w > 0 && L > total * 0.01)
    .map(([w]) => w)
    .sort((a, b) => b - a)
}

/** A long straight stroke across most of the page: a border or title block rule. */
const isBorder = (p: VPath, page: VectorPage) => {
  const b = bbox(p.pts)
  return b.w > page.width * 0.6 || b.h > page.height * 0.6
}

/**
 * Strokes that are dashes of a dashed line drawn as separate pieces (a boundary, a roof line
 * over): four or more short straight pieces of one style on one line, much the same length.
 * Walls broken by windows are pieces on a line too, but of all different lengths.
 */
export function dashPieces(paths: VPath[], mpp: number): Set<VPath> {
  const maxLen = 1.5 / mpp
  const lines = new Map<string, { p: VPath; len: number }[]>()
  for (const p of paths) {
    if (!p.stroke || p.curved || p.closed || p.pts.length !== 2) continue
    const [a, b] = p.pts
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len > maxLen || len < 1e-6) continue
    let ang = Math.atan2(b[1] - a[1], b[0] - a[0])
    if (ang < 0) ang += Math.PI
    if (ang >= Math.PI - 1e-6) ang -= Math.PI
    const off = ((a[0] + b[0]) / 2) * -Math.sin(ang) + ((a[1] + b[1]) / 2) * Math.cos(ang)
    const k = `${p.stroke}|${p.width.toFixed(2)}|${Math.round(ang / 0.01)}|${Math.round(off / 0.5)}`
    const l = lines.get(k)
    if (l) l.push({ p, len })
    else lines.set(k, [{ p, len }])
  }
  const out = new Set<VPath>()
  for (const list of lines.values()) {
    // Dots of a dash-dot line aside, the dashes are all one length.
    const dashes = list.filter(x => x.len >= 0.1 / mpp)
    if (dashes.length < 4) continue
    const mean = dashes.reduce((t, x) => t + x.len, 0) / dashes.length
    const sd = Math.sqrt(dashes.reduce((t, x) => t + (x.len - mean) ** 2, 0) / dashes.length)
    if (sd < mean * 0.2) for (const x of list) out.add(x.p)
  }
  return out
}

/** The line work that can be walls: strokes at least `minWidth` points and dark solid fills shaped like wall pieces. */
export function wallPaths(page: VectorPage, minWidth: number, mpp: number, dashes = dashPieces(page.paths, mpp), dark = 0.6): VPath[] {
  const out: VPath[] = []
  for (const p of page.paths) {
    if (p.pts.length < 2 || isBorder(p, page) || dashes.has(p)) continue
    if (p.stroke && !p.dash.length && luminance(p.stroke) <= dark && p.width >= minWidth - 1e-6) {
      // Dots (a dash-dot line's, a post) aren't walls.
      const b = bbox(p.pts)
      if (Math.max(b.w, b.h) * mpp < 0.05) continue
      out.push(p)
      continue
    }
    if (p.fill && !p.stroke && !p.curved && p.pts.length >= 3 && luminance(p.fill) <= 0.5) {
      // A solid wall piece: at least 0.4 m long and under 0.6 m thick. Letters drawn as shapes are smaller.
      const b = bbox(p.pts)
      const long = Math.max(b.w, b.h) * mpp
      const thick = Math.min(b.w, b.h) * mpp
      if (long >= 0.4 && thick <= 0.6) out.push(p)
    }
  }
  return out
}

/**
 * Walls drawn as two lines a wall's thickness apart: each straight dark stroke that has another
 * running alongside it 80 to 400 mm away on one side only (hatching and tiles have them on both
 * sides), as the solid strip between the two. Reads walls whatever weight the drafter gave them.
 */
export function wallPairs(paths: VPath[], mpp: number, dashes: Set<VPath>): VPath[] {
  type Seg = { a: Vec2; b: Vec2; len: number; d: Vec2; n: Vec2; off: number; s0: number; s1: number }
  const segs: Seg[] = []
  const minLen = 0.3 / mpp
  for (const p of paths) {
    if (!p.stroke || p.curved || p.dash.length || dashes.has(p) || luminance(p.stroke) > 0.35) continue
    for (let k = 1; k < p.pts.length; k++) {
      const a = p.pts[k - 1]
      const b = p.pts[k]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (len < minLen) continue
      let d: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
      // One way round for every direction, so parallels compare.
      if (d[0] < -1e-9 || (Math.abs(d[0]) <= 1e-9 && d[1] < 0)) d = [-d[0], -d[1]]
      const n: Vec2 = [-d[1], d[0]]
      const sa = a[0] * d[0] + a[1] * d[1]
      const sb = b[0] * d[0] + b[1] * d[1]
      segs.push({ a, b, len, d, n, off: a[0] * n[0] + a[1] * n[1], s0: Math.min(sa, sb), s1: Math.max(sa, sb) })
    }
  }
  const lo = 0.08 / mpp
  const hi = 0.4 / mpp
  // Bin by middle so each looks only at its neighbours.
  const bin = hi * 2
  const grid = new Map<string, number[]>()
  const key = (x: number, y: number) => `${Math.floor(x / bin)},${Math.floor(y / bin)}`
  segs.forEach((s, i) => {
    const steps = Math.max(1, Math.ceil(s.len / bin))
    const seen = new Set<string>()
    for (let k = 0; k <= steps; k++) {
      const kk = key(s.a[0] + ((s.b[0] - s.a[0]) * k) / steps, s.a[1] + ((s.b[1] - s.a[1]) * k) / steps)
      if (seen.has(kk)) continue
      seen.add(kk)
      const l = grid.get(kk)
      if (l) l.push(i)
      else grid.set(kk, [i])
    }
  })
  const strips: Strip[] = []
  segs.forEach((s, i) => {
    const near = new Set<number>()
    const steps = Math.max(1, Math.ceil(s.len / bin))
    for (let k = 0; k <= steps; k++) {
      const x = s.a[0] + ((s.b[0] - s.a[0]) * k) / steps
      const y = s.a[1] + ((s.b[1] - s.a[1]) * k) / steps
      const bi = Math.floor(x / bin)
      const bj = Math.floor(y / bin)
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const j of grid.get(`${bi + di},${bj + dj}`) ?? []) if (j !== i) near.add(j)
    }
    let left: { t: Seg; gap: number } | null = null
    let right = false
    for (const j of near) {
      const t = segs[j]
      if (Math.abs(s.d[0] * t.d[1] - s.d[1] * t.d[0]) > 0.035) continue
      const gap = t.off - s.off
      const overlap = Math.min(s.s1, t.s1) - Math.max(s.s0, t.s0)
      if (overlap < Math.min(s.len, t.len) * 0.5 || Math.abs(gap) > hi) continue
      if (Math.abs(gap) < lo) {
        if (Math.abs(gap) > lo * 0.3) right = right || gap < 0
        continue
      }
      if (gap > 0) {
        if (!left || gap < left.gap) left = { t, gap }
      } else right = true
    }
    if (!left || right) return
    strips.push({ d: s.d, n: s.n, off: s.off, gap: left.gap, s0: Math.max(s.s0, left.t.s0), s1: Math.min(s.s1, left.t.s1) })
  })
  // A wall carries on past a window or a door on the same line: strips on one line, with a gap
  // of up to BRIDGE between them, are joined.
  const bridge = BRIDGE / mpp
  const lines = new Map<string, Strip[]>()
  const q = 0.04 / mpp
  for (const st of strips) {
    const k = `${Math.round(Math.atan2(st.d[1], st.d[0]) / 0.02)}|${Math.round(st.off / q)}|${Math.round(st.gap / q)}`
    const l = lines.get(k)
    if (l) l.push(st)
    else lines.set(k, [st])
  }
  const joined: Strip[] = []
  for (const list of lines.values()) {
    list.sort((a, b) => a.s0 - b.s0)
    let cur = { ...list[0] }
    for (const st of list.slice(1)) {
      if (st.s0 - cur.s1 <= bridge) cur.s1 = Math.max(cur.s1, st.s1)
      else {
        joined.push(cur)
        cur = { ...st }
      }
    }
    joined.push(cur)
  }
  // A strip shorter than a short wall is a label's box or a pillow.
  return joined.filter(st => st.s1 - st.s0 >= 0.6 / mpp).map(st => {
    const at = (sv: number, off: number): Vec2 => [st.d[0] * sv + st.n[0] * off, st.d[1] * sv + st.n[1] * off]
    return { pts: [at(st.s0, st.off), at(st.s1, st.off), at(st.s1, st.off + st.gap), at(st.s0, st.off + st.gap)], closed: true, stroke: null, fill: '#000000', width: 0, dash: [], curved: false }
  })
}

/** The widest window or run of sliding doors a wall is carried across (m). */
const BRIDGE = 5.5

interface Strip {
  d: Vec2
  n: Vec2
  off: number
  gap: number
  s0: number
  s1: number
}

/** A grid over the page, one byte a cell. */
interface Grid {
  nx: number
  ny: number
  /** Points per cell. */
  c: number
  v: Uint8Array
}

function rasterise(page: VectorPage, paths: VPath[], c: number): Grid {
  const nx = Math.ceil(page.width / c) + 2
  const ny = Math.ceil(page.height / c) + 2
  const v = new Uint8Array(nx * ny)
  const set = (i: number, j: number) => {
    if (i >= 0 && j >= 0 && i < nx && j < ny) v[j * nx + i] = 1
  }
  const segment = (a: Vec2, b: Vec2, half: number) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.max(1, Math.ceil(L / (c * 0.5)))
    const r = Math.max(0, Math.floor(half / c))
    for (let k = 0; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n
      const y = a[1] + ((b[1] - a[1]) * k) / n
      const i0 = Math.floor(x / c)
      const j0 = Math.floor(y / c)
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) set(i0 + di, j0 + dj)
    }
  }
  for (const p of paths) {
    if (p.fill && !p.stroke) {
      fillPolygon(p.pts, c, nx, ny, v)
      continue
    }
    const half = p.width / 2
    for (let k = 1; k < p.pts.length; k++) segment(p.pts[k - 1], p.pts[k], half)
    if (p.closed && p.pts.length > 2) segment(p.pts[p.pts.length - 1], p.pts[0], half)
  }
  return { nx, ny, c, v }
}

/** Fill the cells whose middles are inside a polygon, by scanlines; its edges too. */
function fillPolygon(pts: Vec2[], c: number, nx: number, ny: number, v: Uint8Array) {
  const b = bbox(pts)
  const j0 = Math.max(0, Math.floor(b.minY / c))
  const j1 = Math.min(ny - 1, Math.ceil(b.maxY / c))
  for (let j = j0; j <= j1; j++) {
    const y = (j + 0.5) * c
    const xs: number[] = []
    for (let k = 0, m = pts.length - 1; k < pts.length; m = k++) {
      const [x1, y1] = pts[m]
      const [x2, y2] = pts[k]
      if (y1 > y !== y2 > y) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1))
    }
    xs.sort((p, q) => p - q)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.floor(xs[k] / c))
      const i1 = Math.min(nx - 1, Math.floor(xs[k + 1] / c))
      for (let i = i0; i <= i1; i++) v[j * nx + i] = 1
    }
  }
  // Thin pieces can fall between cell middles: their edges count too.
  for (let k = 0, m = pts.length - 1; k < pts.length; m = k++) {
    const a = pts[m]
    const q = pts[k]
    const n = Math.max(1, Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / (c * 0.5)))
    for (let s = 0; s <= n; s++) {
      const i = Math.floor((a[0] + ((q[0] - a[0]) * s) / n) / c)
      const jj = Math.floor((a[1] + ((q[1] - a[1]) * s) / n) / c)
      if (i >= 0 && jj >= 0 && i < nx && jj < ny) v[jj * nx + i] = 1
    }
  }
}

/** Squared distance (in cells) from each cell to the nearest set cell: the exact transform, a row then a column at a time. */
export function distanceSq(g: { nx: number; ny: number; v: Uint8Array }): Float64Array {
  const { nx, ny, v } = g
  const INF = 1e12
  const d = new Float64Array(nx * ny)
  for (let k = 0; k < d.length; k++) d[k] = v[k] ? 0 : INF
  const n = Math.max(nx, ny)
  const f = new Float64Array(n)
  const out = new Float64Array(n)
  const z = new Float64Array(n + 1)
  const loc = new Int32Array(n)
  const pass = (len: number) => {
    // Felzenszwalb and Huttenlocher's lower envelope of parabolas.
    let k = 0
    loc[0] = 0
    z[0] = -Infinity
    z[1] = Infinity
    for (let q = 1; q < len; q++) {
      if (f[q] >= INF) continue
      if (f[loc[k]] >= INF) {
        loc[k] = q
        continue
      }
      let s = (f[q] + q * q - (f[loc[k]] + loc[k] * loc[k])) / (2 * q - 2 * loc[k])
      while (s <= z[k]) {
        k--
        s = (f[q] + q * q - (f[loc[k]] + loc[k] * loc[k])) / (2 * q - 2 * loc[k])
      }
      k++
      loc[k] = q
      z[k] = s
      z[k + 1] = Infinity
    }
    if (f[loc[0]] >= INF) {
      for (let q = 0; q < len; q++) out[q] = INF
      return
    }
    k = 0
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++
      out[q] = (q - loc[k]) * (q - loc[k]) + f[loc[k]]
    }
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) f[j] = d[j * nx + i]
    pass(ny)
    for (let j = 0; j < ny; j++) d[j * nx + i] = out[j]
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) f[i] = d[j * nx + i]
    pass(nx)
    for (let i = 0; i < nx; i++) d[j * nx + i] = out[i]
  }
  return d
}

/** Cells reached from the grid's edge through cells where `open` is set. */
function floodFromEdge(nx: number, ny: number, open: (k: number) => boolean): Uint8Array {
  const seen = new Uint8Array(nx * ny)
  const stack: number[] = []
  const push = (k: number) => {
    if (!seen[k] && open(k)) {
      seen[k] = 1
      stack.push(k)
    }
  }
  for (let i = 0; i < nx; i++) {
    push(i)
    push((ny - 1) * nx + i)
  }
  for (let j = 0; j < ny; j++) {
    push(j * nx)
    push(j * nx + nx - 1)
  }
  while (stack.length) {
    const k = stack.pop()!
    const i = k % nx
    if (i > 0) push(k - 1)
    if (i < nx - 1) push(k + 1)
    if (k >= nx) push(k - nx)
    if (k < nx * (ny - 1)) push(k + nx)
  }
  return seen
}

/** The shapes the walls close round, with gaps up to 2 × `reach` cells bridged: 1 inside, 0 outside. */
export function closedShapes(g: Grid, reach: number): Uint8Array {
  const r2 = reach * reach
  const toWall = distanceSq(g)
  const outside = floodFromEdge(g.nx, g.ny, k => toWall[k] > r2)
  // Shrink back: what is within `reach` of the outside is outside again.
  const toOutside = distanceSq({ nx: g.nx, ny: g.ny, v: outside })
  const inside = new Uint8Array(g.nx * g.ny)
  for (let k = 0; k < inside.length; k++) inside[k] = toOutside[k] > r2 ? 1 : 0
  return inside
}

/** Each connected shape's cells (4-connected), largest first. */
function components(nx: number, ny: number, v: Uint8Array): { cells: number[]; edge: boolean }[] {
  const label = new Int32Array(nx * ny).fill(-1)
  const out: { cells: number[]; edge: boolean }[] = []
  for (let s = 0; s < v.length; s++) {
    if (!v[s] || label[s] >= 0) continue
    const id = out.length
    const cells: number[] = []
    let edge = false
    const stack = [s]
    label[s] = id
    while (stack.length) {
      const k = stack.pop()!
      cells.push(k)
      const i = k % nx
      const j = (k - i) / nx
      if (i <= 1 || j <= 1 || i >= nx - 2 || j >= ny - 2) edge = true
      for (const n of [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, j > 0 ? k - nx : -1, j < ny - 1 ? k + nx : -1]) {
        if (n >= 0 && v[n] && label[n] < 0) {
          label[n] = id
          stack.push(n)
        }
      }
    }
    out.push({ cells, edge })
  }
  return out.sort((a, b) => b.cells.length - a.cells.length)
}

/** The outer boundary of a set of cells, as a ring of cell corners (in cells), anticlockwise. */
export function traceOuter(nx: number, ny: number, cells: number[]): Vec2[] {
  const inSet = new Uint8Array(nx * ny)
  for (const k of cells) inSet[k] = 1
  const on = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && inSet[j * nx + i] === 1
  // Directed edges with the shape on their left, keyed by their start corner.
  const W = nx + 1
  const next = new Map<number, number[]>()
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    const k = y0 * W + x0
    const l = next.get(k)
    const t = y1 * W + x1
    if (l) l.push(t)
    else next.set(k, [t])
  }
  for (const k of cells) {
    const i = k % nx
    const j = (k - i) / nx
    if (!on(i, j - 1)) add(i, j, i + 1, j)
    if (!on(i + 1, j)) add(i + 1, j, i + 1, j + 1)
    if (!on(i, j + 1)) add(i + 1, j + 1, i, j + 1)
    if (!on(i - 1, j)) add(i, j + 1, i, j)
  }
  const loops: Vec2[][] = []
  const pt = (k: number): Vec2 => [k % W, Math.floor(k / W)]
  for (const [start, list] of next) {
    while (list.length) {
      const ring: Vec2[] = []
      let from = start
      let to = list.pop()!
      ring.push(pt(from))
      for (let guard = 0; guard < 4 * cells.length + 8; guard++) {
        if (to === start) break
        ring.push(pt(to))
        const outs = next.get(to)
        if (!outs || !outs.length) break
        // At a corner two shapes touch, turn left: keeps loops simple.
        let pick = 0
        if (outs.length > 1) {
          const d: Vec2 = [pt(to)[0] - pt(from)[0], pt(to)[1] - pt(from)[1]]
          pick = outs.findIndex(o => {
            const e: Vec2 = [pt(o)[0] - pt(to)[0], pt(o)[1] - pt(to)[1]]
            return d[0] * e[1] - d[1] * e[0] > 0
          })
          if (pick < 0) pick = 0
        }
        from = to
        to = outs.splice(pick, 1)[0]
      }
      if (ring.length >= 4) loops.push(ring)
    }
  }
  let best: Vec2[] = []
  let bestA = 0
  for (const l of loops) {
    const a = signedArea(l)
    if (a > bestA) {
      bestA = a
      best = l
    }
  }
  return best
}

/** Douglas–Peucker on a closed ring. */
export function simplifyRing(pts: Vec2[], tol: number): Vec2[] {
  if (pts.length <= 4) return pts
  // Split at the two corners furthest apart, then simplify each half as a line.
  let far = 0
  let fd = -1
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1])
    if (d > fd) {
      fd = d
      far = i
    }
  }
  const line = (seq: Vec2[]): Vec2[] => {
    if (seq.length <= 2) return seq
    const a = seq[0]
    const b = seq[seq.length - 1]
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    let worst = 0
    let wi = -1
    for (let i = 1; i < seq.length - 1; i++) {
      const d = Math.abs((b[0] - a[0]) * (a[1] - seq[i][1]) - (a[0] - seq[i][0]) * (b[1] - a[1])) / L
      if (d > worst) {
        worst = d
        wi = i
      }
    }
    if (worst <= tol) return [a, b]
    return [...line(seq.slice(0, wi + 1)).slice(0, -1), ...line(seq.slice(wi))]
  }
  const first = line([...pts.slice(0, far + 1)])
  const second = line([...pts.slice(far), pts[0]])
  return [...first.slice(0, -1), ...second.slice(0, -1)]
}

/** The drawing's main direction (radians, about 0 to π/2): the way most heavy line work runs, give or take a quarter turn. */
export function mainAxis(paths: VPath[]): number {
  const bins = new Float64Array(90)
  const sums = new Float64Array(90)
  for (const p of paths) {
    if (p.curved) continue
    for (let k = 1; k < p.pts.length; k++) {
      const dx = p.pts[k][0] - p.pts[k - 1][0]
      const dy = p.pts[k][1] - p.pts[k - 1][1]
      const L = Math.hypot(dx, dy)
      if (L < 1e-6) continue
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI
      deg = ((deg % 90) + 90) % 90
      const i = Math.floor(deg) % 90
      bins[i] += L
      sums[i] += deg * L
    }
  }
  let best = 0
  for (let i = 1; i < 90; i++) if (bins[i] > bins[best]) best = i
  // The length-weighted mean of the lines' own angles in that bin and its neighbours (across 0° and 90°, which are the same way).
  let t = 0
  let w = 0
  for (const d of [-1, 0, 1]) {
    const j = best + d
    const i = (j + 90) % 90
    t += sums[i] + (j < 0 ? -90 : j >= 90 ? 90 : 0) * bins[i]
    w += bins[i]
  }
  return ((w ? t / w : best + 0.5) * Math.PI) / 180
}

const rot = (p: Vec2, a: number): Vec2 => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)]

/**
 * Square a ring up to the drawing's axes: sides within 20° of one are made to run along it, and
 * short slanted sides left by rounded inside corners give way to the corner they cut off. A ring
 * with a truly slanted side is left as it is.
 */
export function squareUp(ring: Vec2[], axis: number, minSide: number): Vec2[] {
  const r = ring.map(p => rot(p, -axis))
  const n = r.length
  type Side = { o: 'h' | 'v' | 'd'; a: Vec2; b: Vec2; len: number }
  let sides: Side[] = r.map((a, i) => {
    const b = r[(i + 1) % n]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    const ang = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI
    return { o: ang < 20 ? 'h' : ang > 70 ? 'v' : 'd', a, b, len }
  })
  // A long slanted side is meant: keep the ring as read.
  if (sides.some(s => s.o === 'd' && s.len > minSide * 4)) return ring
  sides = sides.filter(s => s.o !== 'd')
  // Runs of sides one way make one side, at their length-weighted line; each keeps where it starts and ends along itself.
  type Run = { o: 'h' | 'v'; at: number; len: number; from: number; to: number }
  const along = (o: 'h' | 'v', p: Vec2) => (o === 'h' ? p[0] : p[1])
  const merged: Run[] = []
  for (const s of sides) {
    const o = s.o as 'h' | 'v'
    const at = o === 'h' ? (s.a[1] + s.b[1]) / 2 : (s.a[0] + s.b[0]) / 2
    const last = merged[merged.length - 1]
    if (last && last.o === o && Math.abs(last.at - at) < minSide) {
      last.at = (last.at * last.len + at * s.len) / (last.len + s.len || 1)
      last.len += s.len
      last.to = along(o, s.b)
    } else merged.push({ o, at, len: s.len, from: along(o, s.a), to: along(o, s.b) })
  }
  while (merged.length > 1 && merged[0].o === merged[merged.length - 1].o && Math.abs(merged[0].at - merged[merged.length - 1].at) < minSide) {
    const l = merged.pop()!
    merged[0].at = (merged[0].at * merged[0].len + l.at * l.len) / (merged[0].len + l.len || 1)
    merged[0].len += l.len
    merged[0].from = l.from
  }
  // Two sides the same way in a row (a step): a short side the other way joins them, halfway between.
  const full: { o: 'h' | 'v'; at: number }[] = []
  merged.forEach((s, i) => {
    full.push(s)
    const t = merged[(i + 1) % merged.length]
    if (t.o === s.o) full.push({ o: s.o === 'h' ? 'v' : 'h', at: (s.to + t.from) / 2 })
  })
  if (full.length < 4) return ring
  const corners: Vec2[] = []
  for (let i = 0; i < full.length; i++) {
    const s = full[i]
    const t = full[(i + 1) % full.length]
    corners.push(s.o === 'h' ? [t.at, s.at] : [s.at, t.at])
  }
  const tidy = dropStraight(corners)
  if (tidy.length < 4 || Math.abs(signedArea(tidy)) < 1e-9) return ring
  const out = tidy.map(p => rot(p, axis))
  return signedArea(out) < 0 ? out.reverse() : out
}

/** Drop corners on a straight run. */
function dropStraight(ok: Vec2[]): Vec2[] {
  const out: Vec2[] = []
  for (let i = 0; i < ok.length; i++) {
    const a = ok[(i - 1 + ok.length) % ok.length]
    const b = ok[i]
    const c = ok[(i + 1) % ok.length]
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    if (Math.abs(cross) > 1e-9 && Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9) out.push(b)
  }
  return out
}

/**
 * Move each side of a squared ring onto the nearest wall line running the same way, within
 * `tol` points: the outline lands on the drawing's own outer wall face, not the grid's step.
 */
export function snapSides(ring: Vec2[], axis: number, paths: VPath[], tol: number): Vec2[] {
  const xs: number[] = []
  const ys: number[] = []
  for (const p of paths) {
    for (let k = 1; k < p.pts.length; k++) {
      const a = rot(p.pts[k - 1], -axis)
      const b = rot(p.pts[k], -axis)
      const half = p.fill && !p.stroke ? 0 : p.width / 2
      if (Math.abs(a[1] - b[1]) < 0.05 && Math.abs(a[0] - b[0]) > tol) ys.push(a[1] - half, a[1] + half)
      if (Math.abs(a[0] - b[0]) < 0.05 && Math.abs(a[1] - b[1]) > tol) xs.push(a[0] - half, a[0] + half)
    }
  }
  const near = (list: number[], v: number) => {
    let best = v
    let d = tol
    for (const x of list) {
      const e = Math.abs(x - v)
      if (e < d) {
        d = e
        best = x
      }
    }
    return best
  }
  const r = ring.map(p => rot(p, -axis))
  const n = r.length
  const out = r.map(p => [p[0], p[1]] as Vec2)
  for (let i = 0; i < n; i++) {
    const a = r[i]
    const b = r[(i + 1) % n]
    if (Math.abs(a[1] - b[1]) < 1e-6) {
      // Outward is to the right of an anticlockwise ring: the outer face of the wall.
      const y = near(ys, a[1])
      out[i][1] = y
      out[(i + 1) % n][1] = y
    } else if (Math.abs(a[0] - b[0]) < 1e-6) {
      const x = near(xs, a[0])
      out[i][0] = x
      out[(i + 1) % n][0] = x
    }
  }
  return out.map(p => rot(p, axis))
}

export interface ReadOptions {
  /** Metres on the ground per page point. */
  metresPerPoint: number
}

/** Words that put a shape in the title block, not on the drawing. */
const TITLE_WORDS = /\b(scale|paper size|drawing (?:no|number|title)|sheet|revision|date|drawn|checked|project)\b/i

/** Ways of reading the walls: which line work, and the gaps closed over (m). */
interface Strategy {
  minWidth: number
  dark: number
  reaches: number[]
  /** Thin lines left sticking out (a ramp's edge, a dimension) are trimmed back this far (m). */
  trim: number
  how: string
  /** Read the walls as pairs of lines (wallPairs) rather than by weight. */
  pairs?: boolean
  /** And the lines at least minWidth too. */
  withHeavy?: boolean
  /** How much its readings are trusted over another way's. */
  rank: number
}

/** The share of a ring's length that runs along line work in `near` (within the cells it marks). */
function support(ring: Vec2[], near: Uint8Array, nx: number, ny: number, cell: number): number {
  let on = 0
  let all = 0
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / cell))
    for (let k = 0; k < n; k++) {
      const x = a[0] + ((b[0] - a[0]) * (k + 0.5)) / n
      const y = a[1] + ((b[1] - a[1]) * (k + 0.5)) / n
      const ii = Math.floor(x / cell)
      const jj = Math.floor(y / cell)
      all++
      if (ii >= 0 && jj >= 0 && ii < nx && jj < ny && near[jj * nx + ii]) on++
    }
  })
  return all ? on / all : 0
}

/** Cells within `r` cells of a set cell. */
function grow(nx: number, ny: number, v: Uint8Array, r: number): Uint8Array {
  const d = distanceSq({ nx, ny, v })
  const out = new Uint8Array(nx * ny)
  for (let k = 0; k < out.length; k++) out[k] = d[k] <= r * r ? 1 : 0
  return out
}

/** Cells more than `r` cells inside the set. */
function shrink(nx: number, ny: number, v: Uint8Array, r: number): Uint8Array {
  const inv = new Uint8Array(nx * ny)
  for (let k = 0; k < inv.length; k++) inv[k] = v[k] ? 0 : 1
  const d = distanceSq({ nx, ny, v: inv })
  const out = new Uint8Array(nx * ny)
  for (let k = 0; k < out.length; k++) out[k] = d[k] > r * r ? 1 : 0
  return out
}

/**
 * The house outlines this page could hold, best first: the walls read a few ways (the heaviest
 * lines with gaps of a doorway to a run of sliding doors closed, or every dark line with only
 * small gaps closed), the largest house-sized shape each closes round, ranked by how much of its
 * outline runs along the drawing's own lines. Empty when nothing reads.
 */
export function readOutlines(page: VectorPage, { metresPerPoint: mpp }: ReadOptions): OutlineReading[] {
  if (!(mpp > 0) || !page.paths.length) return []
  // Don't make a grid bigger than about 2.5 million cells: a large sheet at a small scale reads coarser.
  const cell = Math.max(CELL / mpp, Math.sqrt((page.width * page.height) / 2.5e6))
  const weights = wallWeights(page)
  if (!weights.length) return []
  const dashes = dashPieces(page.paths, mpp)
  // Most likely right first: walls read as pairs of lines with the heavy lines, then each on its own, then every dark line.
  const strategies: Strategy[] = [
    { minWidth: weights[Math.min(1, weights.length - 1)], dark: 0.6, reaches: [0.3, 0.6, 1.2], trim: 0, how: 'walls as pairs of lines and heavy lines', pairs: true, withHeavy: true, rank: 4 },
    { minWidth: 0, dark: 0.35, reaches: [0.3, 0.6, 1.2], trim: 0, how: 'walls as pairs of lines', pairs: true, rank: 3 },
    ...weights
      .slice(0, 3)
      .filter((w, i) => i === 0 || w * mpp >= 0.004)
      .map((minWidth, i) => ({ minWidth, dark: 0.6, reaches: REACHES, trim: 0, how: i === 0 ? 'the heaviest lines' : i === 1 ? 'the heavy lines' : 'heavy and medium lines', rank: 2 })),
    { minWidth: 0, dark: 0.35, reaches: [0.25, 0.45], trim: 0.3, how: 'every dark line', rank: 1 },
  ]
  // Where the drawing's dark lines are, to see how closely each reading follows them.
  const all = rasterise(page, wallPaths(page, 0, mpp, dashes, 0.35), cell)
  const near = grow(all.nx, all.ny, all.v, Math.max(1, 0.12 / mpp / cell))
  const titleAt = page.texts.filter(t => TITLE_WORDS.test(t.str)).map(t => [t.x, t.y] as Vec2)
  const found: (OutlineReading & { score: number; rank: number })[] = []
  for (const st of strategies) {
    const paths = st.pairs ? [...wallPairs(page.paths, mpp, dashes), ...(st.withHeavy ? wallPaths(page, st.minWidth, mpp, dashes, st.dark) : [])] : wallPaths(page, st.minWidth, mpp, dashes, st.dark)
    if (!paths.length) continue
    const g = rasterise(page, paths, cell)
    const axis = mainAxis(paths)
    for (const reach of st.reaches) {
      let inside = closedShapes(g, reach / mpp / cell)
      if (st.trim) inside = grow(g.nx, g.ny, shrink(g.nx, g.ny, inside, st.trim / mpp / cell), st.trim / mpp / cell)
      const cellArea = (cell * mpp) ** 2
      for (const comp of components(g.nx, g.ny, inside).slice(0, 3)) {
        const a0 = comp.cells.length * cellArea
        if (comp.edge || a0 < MIN_AREA || a0 > MAX_AREA) continue
        const ring = traceOuter(g.nx, g.ny, comp.cells).map(([i, j]) => [i * cell, j * cell] as Vec2)
        if (ring.length < 4) continue
        // The title block's boxes close round its words.
        if (titleAt.filter(p => pointInPolygon(p[0], p[1], ring)).length >= 2) continue
        const simple = simplifyRing(ring, Math.max(cell * 1.5, 0.08 / mpp))
        const squared = squareUp(simple, axis, 0.25 / mpp)
        const pts = snapSides(squared, axis, paths, Math.max(cell * 2, 0.12 / mpp))
        const area = Math.abs(signedArea(pts)) * mpp * mpp
        if (area < MIN_AREA || area > MAX_AREA) continue
        const on = support(pts, near, all.nx, all.ny, cell)
        // The surer way of reading first; then along the drawing's lines; then the bigger, as a reading that stops short of a wing misses part of the house.
        const score = st.rank * 10 + on * 4 + Math.log(area) * 0.5 - (pts.length > 40 ? 1 : 0)
        found.push({ pts, area, how: `${st.how}, gaps to ${(reach * 2).toFixed(1)} m closed (${Math.round(on * 100)}% on the drawing’s lines)`, score, rank: st.rank })
      }
    }
  }
  // A reading much smaller than the walls' own outline has stopped at one wing.
  const widest = Math.max(0, ...found.filter(f => f.rank >= 3).map(f => f.area))
  for (const f of found) if (f.area < widest * 0.35) f.score -= 20
  found.sort((a, b) => b.score - a.score)
  // One of each: readings within 2% of another's area with as many corners are the same reading.
  const out: OutlineReading[] = []
  for (const f of found) {
    if (out.some(o => Math.abs(o.area - f.area) < 0.02 * o.area && o.pts.length === f.pts.length)) continue
    out.push({ pts: f.pts, area: f.area, how: f.how })
  }
  return out.slice(0, 6)
}
