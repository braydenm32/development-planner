import { pointInPolygon, segmentDistance, type Vec2 } from './geom'
import { Heightfield } from './terrain'

/**
 * A platform whose level runs along one direction and is flat across it, as a driveway built to
 * its own levels is. Points level with `a` along `u` are at `za`, points level with `b` at `zb`,
 * and the level runs straight between them; before `a` and past `b` it stays at the end's.
 */
export interface Ramp {
  /** The middle of each end, in the survey's local frame. */
  a: Vec2
  b: Vec2
  /** The direction along the ramp, a unit vector. */
  u: Vec2
  /** RL at each end, or null where the end follows the finished ground there (from the other platforms). */
  za: number | null
  zb: number | null
  /** How much of a balancing shift each end follows: 1 for an end at the floor's slab, 0 (the default) for a fixed level. */
  followA?: number
  followB?: number
  /**
   * A ramp that bends: its centreline from `a` to `b`. A point takes the level at the nearest point
   * on it, by how far along it that is, instead of how far along `u`.
   */
  path?: Vec2[]
}

/** A piece of ground to be levelled, in the survey's local frame. */
export interface Platform {
  /** Names the platform, so its own ground can be found again (a driveway's area id). */
  id?: string
  /** Rings the platform covers... */
  include: Vec2[][]
  /** ...less these. */
  exclude: Vec2[][]
  /** RL of the levelled ground. */
  level: number
  /** Its level runs along this instead, and `level`, `fixed` are unused. */
  ramp?: Ramp
  /** False when the ground only needs cutting down to the level, as under a floor on piers. */
  fill: boolean
  /** False when the ground only needs filling up to the level, never cut down (the Fill brush). Missing means true. */
  cut?: boolean
  /** Cells painted on a square grid (the grading brush), covered as well as `include`. */
  cells?: CellMask
  /** Level ground this far past the edge instead of the settings' margin (m). */
  margin?: number
  /**
   * Gives way to the other platforms: where one of them is level, this one is left out.
   * Level ground beside a retaining wall gives way to the house pad.
   */
  soft?: boolean
  /** Gives way to every other platform, soft ones too: a driveway gives way to the house pad and the level ground beside retaining walls. */
  softer?: boolean
  /** Stays at its level when the platforms are raised or lowered to balance cut and fill. */
  fixed?: boolean
  /**
   * One of the building's own pads. Inside a pad's own footprint no other pad's level ground or
   * batters count: where two pads at different levels meet, each stops at the line between them and
   * the step is a retained edge (a dropped edge beam or a retaining wall), not a batter dug out from
   * under the upper slab.
   */
  pad?: boolean
  /**
   * Its sides go straight down at its edge, with no margin and no batter: a pool's shell or a tank
   * holds them. Only its own footprint is levelled.
   */
  sheer?: boolean
  /**
   * Earth dug out and put back again that the finished ground doesn't show (m³): the working room
   * round a pool's shell, backfilled once the shell is built. Counted in the cut and the fill alike.
   */
  extra?: number
  /**
   * Its edges stop in a vertical face, held by a retaining wall, instead of a batter: past its
   * level margin the ground stays natural. 'cut' or 'fill' holds only that kind of edge (older
   * plans whose one slope was set to Retaining wall); the other still batters.
   */
  walled?: 'both' | 'cut' | 'fill'
  /**
   * The house's own levelled ground (a pad, or the dig under a floor on piers) stops at these
   * retaining walls, the ones its house walls stand on (src/plan/wallOnRetaining.ts), in the survey's
   * local frame. A thin piece of it cut off past one (the outer skin of the house wall, the corner
   * where two such walls meet) is left out, so the level ground, its margin and its batters stay on
   * the house's side and the wall holds the rest.
   */
  stopsAtWalls?: Barrier[]
}

/**
 * Squares painted on a grid, in the survey's local frame: column i runs from x0 + i·cell to
 * x0 + (i + 1)·cell, row j likewise from y0. Each row entry is [j, first i, last i].
 */
export interface CellMask {
  cell: number
  x0: number
  y0: number
  rows: [number, number, number][]
}

/** A line the earthworks can't cross, such as a retaining wall, in the survey's local frame. */
export type Barrier = [Vec2, Vec2]

export interface EarthworksOptions {
  /** Level ground this far past the platform's edge (m). */
  margin: number
  /** Batters as horizontal run per 1 m of height; 0 means a retaining wall. */
  cutBatter: number
  fillBatter: number
}

export interface PreparedEarthworks {
  natural: Heightfield
  inside: Uint8Array
  /** Nearest boundary edge for nodes within a cell of the boundary, otherwise -1. */
  edgeNear: Int16Array
  platforms: PreparedPlatform[]
  opts: EarthworksOptions
  /** Some platforms give way to others. */
  anySoft: boolean
  /** For each node a building pad is level at, that pad's index in `platforms` (see padOwners); -1 elsewhere. Null with fewer than two pads. */
  padAt: Int16Array | null
}

export interface PreparedPlatform {
  id?: string
  level: number
  fill: boolean
  cut: boolean
  dist: Float32Array
  /** A building pad (Platform.pad): the nodes inside its own footprint, before the margin. */
  core: Uint8Array | null
  soft: boolean
  fixed: boolean
  /** 0 for a firm platform, 1 for a soft one, 2 for one softer still: each gives way to a lower rank where it is level. */
  rank: number
  /** Its level runs along a ramp. */
  isRamp: boolean
  /** A ramp's level at each node, and how much of a balancing shift it follows there. */
  levels: Float32Array | null
  follow: Float32Array | null
  /** A ramp's level at each end, its own or the finished ground's there. */
  ends: [number, number] | null
  /** Earth dug and put back that the finished ground doesn't show (Platform.extra), m³. */
  extra?: number
  /** Its cut (or fill) edges stop in a vertical face: no batter (Platform.walled). */
  wallCut?: boolean
  wallFill?: boolean
}

export interface EarthworksResult {
  /** The finished ground. */
  grid: Heightfield
  /** Volumes in m³. */
  cut: number
  fill: number
  /** Deepest cut and fill in m. */
  maxCut: number
  maxFill: number
  /** Boundary edges (by index) where the earthworks run into the boundary. */
  boundaryEdges: number[]
  /** The ground on the block the works move (m²): the nodes inside the boundary whose level changes by more than TOUCHED. */
  disturbed: number
}

/** Ground this little changed (m) isn't disturbed: the grid's rounding. */
export const TOUCHED = 0.005

const FAR = 1e20

/** The rank of a platform that gives way to every other (a driveway). */
const SOFTEST = 2

/** Squared Euclidean distance transform of one line (Felzenszwalb and Huttenlocher). */
function edt1d(f: Float64Array, n: number, out: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0
  v[0] = 0
  z[0] = -Infinity
  z[1] = Infinity
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = Infinity
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    out[q] = (q - v[k]) * (q - v[k]) + f[v[k]]
  }
}

/** Distance (in cells) from every node to the nearest marked node. */
function distanceField(mask: Uint8Array, nx: number, ny: number): Float32Array {
  const d = new Float64Array(nx * ny)
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : FAR
  const m = Math.max(nx, ny)
  const f = new Float64Array(m)
  const out = new Float64Array(m)
  const v = new Int32Array(m)
  const z = new Float64Array(m + 1)
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) f[j] = d[j * nx + i]
    edt1d(f, ny, out, v, z)
    for (let j = 0; j < ny; j++) d[j * nx + i] = out[j]
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) f[i] = d[j * nx + i]
    edt1d(f, nx, out, v, z)
    for (let i = 0; i < nx; i++) d[j * nx + i] = out[i]
  }
  const r = new Float32Array(nx * ny)
  for (let i = 0; i < r.length; i++) r[i] = d[i] >= FAR / 2 ? Infinity : Math.sqrt(d[i])
  return r
}

// The four grid directions stored at each node; the other four are read from the neighbour.
const DIRS: [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [-1, 1],
]

const STEP_I = DIRS.map(d => d[0])
const STEP_J = DIRS.map(d => d[1])

const orient = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

/** Do segments pq and ab cross or touch? */
export function crosses(p: Vec2, q: Vec2, a: Vec2, b: Vec2): boolean {
  const d1 = orient(a, b, p)
  const d2 = orient(a, b, q)
  const d3 = orient(p, q, a)
  const d4 = orient(p, q, b)
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true
  const on = (u: Vec2, v: Vec2, w: Vec2, d: number) =>
    Math.abs(d) < 1e-12 && Math.min(u[0], v[0]) - 1e-9 <= w[0] && w[0] <= Math.max(u[0], v[0]) + 1e-9 && Math.min(u[1], v[1]) - 1e-9 <= w[1] && w[1] <= Math.max(u[1], v[1]) + 1e-9
  return on(a, b, p, d1) || on(a, b, q, d2) || on(p, q, a, d3) || on(p, q, b, d4)
}

/** For each node, a bit for each of DIRS whose step to the neighbour crosses a barrier. */
function blockedSteps(field: Heightfield, barriers: Barrier[]): Uint8Array {
  const { nx, ny, cell, x0, y0 } = field
  const blocked = new Uint8Array(nx * ny)
  for (const [a, b] of barriers) {
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - x0) / cell) - 1)
    const i1 = Math.min(nx - 1, Math.ceil((Math.max(a[0], b[0]) - x0) / cell) + 1)
    const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - y0) / cell) - 1)
    const j1 = Math.min(ny - 1, Math.ceil((Math.max(a[1], b[1]) - y0) / cell) + 1)
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const p: Vec2 = [x0 + i * cell, y0 + j * cell]
        DIRS.forEach(([di, dj], bit) => {
          const q: Vec2 = [p[0] + di * cell, p[1] + dj * cell]
          if (crosses(p, q, a, b)) blocked[j * nx + i] |= 1 << bit
        })
      }
    }
  }
  return blocked
}

/**
 * Distance (in cells) from every node to the nearest marked node, stepping between
 * neighbouring nodes (8 ways) and never across a blocked step.
 */
function stepDistance(mask: Uint8Array, nx: number, ny: number, blocked: Uint8Array | null): Float32Array {
  const total = nx * ny
  const dist = new Float32Array(total).fill(Infinity)
  // A binary heap of node indices keyed by the distance each had when pushed (a node can be in
  // it more than once; the stale entries are skipped as they come out).
  let cap = Math.max(64, total)
  let heapK = new Int32Array(cap)
  let heapD = new Float32Array(cap)
  let size = 0
  const push = (k: number, d: number) => {
    if (size === cap) {
      cap *= 2
      const k2 = new Int32Array(cap)
      const d2 = new Float32Array(cap)
      k2.set(heapK)
      d2.set(heapD)
      heapK = k2
      heapD = d2
    }
    let i = size++
    while (i > 0) {
      const up = (i - 1) >> 1
      if (heapD[up] <= d) break
      heapK[i] = heapK[up]
      heapD[i] = heapD[up]
      i = up
    }
    heapK[i] = k
    heapD[i] = d
  }
  for (let k = 0; k < total; k++) {
    if (!mask[k]) continue
    dist[k] = 0
    push(k, 0)
  }
  const done = new Uint8Array(total)
  while (size) {
    const k = heapK[0]
    // Take the top off: the last entry sinks from the root.
    size--
    if (size) {
      const lk = heapK[size]
      const ld = heapD[size]
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        if (l >= size) break
        const r = l + 1
        const m = r < size && heapD[r] < heapD[l] ? r : l
        if (heapD[m] >= ld) break
        heapK[i] = heapK[m]
        heapD[i] = heapD[m]
        i = m
      }
      heapK[i] = lk
      heapD[i] = ld
    }
    if (done[k]) continue
    done[k] = 1
    const i = k % nx
    const j = (k - i) / nx
    const dk = dist[k]
    for (let n = 0; n < 8; n++) {
      const di = n < 4 ? STEP_I[n] : -STEP_I[n - 4]
      const dj = n < 4 ? STEP_J[n] : -STEP_J[n - 4]
      const ii = i + di
      const jj = j + dj
      if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue
      const kk = jj * nx + ii
      if (done[kk]) continue
      if (blocked && (n < 4 ? blocked[k] & (1 << n) : blocked[kk] & (1 << (n - 4)))) continue
      const d = Math.fround(dk + (di && dj ? Math.SQRT2 : 1))
      if (d < dist[kk]) {
        dist[kk] = d
        push(kk, d)
      }
    }
  }
  return dist
}

const masks = new WeakMap<Heightfield, { boundary: Vec2[]; inside: Uint8Array; edgeNear: Int16Array }>()

/** Which grid nodes are on the site, and which boundary edge each one near the boundary is next to. */
function siteMask(natural: Heightfield, boundary: Vec2[]): { inside: Uint8Array; edgeNear: Int16Array } {
  const hit = masks.get(natural)
  if (hit && hit.boundary === boundary) return hit
  const { nx, ny, cell, x0, y0 } = natural
  const inside = new Uint8Array(nx * ny)
  const edgeNear = new Int16Array(nx * ny).fill(-1)
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p: Vec2 = [x0 + i * cell, y0 + j * cell]
      if (!pointInPolygon(p[0], p[1], boundary)) continue
      const k = j * nx + i
      inside[k] = 1
      let best = -1
      let bestD = cell * 1.5
      boundary.forEach((a, e) => {
        const d = segmentDistance(p, a, boundary[(e + 1) % boundary.length])
        if (d < bestD) {
          bestD = d
          best = e
        }
      })
      edgeNear[k] = best
    }
  }
  masks.set(natural, { boundary, inside, edgeNear })
  return { inside, edgeNear }
}

/** Mark the grid nodes that fall inside painted squares (each square holds its lower-left edges, not its upper-right). */
function markCells(mask: Uint8Array, f: Heightfield, m: CellMask) {
  const first = (v: number, o: number) => Math.max(0, Math.ceil((v - o) / f.cell - 1e-9))
  for (const [j, i0, i1] of m.rows) {
    const ja = first(m.y0 + j * m.cell, f.y0)
    const jb = Math.min(f.ny, first(m.y0 + (j + 1) * m.cell, f.y0))
    const ia = first(m.x0 + i0 * m.cell, f.x0)
    const ib = Math.min(f.nx, first(m.x0 + (i1 + 1) * m.cell, f.x0))
    for (let jj = ja; jj < jb; jj++) for (let ii = ia; ii < ib; ii++) mask[jj * f.nx + ii] = 1
  }
}

/** Platform shapes kept per ground (see prepareEarthworks' `remember`), and how many. */
const shapes = new WeakMap<Heightfield, Map<string, { mask: Uint8Array; dist: Float32Array }>>()
const SHAPES_KEPT = 48

export function prepareEarthworks(
  natural: Heightfield,
  boundary: Vec2[],
  platforms: Platform[],
  opts: EarthworksOptions,
  barriers: Barrier[] = [],
  /** Keep each platform's shape for the next call on this ground (the plan's own earthworks, reworked at every change). */
  remember = false,
): PreparedEarthworks {
  const { nx, ny, cell, x0, y0 } = natural
  const { inside, edgeNear } = siteMask(natural, boundary)
  const blocked = barriers.length ? blockedSteps(natural, barriers) : null
  /** Where the platform is level, and how far every node is past its level edge. */
  const shapeOf = (pf: Platform): { mask: Uint8Array; dist: Float32Array } => {
    const mask = new Uint8Array(nx * ny)
    if (pf.include.length) {
      // Only the nodes within the rings' box can be inside them.
      let [bx0, by0, bx1, by1] = [Infinity, Infinity, -Infinity, -Infinity]
      for (const r of pf.include)
        for (const p of r) {
          bx0 = Math.min(bx0, p[0])
          by0 = Math.min(by0, p[1])
          bx1 = Math.max(bx1, p[0])
          by1 = Math.max(by1, p[1])
        }
      const i0 = Math.max(0, Math.floor((bx0 - x0) / cell))
      const i1 = Math.min(nx - 1, Math.ceil((bx1 - x0) / cell))
      const j0 = Math.max(0, Math.floor((by0 - y0) / cell))
      const j1 = Math.min(ny - 1, Math.ceil((by1 - y0) / cell))
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = x0 + i * cell
          const y = y0 + j * cell
          if (pf.include.some(r => pointInPolygon(x, y, r))) mask[j * nx + i] = 1
        }
      }
    }
    if (pf.cells) markCells(mask, natural, pf.cells)
    if (pf.exclude.length) {
      for (let k = 0; k < mask.length; k++) {
        if (!mask[k]) continue
        const i = k % nx
        if (pf.exclude.some(r => pointInPolygon(x0 + i * cell, y0 + ((k - i) / nx) * cell, r))) mask[k] = 0
      }
    }
    if (pf.stopsAtWalls?.length) trimAtBarriers(mask, nx, ny, blockedSteps(natural, pf.stopsAtWalls), cell)
    const dist = distanceField(mask, nx, ny)
    if (blocked) {
      // Batters can't pass through a barrier, so ground behind one is reached the long way
      // round its end, or not at all. The straight-line distance gets the extra length of
      // the detour, measured on the grid with and without the barriers.
      const around = stepDistance(mask, nx, ny, blocked)
      const direct = stepDistance(mask, nx, ny, null)
      for (let k = 0; k < dist.length; k++) dist[k] = around[k] === Infinity ? Infinity : dist[k] + Math.max(0, around[k] - direct[k])
    }
    // The platform's edge lies about half a cell past its outermost node.
    const margin = pf.margin ?? opts.margin
    for (let k = 0; k < dist.length; k++) dist[k] = dist[k] === 0 ? 0 : pf.sheer ? Infinity : Math.max(0, (dist[k] - 0.5) * cell - margin)
    return { mask, dist }
  }
  // A platform's shape on this ground depends only on its own outline, margin and the barriers: the
  // ones a change didn't touch are remembered rather than worked out again.
  const barrierKey = remember && barriers.length ? JSON.stringify(barriers) : ''
  const shape = (pf: Platform) => {
    if (!remember) return shapeOf(pf)
    let kept = shapes.get(natural)
    if (!kept) shapes.set(natural, (kept = new Map()))
    const key = JSON.stringify([pf.include, pf.exclude, pf.cells ?? 0, pf.margin ?? opts.margin, !!pf.sheer, pf.stopsAtWalls ?? 0]) + barrierKey
    let hit = kept.get(key)
    if (hit) kept.delete(key)
    else hit = shapeOf(pf)
    // Last used, last dropped.
    kept.set(key, hit)
    if (kept.size > SHAPES_KEPT) kept.delete(kept.keys().next().value!)
    return hit
  }
  const prepared = platforms.map(pf => {
    const { mask, dist } = shape(pf)
    const out: PreparedPlatform = {
      id: pf.id,
      level: pf.level,
      fill: pf.fill,
      cut: pf.cut !== false,
      dist,
      core: pf.pad ? mask : null,
      soft: !!pf.soft,
      fixed: pf.ramp ? !pf.ramp.followA && !pf.ramp.followB : !!pf.fixed,
      rank: pf.softer ? SOFTEST : pf.soft ? 1 : 0,
      isRamp: !!pf.ramp,
      levels: null,
      follow: null,
      ends: null,
      ...(pf.extra && pf.extra > 0 ? { extra: pf.extra } : {}),
      ...(pf.walled === 'both' || pf.walled === 'cut' ? { wallCut: true } : {}),
      ...(pf.walled === 'both' || pf.walled === 'fill' ? { wallFill: true } : {}),
    }
    return out
  })
  const prep: PreparedEarthworks = { natural, inside, edgeNear, platforms: prepared, opts, anySoft: prepared.some(p => p.rank > 0), padAt: padOwners(prepared) }
  // Ramps last: an end without a level follows the finished ground the other platforms make.
  platforms.forEach((pf, n) => {
    const r = pf.ramp
    if (!r) return
    const za = r.za ?? otherGroundAt(prep, r.a)
    const zb = r.zb ?? otherGroundAt(prep, r.b)
    const p = prepared[n]
    p.ends = [za, zb]
    p.levels = new Float32Array(nx * ny)
    p.follow = new Float32Array(nx * ny)
    // Along the ramp from a to b; nodes beside it take the level level with them, so its
    // batters start from the ramp's edge at the same station.
    const sa = r.a[0] * r.u[0] + r.a[1] * r.u[1]
    const span = r.b[0] * r.u[0] + r.b[1] * r.u[1] - sa
    const bend = r.path && r.path.length >= 2 ? stationsOf(r.path) : null
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const t = bend
          ? bend([x0 + i * cell, y0 + j * cell])
          : span > 1e-9
            ? Math.min(Math.max(((x0 + i * cell) * r.u[0] + (y0 + j * cell) * r.u[1] - sa) / span, 0), 1)
            : 0
        p.levels[j * nx + i] = za + (zb - za) * t
        p.follow[j * nx + i] = (r.followA ?? 0) + ((r.followB ?? 0) - (r.followA ?? 0)) * t
      }
    }
  })
  return prep
}

/** A piece cut off past a retaining wall that is no wider than this (m) is a sliver: it goes. */
const SLIVER = 0.6
/** ...and so is one this much smaller than the piece it was cut from, or smaller. */
const SLIVER_SHARE = 0.2

/**
 * Leave out of a platform's level ground the slivers a retaining wall cuts off it: where the wall
 * crosses it, each piece the wall leaves is found (stepping between neighbouring nodes, 8 ways,
 * never across a wall), and of the pieces that were one before, every piece but the largest goes
 * if it's narrow (nothing in it more than SLIVER from its edge) or small beside the largest.
 */
function trimAtBarriers(mask: Uint8Array, nx: number, ny: number, blocked: Uint8Array, cell: number): void {
  const total = nx * ny
  // Each node's piece, with and without the walls.
  const label = (walls: boolean): Int32Array => {
    const out = new Int32Array(total).fill(-1)
    const stack: number[] = []
    let n = 0
    for (let k0 = 0; k0 < total; k0++) {
      if (!mask[k0] || out[k0] >= 0) continue
      out[k0] = n
      stack.push(k0)
      while (stack.length) {
        const k = stack.pop()!
        const i = k % nx
        const j = (k - i) / nx
        for (let d = 0; d < 8; d++) {
          const di = d < 4 ? STEP_I[d] : -STEP_I[d - 4]
          const dj = d < 4 ? STEP_J[d] : -STEP_J[d - 4]
          const ii = i + di
          const jj = j + dj
          if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue
          const kk = jj * nx + ii
          if (!mask[kk] || out[kk] >= 0) continue
          if (walls && (d < 4 ? blocked[k] & (1 << d) : blocked[kk] & (1 << (d - 4)))) continue
          out[kk] = n
          stack.push(kk)
        }
      }
      n++
    }
    return out
  }
  const whole = label(false)
  const piece = label(true)
  // How big each piece is, and which whole it came from.
  const size = new Map<number, number>()
  const from = new Map<number, number>()
  for (let k = 0; k < total; k++) {
    if (!mask[k]) continue
    size.set(piece[k], (size.get(piece[k]) ?? 0) + 1)
    from.set(piece[k], whole[k])
  }
  if (size.size === new Set(from.values()).size) return
  // The largest piece of each whole stays.
  const largest = new Map<number, number>()
  for (const [p, w] of from) {
    const best = largest.get(w)
    if (best === undefined || size.get(p)! > size.get(best)!) largest.set(w, p)
  }
  const reach = Math.max(1, Math.ceil(SLIVER / cell))
  const wide = (p: number): boolean => {
    for (let k = 0; k < total; k++) {
      if (piece[k] !== p) continue
      const i = k % nx
      const j = (k - i) / nx
      if (i < reach || j < reach || i + reach >= nx || j + reach >= ny) continue
      let all = true
      for (let jj = j - reach; jj <= j + reach && all; jj++) for (let ii = i - reach; ii <= i + reach && all; ii++) all = piece[jj * nx + ii] === p
      if (all) return true
    }
    return false
  }
  const gone = new Set<number>()
  for (const [p, w] of from) {
    const keep = largest.get(w)!
    if (p === keep) continue
    if (size.get(p)! <= size.get(keep)! * SLIVER_SHARE || !wide(p)) gone.add(p)
  }
  if (!gone.size) return
  for (let k = 0; k < total; k++) if (mask[k] && gone.has(piece[k])) mask[k] = 0
}

/** For a bent ramp: how far along its centreline (0 to 1) the point on it nearest a point is. */
function stationsOf(path: Vec2[]): (p: Vec2) => number {
  const lens = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1]))
  const total = lens.reduce((t, l) => t + l, 0)
  return p => {
    if (total < 1e-9) return 0
    let best = Infinity
    let at = 0
    let run = 0
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i]
      const dx = path[i + 1][0] - a[0]
      const dy = path[i + 1][1] - a[1]
      const l2 = dx * dx + dy * dy
      const t = l2 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
      const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
      if (d < best - 1e-9) {
        best = d
        at = run + t * lens[i]
      }
      run += lens[i]
    }
    return at / total
  }
}

/**
 * Which building pad each node belongs to, when there are two or more: the pad whose own footprint
 * it is in, else the first pad whose level margin reaches it. -1 where no pad is level.
 */
function padOwners(platforms: PreparedPlatform[]): Int16Array | null {
  if (platforms.filter(p => p.core).length < 2) return null
  const out = new Int16Array(platforms[0].dist.length).fill(-1)
  platforms.forEach((p, n) => {
    if (!p.core) return
    for (let k = 0; k < out.length; k++) if (p.core[k] && out[k] < 0) out[k] = n
  })
  platforms.forEach((p, n) => {
    if (!p.core) return
    for (let k = 0; k < out.length; k++) if (out[k] < 0 && p.dist[k] === 0) out[k] = n
  })
  return out
}

/**
 * The finished ground at a point from every platform but the ramps: what a driveway's end
 * without a level of its own follows.
 */
export function otherGroundAt(prep: PreparedEarthworks, p: Vec2): number {
  const f = prep.natural
  const fx = Math.min(Math.max((p[0] - f.x0) / f.cell, 0), f.nx - 1)
  const fy = Math.min(Math.max((p[1] - f.y0) / f.cell, 0), f.ny - 1)
  const i = Math.min(Math.floor(fx), f.nx - 2)
  const j = Math.min(Math.floor(fy), f.ny - 2)
  const tx = fx - i
  const ty = fy - j
  const z = (ii: number, jj: number) => designAt(prep, jj * f.nx + ii, 0, true)
  return (z(i, j) * (1 - tx) + z(i + 1, j) * tx) * (1 - ty) + (z(i, j + 1) * (1 - tx) + z(i + 1, j + 1) * tx) * ty
}

/**
 * Whether the platform named `id` sets the finished ground at a point: it is level at each grid
 * node the ground there is read from, and no platform it gives way to is. False where it has
 * given way (a driveway under the house pad) or near its edge, where its batters come in.
 */
export function setsGroundAt(prep: PreparedEarthworks, id: string, p: Vec2): boolean {
  const own = prep.platforms.find(q => q.id === id)
  if (!own) return false
  const f = prep.natural
  const i0 = Math.floor((p[0] - f.x0) / f.cell)
  const j0 = Math.floor((p[1] - f.y0) / f.cell)
  for (let j = j0; j <= j0 + 1; j++) {
    for (let i = i0; i <= i0 + 1; i++) {
      if (i < 0 || j < 0 || i >= f.nx || j >= f.ny) return false
      const k = j * f.nx + i
      if (own.dist[k] !== 0 || prep.platforms.some(q => q !== own && q.rank < own.rank && q.dist[k] === 0)) return false
    }
  }
  return true
}

/**
 * What set the finished ground at a node: the platform (by its index in prep.platforms) and whether
 * the node is on its level ground or one of its batters. Null where the ground is left natural.
 */
export interface GroundSource {
  platform: number
  how: 'level' | 'cut' | 'fill'
}

/**
 * Whether a platform is level at node k and holds the ground there, so the platforms that give way to
 * it are left out. One that only cuts (the gap under a floor on piers) or only fills holds nothing
 * where the natural ground is already on its right side: it leaves the ground alone there, and so
 * mustn't push the others out either (a framed upper floor hid a bench's batter under its overhang).
 */
export function holdsGroundAt(prep: PreparedEarthworks, p: PreparedPlatform, k: number, shift = 0): boolean {
  if (p.dist[k] !== 0) return false
  if (p.fill && p.cut) return true
  const g = prep.natural.z[k]
  const level = p.levels && p.follow ? p.levels[k] + shift * p.follow[k] : p.fixed ? p.level : p.level + shift
  return p.fill ? g < level : g > level
}

/**
 * Finished level at node k with every platform (except fixed ones) raised by `shift`, and
 * without the ramps if `noRamps`. With `why`, also what set it there (see GroundSource).
 */
function designAt(prep: PreparedEarthworks, k: number, shift: number, noRamps = false, why?: { source: GroundSource | null }): number {
  // Worked out just past the boundary too, so the site's edge follows the finished
  // ground; only nodes on the site count towards the volumes.
  const g = prep.natural.z[k]
  let cut = Infinity
  let fill = -Infinity
  const { cutBatter, fillBatter } = prep.opts
  // Where a platform is level, the ones that give way to it are left out. And where only the
  // softest (a driveway) is level, it alone sets the ground: it is built to its own levels, and
  // the batters of the pad and benches stop at its edge.
  let firmest = Infinity
  if (prep.anySoft) for (const p of prep.platforms) if (p.rank < firmest && !(noRamps && p.isRamp) && holdsGroundAt(prep, p, k, shift)) firmest = p.rank
  let cutBy = -1
  let fillBy = -1
  // Where one building pad is level the other pads stop at its edge: the step between them is
  // retained. Past their level ground, where a lower pad's cut batter would dig under a higher
  // pad's fill batter, the two meet in a valley along the higher one's batter.
  const owner = prep.padAt ? prep.padAt[k] : -1
  let padCut = Infinity
  let padFill = -Infinity
  let padCutBy = -1
  let padFillBy = -1
  for (let n = 0; n < prep.platforms.length; n++) {
    const p = prep.platforms[n]
    const d = p.dist[k]
    if (d === Infinity || p.rank > firmest || (firmest === SOFTEST && p.rank < SOFTEST) || (noRamps && p.isRamp)) continue
    const pad = prep.padAt !== null && p.core !== null
    if (pad && owner >= 0 && owner !== n) continue
    const level = p.levels && p.follow ? p.levels[k] + shift * p.follow[k] : p.fixed ? p.level : p.level + shift
    if (p.cut) {
      const c = d === 0 ? level : p.wallCut ? Infinity : level + d / cutBatter
      if (pad) {
        if (c < padCut) {
          padCut = c
          padCutBy = n
        }
      } else if (c < cut) {
        cut = c
        cutBy = n
      }
    }
    if (p.fill) {
      const f = d === 0 ? level : p.wallFill ? -Infinity : level - d / fillBatter
      if (pad) {
        if (f > padFill) {
          padFill = f
          padFillBy = n
        }
      } else if (f > fill) {
        fill = f
        fillBy = n
      }
    }
  }
  if (padCutBy >= 0 || padFillBy >= 0) {
    if (padFill > padCut) padCut = padFill
    if (padCut < cut) {
      cut = padCut
      cutBy = padCutBy
    }
    if (padFill > fill) {
      fill = padFill
      fillBy = padFillBy
    }
  }
  const z = Math.min(Math.max(g, fill), cut)
  if (why) {
    // The lowest cut wins over everything; otherwise the highest fill, where it's above the ground.
    const by = cut < Math.max(g, fill) ? cutBy : fill > g ? fillBy : -1
    why.source = by < 0 ? null : { platform: by, how: prep.platforms[by].dist[k] === 0 ? 'level' : by === cutBy && cut < Math.max(g, fill) ? 'cut' : 'fill' }
  }
  return z
}

/** What set the finished ground at node k (no balancing shift): a platform's level ground or batter, or null for natural ground. */
export function groundSourceAt(prep: PreparedEarthworks, k: number, shift = 0): GroundSource | null {
  const why: { source: GroundSource | null } = { source: null }
  designAt(prep, k, shift, false, why)
  return why.source
}

function volumes(prep: PreparedEarthworks, shift: number): { cut: number; fill: number } {
  const a = prep.natural.cell * prep.natural.cell
  let cut = 0
  let fill = 0
  for (let k = 0; k < prep.inside.length; k++) {
    if (!prep.inside[k]) continue
    const dz = designAt(prep, k, shift) - prep.natural.z[k]
    if (dz < 0) cut -= dz * a
    else fill += dz * a
  }
  const extra = extraOf(prep)
  return { cut: cut + extra, fill: fill + extra }
}

/**
 * Cut and fill (m³) with the platforms `drop` picks left out: what the rest would dig and fill
 * without them. The difference from the whole is what those platforms add.
 */
export function volumesWithout(prep: PreparedEarthworks, drop: (p: PreparedPlatform) => boolean): { cut: number; fill: number } {
  return volumes(prepWithout(prep, drop), 0)
}

/**
 * The prepared earthworks with the platforms `drop` picks left out, without preparing the rest
 * again. Exact for platforms that give way to all the others (a driveway): the rest never read them.
 */
export function prepWithout(prep: PreparedEarthworks, drop: (p: PreparedPlatform) => boolean): PreparedEarthworks {
  const platforms = prep.platforms.filter(p => !drop(p))
  return { ...prep, platforms, anySoft: platforms.some(p => p.rank > 0), padAt: padOwners(platforms) }
}

/** Earth dug and put back that the finished ground doesn't show, all the platforms' together (m³). */
const extraOf = (prep: PreparedEarthworks) => prep.platforms.reduce((t, p) => t + (p.extra ?? 0), 0)

export function evaluateEarthworks(prep: PreparedEarthworks, shift = 0): EarthworksResult {
  const n = prep.natural
  const z = new Float32Array(n.z.length)
  const a = n.cell * n.cell
  let cut = 0
  let fill = 0
  let maxCut = 0
  let maxFill = 0
  let moved = 0
  const edges = new Set<number>()
  for (let k = 0; k < z.length; k++) {
    z[k] = designAt(prep, k, shift)
    if (!prep.inside[k]) continue
    const dz = z[k] - n.z[k]
    if (Math.abs(dz) > TOUCHED) moved++
    if (dz < 0) {
      cut -= dz * a
      maxCut = Math.max(maxCut, -dz)
    } else {
      fill += dz * a
      maxFill = Math.max(maxFill, dz)
    }
    if (Math.abs(dz) > 0.05 && prep.edgeNear[k] >= 0) edges.add(prep.edgeNear[k])
  }
  const extra = extraOf(prep)
  const grid = new Heightfield(n.x0, n.y0, n.cell, n.nx, n.ny, z)
  grid.natural = n
  return {
    grid,
    cut: cut + extra,
    fill: fill + extra,
    maxCut,
    maxFill,
    boundaryEdges: [...edges].sort((p, q) => p - q),
    disturbed: moved * a,
  }
}

/**
 * The boundary edges (by index) the earthworks run into, as EvaluateEarthworks gives them, worked
 * out only at the nodes next to the boundary: cheap enough to ask again with some platforms left out.
 */
export function boundaryEdgesOf(prep: PreparedEarthworks, shift = 0): number[] {
  const n = prep.natural
  const edges = new Set<number>()
  for (let k = 0; k < n.z.length; k++) {
    if (!prep.inside[k] || prep.edgeNear[k] < 0 || edges.has(prep.edgeNear[k])) continue
    if (Math.abs(designAt(prep, k, shift) - n.z[k]) > 0.05) edges.add(prep.edgeNear[k])
  }
  return [...edges].sort((p, q) => p - q)
}

/** Balancing shifts already found for these earthworks elsewhere (a background worker), so they aren't searched for again. */
const balances = new WeakMap<PreparedEarthworks, number | null>()

/** Note the balancing shift of `prep`, as balancingShift(prep) found it. */
export function rememberBalance(prep: PreparedEarthworks, shift: number | null) {
  balances.set(prep, shift)
}

/**
 * How far to raise (or lower) every platform (but fixed ones) so cut and fill balance, or null if they can't.
 *
 * A bisection on fill less cut. The finished ground at a node only rises as the platforms are
 * raised, so a node left natural at both ends of the bracket is natural everywhere between: it
 * adds nothing, and is dropped from the tries that follow. The sums are the same numbers in the
 * same order as volumes(), so the answer is the same one.
 */
export function balancingShift(prep: PreparedEarthworks, range = 6): number | null {
  if (range === 6 && balances.has(prep)) return balances.get(prep)!
  if (!prep.platforms.some(p => !p.fixed)) return null
  const a = prep.natural.cell * prep.natural.cell
  const g = prep.natural.z
  const extra = extraOf(prep)
  const nodes = new Int32Array(prep.inside.length)
  let count = 0
  for (let k = 0; k < prep.inside.length; k++) if (prep.inside[k]) nodes[count++] = k
  /** Fill less cut at shift `s`, and each node's change of level into `dz`. */
  const f = (s: number, dz: Float64Array) => {
    let cut = 0
    let fill = 0
    for (let n = 0; n < count; n++) {
      const k = nodes[n]
      const d = designAt(prep, k, s) - g[k]
      dz[n] = d
      if (d < 0) cut -= d * a
      else fill += d * a
    }
    return fill + extra - (cut + extra)
  }
  let lo = -range
  let hi = range
  let dLo = new Float64Array(count)
  let dHi = new Float64Array(count)
  let dMid = new Float64Array(count)
  if (f(lo, dLo) > 0 || f(hi, dHi) < 0) return null
  for (let i = 0; i < 40; i++) {
    // Drop the nodes natural at both ends.
    let kept = 0
    for (let n = 0; n < count; n++) {
      if (dLo[n] === 0 && dHi[n] === 0) continue
      nodes[kept] = nodes[n]
      dLo[kept] = dLo[n]
      dHi[kept] = dHi[n]
      kept++
    }
    count = kept
    const mid = (lo + hi) / 2
    if (f(mid, dMid) < 0) {
      lo = mid
      ;[dLo, dMid] = [dMid, dLo]
    } else {
      hi = mid
      ;[dHi, dMid] = [dMid, dHi]
    }
  }
  return (lo + hi) / 2
}
