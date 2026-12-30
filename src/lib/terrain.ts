import { bounds, perimeter, pointInPolygon, signedArea, type Vec2 } from './geom'
import type { Survey } from './survey'
import { Tin } from './tin'

/** Regular grid of heights over the site, in the survey's local frame. */
export class Heightfield {
  readonly x0: number
  readonly y0: number
  readonly cell: number
  readonly nx: number
  readonly ny: number
  readonly z: Float32Array
  /**
   * For finished ground worked out from natural ground (evaluateEarthworks), that natural ground:
   * where the two agree the ground is untouched. Missing on natural ground itself.
   */
  natural?: Heightfield

  constructor(x0: number, y0: number, cell: number, nx: number, ny: number, z: Float32Array) {
    this.x0 = x0
    this.y0 = y0
    this.cell = cell
    this.nx = nx
    this.ny = ny
    this.z = z
  }

  at(i: number, j: number): number {
    return this.z[j * this.nx + i]
  }

  /** Bilinear height at (x, y), clamped to the grid. */
  sample(x: number, y: number): number {
    const fx = Math.min(Math.max((x - this.x0) / this.cell, 0), this.nx - 1)
    const fy = Math.min(Math.max((y - this.y0) / this.cell, 0), this.ny - 1)
    const i = Math.min(Math.floor(fx), this.nx - 2)
    const j = Math.min(Math.floor(fy), this.ny - 2)
    const tx = fx - i
    const ty = fy - j
    const a = this.at(i, j)
    const b = this.at(i + 1, j)
    const c = this.at(i, j + 1)
    const d = this.at(i + 1, j + 1)
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty
  }
}

export interface SiteStats {
  area: number
  perimeter: number
  minRL: number
  maxRL: number
  /** Mean slope across the site, as a percentage. */
  meanSlopePct: number
  /**
   * The steepest ground on the site, as a percentage: the 95th percentile of the grid's cell
   * slopes, so the steepest twentieth of the lot. Not the single steepest cell, because one
   * cell is easily a spike: a long thin triangle along the edge of scattered points, or a spot
   * level pinned back into the smoothed ground, can read three times the slope around it.
   */
  maxSlopePct: number
  /** Compass bearing (degrees, 0 = north) the site generally falls towards. */
  fallBearing: number
}

export interface Terrain {
  grid: Heightfield
  stats: SiteStats
}

export interface TerrainOptions {
  /** Grid spacing in metres; chosen automatically when omitted. */
  cellSize?: number
  /**
   * Light smoothing passes. A TIN built from contour vertices alone has flat
   * "terraces" where a triangle's corners all sit on one contour; a couple of
   * passes of a small blur removes them while moving heights by millimetres.
   */
  smoothPasses?: number
  /**
   * Pull the ground back towards surveyed spot levels that the grid and smoothing miss by
   * more than SPOT_TOLERANCE (see honourSpotLevels). On unless set to false.
   */
  honourSpots?: boolean
}

/** A spot level the modelled ground misses by more than this (m) is pulled halfway back to it. */
export const SPOT_TOLERANCE = 0.05
/** How far (m) round a spot level that correction is blended out, so no step appears in the ground. */
export const SPOT_REACH = 1.5

/**
 * A spot level that sits above or below its contours is honoured exactly by the TIN, but the
 * grid it is sampled onto and the light smoothing pull it back towards them. Where the
 * modelled ground misses a spot level by more than SPOT_TOLERANCE, set the ground there to the
 * average of the surveyed level and the smoothed surface, blending the change out smoothly
 * over SPOT_REACH. Spot levels close together that agree (a mound shot by several) are solved
 * together, a few rounds over: each round measures every spot on the same grid and averages
 * the corrections where they overlap, so they never add up past what any spot asks for.
 * Spot levels close together that the ground misses in opposite directions (the foot and top
 * of a wall, a kerb and its gutter, the scatter in a dense points file) are left to the TIN:
 * pulling each towards its own level would dig a hollow beside one and raise a hump beside the other.
 */
function honourSpotLevels(grid: Heightfield, spots: { x: number; y: number; z: number }[]): void {
  const { x0, y0, cell, nx, ny, z } = grid
  type Missed = { x: number; y: number; target: number; miss: number }
  const missed: Missed[] = []
  for (const s of spots) {
    const g = grid.sample(s.x, s.y)
    if (Math.abs(g - s.z) > SPOT_TOLERANCE) missed.push({ x: s.x, y: s.y, target: (g + s.z) / 2, miss: s.z - g })
  }
  // Missed spots in SPOT_REACH squares, to find each one's neighbours quickly.
  const square = (v: number) => Math.floor(v / SPOT_REACH)
  const squares = new Map<string, Missed[]>()
  for (const s of missed) {
    const k = `${square(s.x)},${square(s.y)}`
    const b = squares.get(k)
    if (b) b.push(s)
    else squares.set(k, [s])
  }
  const torn = (s: Missed) => {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const q of squares.get(`${square(s.x) + dx},${square(s.y) + dy}`) ?? []) {
          if (q !== s && Math.sign(q.miss) !== Math.sign(s.miss) && Math.hypot(q.x - s.x, q.y - s.y) < SPOT_REACH) return true
        }
      }
    }
    return false
  }
  const targets = missed.filter(s => !torn(s))
  if (!targets.length) return
  const r = Math.ceil(SPOT_REACH / cell)
  const sum = new Float64Array(nx * ny)
  const weight = new Float64Array(nx * ny)
  for (let round = 0; round < 6; round++) {
    sum.fill(0)
    weight.fill(0)
    // Every spot measured on the same grid first, then the corrections averaged where they overlap.
    const corrections = targets.map(t => t.target - grid.sample(t.x, t.y))
    let moved = false
    targets.forEach((t, k) => {
      const c = corrections[k]
      if (Math.abs(c) < 1e-4) return
      moved = true
      const ci = (t.x - x0) / cell
      const cj = (t.y - y0) / cell
      for (let j = Math.max(0, Math.floor(cj) - r); j <= Math.min(ny - 1, Math.ceil(cj) + r); j++) {
        for (let i = Math.max(0, Math.floor(ci) - r); i <= Math.min(nx - 1, Math.ceil(ci) + r); i++) {
          const d = Math.hypot((i - ci) * cell, (j - cj) * cell) / SPOT_REACH
          if (d >= 1) continue
          const w = (1 - d * d) ** 2
          sum[j * nx + i] += w * c
          weight[j * nx + i] += w
        }
      }
    })
    if (!moved) break
    // A lone spot's correction fades out over SPOT_REACH as before; where several overlap, their average.
    for (let n = 0; n < z.length; n++) if (weight[n] > 0) z[n] += sum[n] / Math.max(1, weight[n])
  }
}

export function terrainPoints(survey: Survey): { x: number; y: number; z: number }[] {
  const pts: { x: number; y: number; z: number }[] = []
  // Contours worked out from the ground say nothing new about it: the ground is made from what was measured.
  if (!survey.madeContours) for (const c of survey.contours) for (const p of c.pts) pts.push({ x: p[0], y: p[1], z: p[2] })
  for (const p of survey.levels) pts.push(p)
  return pts
}

/**
 * The most nodes the ground's grid is given. The grid covers the block's whole box, so a block that
 * is a long thin sliver across it (one stray point at 0, 0 in a survey with no boundary makes one)
 * would otherwise ask for tens of millions and hang the page each time the project opened.
 */
export const MAX_GRID_NODES = 1_000_000

function autoCellSize(boundary: Vec2[]): number {
  const area = Math.abs(signedArea(boundary))
  // Aim for at most ~200k grid nodes on the block; never finer than 0.25 m.
  const cell = Math.max(0.25, Math.ceil(Math.sqrt(area / 200_000) * 20) / 20)
  const b = bounds(boundary)
  const [w, h] = [b.maxX - b.minX, b.maxY - b.minY]
  if ((w / cell + 4) * (h / cell + 4) <= MAX_GRID_NODES) return cell
  // Coarser, so the box fits the cap (a box long one way only by its length).
  return Math.max(cell, Math.sqrt((w * h) / MAX_GRID_NODES) * 1.01, (Math.max(w, h) * 8) / MAX_GRID_NODES)
}

function smooth(z: Float32Array, nx: number, ny: number): Float32Array {
  const out = new Float32Array(z.length)
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      // The outer ring of cells (the margin outside the block) keeps its value: half a kernel there
      // would pull a slope's edge towards the middle, and a block's lowest corner read 10 to 30 mm high.
      if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) {
        out[j * nx + i] = z[j * nx + i]
        continue
      }
      let sum = 0
      let n = 0
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj
        if (jj < 0 || jj >= ny) continue
        for (let di = -1; di <= 1; di++) {
          const ii = i + di
          if (ii < 0 || ii >= nx) continue
          // centre weighted 4, edges 2, corners 1
          const w = (di === 0 ? 2 : 1) * (dj === 0 ? 2 : 1)
          sum += z[jj * nx + ii] * w
          n += w
        }
      }
      out[j * nx + i] = sum / n
    }
  }
  return out
}

export function buildTerrain(survey: Survey, opts: TerrainOptions = {}): Terrain {
  const tin = new Tin(terrainPoints(survey))
  const cell = opts.cellSize ?? autoCellSize(survey.boundary)
  const b = bounds(survey.boundary)
  // One cell of margin so the boundary is always strictly inside the grid.
  const x0 = Math.floor(b.minX / cell) * cell - cell
  const y0 = Math.floor(b.minY / cell) * cell - cell
  const nx = Math.ceil((b.maxX - x0) / cell) + 2
  const ny = Math.ceil((b.maxY - y0) / cell) + 2

  let z: Float32Array = new Float32Array(nx * ny)
  for (let j = 0; j < ny; j++) {
    // Serpentine order keeps the TIN walk short between samples.
    for (let k = 0; k < nx; k++) {
      const i = j % 2 ? nx - 1 - k : k
      z[j * nx + i] = tin.heightAt(x0 + i * cell, y0 + j * cell)
    }
  }
  for (let p = 0; p < (opts.smoothPasses ?? 2); p++) z = smooth(z, nx, ny)

  const grid = new Heightfield(x0, y0, cell, nx, ny, z)
  if (opts.honourSpots !== false) honourSpotLevels(grid, survey.levels)
  return { grid, stats: siteStats(grid, survey.boundary) }
}

/** Which cell slope counts as 'Steepest' (see SiteStats.maxSlopePct). */
const STEEPEST_PERCENTILE = 0.95

function siteStats(grid: Heightfield, boundary: Vec2[]): SiteStats {
  let minRL = Infinity
  let maxRL = -Infinity
  let slopeSum = 0
  const slopes: number[] = []
  let n = 0
  let gx = 0
  let gy = 0
  const { nx, ny, cell } = grid
  for (let j = 1; j < ny - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      const x = grid.x0 + i * cell
      const y = grid.y0 + j * cell
      if (!pointInPolygon(x, y, boundary)) continue
      const h = grid.at(i, j)
      if (h < minRL) minRL = h
      if (h > maxRL) maxRL = h
      const dx = (grid.at(i + 1, j) - grid.at(i - 1, j)) / (2 * cell)
      const dy = (grid.at(i, j + 1) - grid.at(i, j - 1)) / (2 * cell)
      const s = Math.hypot(dx, dy)
      slopeSum += s
      slopes.push(s)
      gx += dx
      gy += dy
      n++
    }
  }
  // The block runs right to its boundary: the lowest and highest ground are often on it (a corner),
  // which the cells inside miss by up to a cell. Walked every half metre, as the stormwater's low
  // point is, so "Levels" and "Low point of the block" agree, and a sketch's fall reads as typed.
  boundary.forEach((a, k) => {
    const b = boundary[(k + 1) % boundary.length]
    // (A side of over 10 km is a stray point's, and is walked in bigger steps.)
    const steps = Math.min(20_000, Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)))
    for (let i = 0; i < steps; i++) {
      const h = grid.sample(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps)
      if (!Number.isFinite(h)) continue
      if (h < minRL) minRL = h
      if (h > maxRL) maxRL = h
    }
  })
  const steep = Float64Array.from(slopes).sort()
  const maxSlope = steep.length ? steep[Math.floor(STEEPEST_PERCENTILE * (steep.length - 1))] : 0
  // Downhill is the negative gradient; bearing measured clockwise from north (+y).
  const bearing = (Math.atan2(-gx, -gy) * 180) / Math.PI
  return {
    area: Math.abs(signedArea(boundary)),
    perimeter: perimeter(boundary),
    minRL,
    maxRL,
    meanSlopePct: n ? (slopeSum / n) * 100 : 0,
    maxSlopePct: maxSlope * 100,
    fallBearing: (bearing + 360) % 360,
  }
}

/** Which of the eight compass points a bearing (degrees from north, any angle) is nearest: 0 north to 7 north-west. */
const compassIndex = (deg: number) => ((Math.round(deg / 45) % 8) + 8) % 8

/** A bearing in words, for any angle (negative, or past a full turn): "north-east". */
export function bearingName(deg: number): string {
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][compassIndex(deg)]
}

/** A bearing as its compass point's letters, as the tree schedule writes it: "NE". */
export function bearingShort(deg: number): string {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][compassIndex(deg)]
}
