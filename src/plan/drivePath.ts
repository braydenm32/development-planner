// A driveway that bends: down a battle-axe lot's access handle to the street, say, after crossing
// an apron from the garage door. Its centreline runs down the middle of its outline from the garage
// end to the far end, and its grade, its levels and its street end are read along that line rather
// than along one straight axis. Also where a boundary has a narrow handle of its own, whose end is
// where the lot meets the street.

import { DRIVE_RUN, type DriveGrade, type Surface } from '../lib/drape'
import { pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { closestOnSegment } from './geometry'

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]
const len = (a: Vec2) => Math.hypot(a[0], a[1])
const unit = (a: Vec2): Vec2 => {
  const l = len(a) || 1
  return [a[0] / l, a[1] / l]
}

/** A line's length (m). */
export const pathLength = (line: Vec2[]) => line.slice(1).reduce((t, p, i) => t + len(sub(p, line[i])), 0)

/** The point `s` metres along a line from its start (clamped to its ends), and the way it runs there. */
export function pointAlong(line: Vec2[], s: number): { at: Vec2; dir: Vec2 } {
  let run = 0
  for (let i = 0; i + 1 < line.length; i++) {
    const d = sub(line[i + 1], line[i])
    const l = len(d)
    if (l < 1e-9) continue
    if (s <= run + l || i + 2 === line.length) {
      const t = Math.min(Math.max((s - run) / l, 0), 1)
      return { at: [line[i][0] + d[0] * t, line[i][1] + d[1] * t], dir: [d[0] / l, d[1] / l] }
    }
    run += l
  }
  return { at: line[line.length - 1] ?? [0, 0], dir: line.length > 1 ? unit(sub(line[line.length - 1], line[0])) : [1, 0] }
}

/** How far along a line the point on it nearest `p` is (m). */
export function chainageOf(p: Vec2, line: Vec2[]): number {
  let best = { d: Infinity, s: 0 }
  let run = 0
  for (let i = 0; i + 1 < line.length; i++) {
    const c = closestOnSegment(p, line[i], line[i + 1])
    const l = len(sub(line[i + 1], line[i]))
    if (c.dist < best.d - 1e-9) best = { d: c.dist, s: run + c.t * l }
    run += l
  }
  return best.s
}

/**
 * A narrow handle in a lot's boundary: a short side (2 to 8 m) between two long, nearly parallel
 * sides about that far apart, as a battle-axe lot's access handle is drawn when the survey takes
 * it in. The short side is where the handle meets the street. Null when the boundary has none.
 */
export function accessHandle(boundary: Vec2[]): { edge: number; width: number; length: number } | null {
  const n = boundary.length
  if (n < 5) return null
  let best: { edge: number; width: number; length: number } | null = null
  for (let i = 0; i < n; i++) {
    const a = boundary[i]
    const b = boundary[(i + 1) % n]
    const w = len(sub(b, a))
    if (w < 2 || w > 8) continue
    // The sides either side of it, both running away from it.
    const p = boundary[(i - 1 + n) % n]
    const q = boundary[(i + 2) % n]
    const lp = len(sub(a, p))
    const lq = len(sub(q, b))
    const length = Math.min(lp, lq)
    if (length < Math.max(2.5 * w, 8)) continue
    const up = unit(sub(p, a))
    const uq = unit(sub(q, b))
    // Nearly parallel (within 15°), and as far apart as the short side is long, give or take.
    if (up[0] * uq[0] + up[1] * uq[1] < Math.cos((15 * Math.PI) / 180)) continue
    const apart = Math.abs((b[0] - a[0]) * up[1] - (b[1] - a[1]) * up[0])
    if (apart > 1.3 * w || apart < 0.5 * w) continue
    // A real handle: the lot beyond it is clearly wider than it (a narrow lot's front or back isn't one).
    const across = boundary.map(r => (r[0] - a[0]) * up[1] - (r[1] - a[1]) * up[0])
    if (Math.max(...across) - Math.min(...across) < 1.5 * w) continue
    if (!best || length > best.length) best = { edge: i, width: w, length }
  }
  return best
}

/** The centreline worked out for an outline from a garage end, kept for the next time it's asked for. */
const kept = new Map<string, { garage: Vec2; street: Vec2; path: Vec2[] } | null>()
const KEEP = 24

/** Douglas–Peucker on a line, keeping its ends. */
function simplifyLine(pts: Vec2[], tol: number): Vec2[] {
  if (pts.length <= 2) return pts.slice()
  const keep = new Array(pts.length).fill(false)
  keep[0] = keep[pts.length - 1] = true
  const stack: [number, number][] = [[0, pts.length - 1]]
  while (stack.length) {
    const [i, j] = stack.pop()!
    let worst = -1
    let k = -1
    for (let m = i + 1; m < j; m++) {
      const d = closestOnSegment(pts[m], pts[i], pts[j]).dist
      if (d > worst) {
        worst = d
        k = m
      }
    }
    if (k >= 0 && worst > tol) {
      keep[k] = true
      stack.push([i, k], [k, j])
    }
  }
  return pts.filter((_, i) => keep[i])
}

/** A binary heap of grid cells by cost, for the searches below. */
class Heap {
  private cells: number[] = []
  private keys: number[] = []
  get size() {
    return this.cells.length
  }
  push(cell: number, key: number) {
    const c = this.cells
    const k = this.keys
    c.push(cell)
    k.push(key)
    let i = c.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (k[p] <= k[i]) break
      ;[c[p], c[i]] = [c[i], c[p]]
      ;[k[p], k[i]] = [k[i], k[p]]
      i = p
    }
  }
  pop(): number {
    const c = this.cells
    const k = this.keys
    const top = c[0]
    const lc = c.pop()!
    const lk = k.pop()!
    if (c.length) {
      c[0] = lc
      k[0] = lk
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < c.length && k[l] < k[m]) m = l
        if (r < c.length && k[r] < k[m]) m = r
        if (m === i) break
        ;[c[m], c[i]] = [c[i], c[m]]
        ;[k[m], k[i]] = [k[i], k[m]]
        i = m
      }
    }
    return top
  }
}

/** Where a ray from `p` along `u` leaves an outline (the furthest crossing), or null. */
function exitAlong(p: Vec2, u: Vec2, poly: Vec2[]): Vec2 | null {
  let best: number | null = null
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const e = sub(poly[(i + 1) % poly.length], a)
    const d = u[0] * e[1] - u[1] * e[0]
    if (Math.abs(d) < 1e-12) continue
    const ap = sub(a, p)
    const t = (ap[0] * e[1] - ap[1] * e[0]) / d
    const s = (ap[0] * u[1] - ap[1] * u[0]) / d
    if (s >= -1e-9 && s <= 1 + 1e-9 && t >= 0 && (best === null || t < best)) best = t
  }
  return best === null ? null : [p[0] + u[0] * best, p[1] + u[1] * best]
}

/**
 * The centreline of a driveway's outline (survey frame) from its garage end, near `from`, to its
 * far end: the end furthest from the garage end going along the drive, however it bends (or the
 * end at `to`, when it's given). It keeps
 * to the middle of the drive, and is simplified to its bends (within 0.3 m). Null for an outline
 * it can't follow.
 */
export function drivePath(poly: Vec2[], from: Vec2, to?: Vec2): { garage: Vec2; street: Vec2; path: Vec2[] } | null {
  if (poly.length < 3 || Math.abs(signedArea(poly)) < 0.5) return null
  const key = JSON.stringify([poly, from.map(v => Math.round(v * 100)), to?.map(v => Math.round(v * 100))])
  if (kept.has(key)) return kept.get(key)!
  const out = workOutPath(poly, from, to)
  kept.set(key, out)
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!)
  return out
}

function workOutPath(poly: Vec2[], from: Vec2, to?: Vec2): { garage: Vec2; street: Vec2; path: Vec2[] } | null {
  const xs = poly.map(p => p[0])
  const ys = poly.map(p => p[1])
  const x0 = Math.min(...xs)
  const y0 = Math.min(...ys)
  const w = Math.max(...xs) - x0
  const hgt = Math.max(...ys) - y0
  // About 0.2 m cells, coarser for a very large outline.
  const h = Math.max(0.2, Math.sqrt((w * hgt) / 60000))
  const nx = Math.max(1, Math.ceil(w / h))
  const ny = Math.max(1, Math.ceil(hgt / h))
  const centre = (k: number): Vec2 => [x0 + ((k % nx) + 0.5) * h, y0 + (Math.floor(k / nx) + 0.5) * h]
  const inside = new Uint8Array(nx * ny)
  const clear = new Float32Array(nx * ny)
  for (let k = 0; k < nx * ny; k++) {
    const c = centre(k)
    if (!pointInPolygon(c[0], c[1], poly)) continue
    inside[k] = 1
    let d = Infinity
    for (let i = 0; i < poly.length; i++) d = Math.min(d, closestOnSegment(c, poly[i], poly[(i + 1) % poly.length]).dist)
    clear[k] = d
  }
  // The garage end: the point on the outline nearest `from`, and the cell inside nearest that.
  let garage: Vec2 = from
  let gd = Infinity
  for (let i = 0; i < poly.length; i++) {
    const c = closestOnSegment(from, poly[i], poly[(i + 1) % poly.length])
    if (c.dist < gd) {
      gd = c.dist
      garage = c.point
    }
  }
  let start = -1
  let sd = Infinity
  for (let k = 0; k < nx * ny; k++) {
    if (!inside[k]) continue
    const d = len(sub(centre(k), garage))
    if (d < sd) {
      sd = d
      start = k
    }
  }
  if (start < 0) return null
  const steps: [number, number, number][] = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ]
  // How far each cell is from the garage end, going along the drive (or by `cost`), and where from.
  const search = (cost: (k: number) => number) => {
    const dist = new Float64Array(nx * ny).fill(Infinity)
    const prev = new Int32Array(nx * ny).fill(-1)
    const heap = new Heap()
    dist[start] = 0
    heap.push(start, 0)
    while (heap.size) {
      const k = heap.pop()
      const i = k % nx
      const j = Math.floor(k / nx)
      for (const [di, dj, l] of steps) {
        const ii = i + di
        const jj = j + dj
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue
        const m = jj * nx + ii
        if (!inside[m]) continue
        const d = dist[k] + l * h * cost(m)
        if (d < dist[m] - 1e-12) {
          dist[m] = d
          prev[m] = k
          heap.push(m, d)
        }
      }
    }
    return { dist, prev }
  }
  // The far end: the cells furthest along the drive from the garage end, and their middle.
  const along = search(() => 1).dist
  let far = 0
  for (let k = 0; k < nx * ny; k++) if (inside[k] && Number.isFinite(along[k])) far = Math.max(far, along[k])
  if (far < 1) return null
  let sx = 0
  let sy = 0
  let n = 0
  for (let k = 0; k < nx * ny; k++) {
    if (!inside[k] || !(along[k] >= far - 1.5)) continue
    const c = centre(k)
    sx += c[0]
    sy += c[1]
    n++
  }
  const endMid: Vec2 = to ?? [sx / n, sy / n]
  // Down the middle: cheap where the drive is wide open, dear near its edges.
  const middle = search(m => 1 / (clear[m] + 0.05) ** 2)
  let end = -1
  let ed = Infinity
  for (let k = 0; k < nx * ny; k++) {
    if (!inside[k] || !Number.isFinite(middle.dist[k])) continue
    const d = len(sub(centre(k), endMid))
    if (d < ed) {
      ed = d
      end = k
    }
  }
  const cells: Vec2[] = []
  for (let k = end; k >= 0; k = middle.prev[k]) cells.push(centre(k))
  cells.reverse()
  const line = simplifyLine([garage, ...cells.slice(1)], 0.3)
  // The street end: on the outline, straight on from the line's last stretch (or at `to`).
  const last = line[line.length - 1]
  const back = pointAlong(line, Math.max(0, pathLength(line) - 3)).at
  const dir = unit(sub(last, back))
  let street = to ? nearestOnOutline(to, poly) : (exitAlong(last, dir, poly) ?? last)
  if (!to) {
    // In the middle of the drive's width there, not wherever the cells happened to end.
    const inner: Vec2 = [street[0] - dir[0] * 0.3, street[1] - dir[1] * 0.3]
    const v: Vec2 = [-dir[1], dir[0]]
    const l = exitAlong(inner, v, poly)
    const r = exitAlong(inner, [-v[0], -v[1]], poly)
    if (l && r) street = exitAlong([(l[0] + r[0]) / 2, (l[1] + r[1]) / 2], dir, poly) ?? street
  }
  line[line.length - 1] = street
  return pathLength(line) >= 1 ? { garage, street, path: line } : null
}

/** The point on an outline nearest `p`. */
export function nearestOnOutline(p: Vec2, poly: Vec2[]): Vec2 {
  let best: Vec2 = p
  let d = Infinity
  for (let i = 0; i < poly.length; i++) {
    const c = closestOnSegment(p, poly[i], poly[(i + 1) % poly.length])
    if (c.dist < d) {
      d = c.dist
      best = c.point
    }
  }
  return best
}

/**
 * How wide a drive is across its centreline at `s` along it: from the line out to each edge of its
 * outline, square to the way it runs there. Null where it can't be read.
 */
function acrossAt(poly: Vec2[], line: Vec2[], s: number): { at: Vec2; v: Vec2; left: number; right: number } | null {
  const { at, dir } = pointAlong(line, s)
  const v: Vec2 = [-dir[1], dir[0]]
  const l = exitAlong(at, v, poly)
  const r = exitAlong(at, [-v[0], -v[1]], poly)
  if (!l || !r) return null
  return { at, v, left: len(sub(l, at)), right: len(sub(r, at)) }
}

/**
 * How steep a bent driveway is, along its centreline (see drivewayGrade in src/lib/drape.ts, which
 * reads a straight one along its axis): the steepest DRIVE_RUN, the grade end to end and the
 * steepest fall across it. With `own`, only where the drive is built to its own levels.
 */
export function pathGrade(grid: Surface, poly: Vec2[], line: Vec2[], own?: (p: Vec2) => boolean): DriveGrade | null {
  const length = pathLength(line)
  if (length < 1e-6) return null
  const n = Math.max(1, Math.ceil(length / (grid.cell / 2)))
  let stations = Array.from({ length: n + 1 }, (_, k) => (length * k) / n)
  if (own) stations = stations.filter(s => own(pointAlong(line, s).at))
  if (stations.length < 2) return null
  const s0 = stations[0]
  const s1 = stations[stations.length - 1]
  const z = (s: number) => {
    const p = pointAlong(line, s).at
    return grid.sample(p[0], p[1])
  }
  const span = s1 - s0
  const run = Math.min(DRIVE_RUN, span)
  let steepest = Math.abs(z(s1) - z(s1 - run)) / run
  let crossFall = 0
  for (const s of stations) {
    if (s + run <= s1) steepest = Math.max(steepest, Math.abs(z(s + run) - z(s)) / run)
    // Across, a cell in from each edge, away from the ends and bends where it is half batter.
    if (s < s0 + grid.cell || s > s1 - grid.cell) continue
    const c = acrossAt(poly, line, s)
    if (!c) continue
    const inset = own ? Math.min(grid.cell, (c.left + c.right) / 4) : 0
    const a = c.left - inset
    const b = c.right - inset
    if (a + b < 1e-6) continue
    const za = grid.sample(c.at[0] + c.v[0] * a, c.at[1] + c.v[1] * a)
    const zb = grid.sample(c.at[0] - c.v[0] * b, c.at[1] - c.v[1] * b)
    crossFall = Math.max(crossFall, Math.abs(za - zb) / (a + b))
  }
  return { length, average: span > 1e-6 ? Math.abs(z(s1) - z(s0)) / span : 0, steepest, crossFall }
}
