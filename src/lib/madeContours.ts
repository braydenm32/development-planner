// Contours for a survey that has none of its own: spot levels from a CSV or LandXML file (or a DXF
// of points). Without them the plan shows colour bands only, 3D shows dots, the key lists a
// Contour that isn't there and Pick a contour has nothing to pick. So they're worked out from the
// ground the levels already make (the terrain grid, never a second surface), at a step that suits
// the block's fall, and marked as made here so nothing claims the file had them. They are made from
// the survey each time it is read, so a project saved before they existed gets them too, and
// nothing the app calculates reads them (terrainPoints leaves them out).

import { contourInterval } from '../plan/finishedContours'
import { superlevel } from '../plan/groundOverlay'
import { convexHull, pointInPolygon, type Vec2 } from './geom'
import type { Contour, Survey, SurveyPoint } from './survey'
import { SPOT_REACH, type Heightfield } from './terrain'

/** The layer name made contours carry, where a layer is shown. */
export const MADE_LAYER = 'Contours from the spot levels'

/** The most grid points the lines are traced over: a bigger grid is read at wider steps, so a very large block is as quick. */
export const MAX_TRACE_NODES = 60_000
/** The most levels drawn: past this the step between them widens (one mistyped RL would otherwise ask for thousands). */
const MAX_LEVELS = 50
/** Ground that rises and falls less than this (m) is level as far as spot levels can tell: no contours. */
const LEVEL_GROUND = 0.1

/**
 * The step between made contours, and between the major (labelled) ones, for a block with this much
 * fall (m): 0.5 m and 1 m on most, closer on a nearly level block so there are lines to read, wider
 * on a steep one so they don't crowd.
 */
export function madeInterval(range: number): { minor: number; major: number } {
  if (range < 1) return { minor: 0.1, major: 0.5 }
  if (range < 2.5) return { minor: 0.25, major: 0.5 }
  if (range <= 20) return { minor: 0.5, major: 1 }
  if (range <= 40) return { minor: 1, major: 5 }
  if (range <= 100) return { minor: 2, major: 10 }
  let minor = 5
  while (range / minor > MAX_LEVELS) minor *= 2
  return { minor, major: minor * 5 }
}

const length = (pts: readonly (readonly [number, number, ...number[]])[]) => pts.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0)

/** The ground's heights as the lines are traced over them: every grid point, or evenly spaced ones on a very large grid. */
interface Traced {
  x0: number
  y0: number
  /** Steps (m) across and up. */
  dx: number
  dy: number
  nx: number
  ny: number
  z: Float64Array
}

function traced(grid: Heightfield): Traced {
  const { x0, y0, cell, nx, ny } = grid
  if (nx * ny <= MAX_TRACE_NODES) return { x0, y0, dx: cell, dy: cell, nx, ny, z: Float64Array.from(grid.z) }
  const s = Math.sqrt((nx * ny) / MAX_TRACE_NODES)
  const mx = Math.max(2, Math.floor(nx / s))
  const my = Math.max(2, Math.floor(ny / s))
  const dx = ((nx - 1) * cell) / (mx - 1)
  const dy = ((ny - 1) * cell) / (my - 1)
  const z = new Float64Array(mx * my)
  for (let j = 0; j < my; j++) for (let i = 0; i < mx; i++) z[j * mx + i] = grid.sample(x0 + i * dx, y0 + j * dy)
  return { x0, y0, dx, dy, nx: mx, ny: my, z }
}

/** The grid cell (x, y) is in and what each of its corners counts for there, on the triangles the lines are traced across; null off the grid. */
function cornersAt(t: Traced, x: number, y: number): [number, number][] | null {
  const fx = (x - t.x0) / t.dx
  const fy = (y - t.y0) / t.dy
  if (!(fx >= 0 && fy >= 0 && fx <= t.nx - 1 && fy <= t.ny - 1)) return null
  const i = Math.min(Math.floor(fx), t.nx - 2)
  const j = Math.min(Math.floor(fy), t.ny - 2)
  const [u, v] = [fx - i, fy - j]
  const n = j * t.nx + i
  return v <= u
    ? [[n, 1 - u], [n + 1, u - v], [n + t.nx + 1, v]]
    : [[n, 1 - v], [n + t.nx, v - u], [n + t.nx + 1, u]]
}

/**
 * The modelled ground is lightly smoothed, so it can miss a spot level by a few centimetres (more
 * at a sharp hump), and a contour could then pass the wrong side of the point it was made from. Where
 * one would, the heights the lines are traced over (a copy: the ground itself is never touched) are
 * brought to the surveyed level at that point, fading out before the next point or over SPOT_REACH.
 */
function keepSides(t: Traced, spots: SurveyPoint[], minor: number): void {
  const step = Math.max(t.dx, t.dy)
  const reach = Math.max(SPOT_REACH, step * 2.5)
  const heightAt = (at: [number, number][]) => at.reduce((s, [n, w]) => s + t.z[n] * w, 0)
  const wrong = (at: [number, number][], z: number) => {
    const g = heightAt(at)
    const [lo, hi] = g < z ? [g, z] : [z, g]
    return hi - lo > 1e-9 && Math.ceil(lo / minor - 1e-9) * minor <= hi + 1e-9
  }
  const on = spots.flatMap(s => {
    const at = cornersAt(t, s.x, s.y)
    return at ? [{ s, at }] : []
  })
  if (!on.some(p => wrong(p.at, p.s.z))) return

  // The points in squares, to find each one's nearest neighbour quickly.
  const squares = new Map<string, SurveyPoint[]>()
  const square = (v: number) => Math.floor(v / reach)
  for (const { s } of on) {
    const k = `${square(s.x)},${square(s.y)}`
    const b = squares.get(k)
    if (b) b.push(s)
    else squares.set(k, [s])
  }
  const room = (s: SurveyPoint) => {
    let r = reach
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const q of squares.get(`${square(s.x) + a},${square(s.y) + b}`) ?? []) {
          const d = Math.hypot(q.x - s.x, q.y - s.y)
          if (d > 1e-3) r = Math.min(r, d)
        }
    return Math.max(r, step * 1.5)
  }

  // Bringing one point right can tip a close neighbour, so a few rounds over.
  for (let round = 0; round < 8; round++) {
    let moved = false
    for (const { s, at } of on) {
      if (!wrong(at, s.z)) continue
      moved = true
      const r = room(s)
      const weight = (n: number) => {
        const d = Math.hypot(t.x0 + (n % t.nx) * t.dx - s.x, t.y0 + Math.floor(n / t.nx) * t.dy - s.y) / r
        return d < 1 ? (1 - d * d) ** 2 : 0
      }
      const here = at.reduce((sum, [n, w]) => sum + weight(n) * w, 0)
      const by = (s.z - heightAt(at)) / here
      const i0 = Math.max(0, Math.ceil((s.x - r - t.x0) / t.dx))
      const i1 = Math.min(t.nx - 1, Math.floor((s.x + r - t.x0) / t.dx))
      const j0 = Math.max(0, Math.ceil((s.y - r - t.y0) / t.dy))
      const j1 = Math.min(t.ny - 1, Math.floor((s.y + r - t.y0) / t.dy))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) t.z[j * t.nx + i] += by * weight(j * t.nx + i)
    }
    if (!moved) return
  }
}

/** The parts of a line inside a convex outline (anticlockwise), cut where it crosses. */
function within(line: Vec2[], hull: Vec2[]): Vec2[][] {
  const runs: Vec2[][] = []
  let cur: Vec2[] = []
  const flush = () => {
    if (cur.length > 1) runs.push(cur)
    cur = []
  }
  for (let k = 0; k + 1 < line.length; k++) {
    const a = line[k]
    const b = line[k + 1]
    let from = 0
    let to = 1
    for (let i = 0; i < hull.length && from < to; i++) {
      const p = hull[i]
      const q = hull[(i + 1) % hull.length]
      const side = (r: Vec2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
      const sa = side(a)
      const sb = side(b)
      if (sa >= 0 && sb >= 0) continue
      if (sa < 0 && sb < 0) to = from
      else if (sa < 0) from = Math.max(from, sa / (sa - sb))
      else to = Math.min(to, sa / (sa - sb))
    }
    if (from >= to) {
      flush()
      continue
    }
    const at = (f: number): Vec2 => (f === 0 ? a : f === 1 ? b : [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f])
    if (from > 0) flush()
    if (!cur.length) cur.push(at(from))
    cur.push(at(to))
    if (to < 1) flush()
  }
  flush()
  // A loop cut partway round: its start and end are one run.
  const same = (p: Vec2, q: Vec2) => p[0] === q[0] && p[1] === q[1]
  const last = runs[runs.length - 1]
  if (runs.length > 1 && same(line[0], line[line.length - 1]) && same(runs[0][0], line[0]) && same(last[last.length - 1], line[0])) {
    runs[0] = [...last, ...runs[0].slice(1)]
    runs.pop()
  }
  return runs
}

/** Contours of the ground the spot levels cover, from the terrain grid, and the step between them. */
export function contoursFromGrid(grid: Heightfield, { boundary, levels }: Pick<Survey, 'boundary' | 'levels'>): { contours: Contour[]; minor: number; major: number } {
  // Past the outermost points the ground is only carried on flat: nothing was measured there, so nothing is drawn.
  const hull = convexHull(levels.map((p): Vec2 => [p.x, p.y]))
  const t = traced(grid)
  let lo = Infinity
  let hi = -Infinity
  for (let j = 0; j < t.ny; j++)
    for (let i = 0; i < t.nx; i++) {
      const z = t.z[j * t.nx + i]
      if (z >= lo && z <= hi) continue
      const x = t.x0 + i * t.dx
      const y = t.y0 + j * t.dy
      if (!pointInPolygon(x, y, boundary) || !pointInPolygon(x, y, hull)) continue
      lo = Math.min(lo, z)
      hi = Math.max(hi, z)
    }
  let { minor, major } = madeInterval(hi - lo)
  if (!(hi - lo >= LEVEL_GROUND)) return { contours: [], minor, major }
  // A nearly level block can lie between two labelled levels: then every line is labelled, as there are only a few.
  if (Math.ceil(lo / major) * major > hi) major = minor
  keepSides(t, levels, minor)
  const contours: Contour[] = []
  for (let k = Math.ceil(lo / minor); k * minor <= hi; k++) {
    // Rounded so 45.5 is 45.5, not 45.49999.
    const z = Math.round(k * minor * 1000) / 1000
    const isMajor = Math.abs(z / major - Math.round(z / major)) < 1e-6
    for (const line of superlevel(t.z, t.nx, t.ny, z).lines)
      for (const run of within(line.map(([u, v]): Vec2 => [t.x0 + u * t.dx, t.y0 + v * t.dy]), hull)) {
        // Scraps of a couple of cells are the grid's noise on nearly level ground.
        if (length(run) < 2 * grid.cell) continue
        contours.push({ layer: MADE_LAYER, z, major: isMajor, pts: run.map(([x, y]) => [x, y, z]) })
      }
  }
  return { contours, minor, major }
}

/** The survey with contours made from the ground when it has none of its own (the same survey when it has). */
export function withMadeContours(survey: Survey, grid: Heightfield): Survey {
  if (survey.contours.length) return survey
  const { contours, minor, major } = contoursFromGrid(grid, survey)
  return contours.length ? { ...survey, contours, madeContours: { minor, major } } : survey
}

/** The shortest made contour (m) that carries its level: round a single high or low point the number would be bigger than the line. */
const LABEL_LENGTH = 4

/** Does this contour carry its level? The major ones do, but for the smallest loops round one point where they were worked out here. */
export const labelsContour = (survey: Survey, c: Contour): boolean => c.major && (!survey.madeContours || length(c.pts) >= LABEL_LENGTH)

/** What the plan's key says of made contours: "Contours every 500 mm, worked out from the spot levels, not surveyed". */
export function madeContoursText(survey: Survey): string {
  const { minor } = contourInterval(survey)
  return `Contours every ${minor < 1 ? `${Math.round(minor * 1000)} mm` : `${minor} m`}, worked out from the spot levels, not surveyed`
}
