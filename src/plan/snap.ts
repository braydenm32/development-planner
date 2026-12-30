import type { Vec2 } from '../lib/geom'
import { closestOnSegment } from './geometry'
import type { Wall } from './model'

/** Lines and points that aren't walls but snap like them: the sketch layer (src/sketch/geometry.ts sketchGuides). */
export interface Guides {
  points: Vec2[]
  segs: [Vec2, Vec2][]
}

export type SnapKind = 'end' | 'wall' | 'angle' | 'align' | 'grid' | 'free'

export interface SnapResult {
  p: Vec2
  kind: SnapKind
  /** Dashed guide lines to draw (alignment with other points). */
  guides: [Vec2, Vec2][]
  /** Snapped to another level's faint wall: its words, "Courtyard level wall", for the label by the pointer. */
  on?: string
}

/** Another level's walls, shown faintly, that drawing can snap to more weakly than this level's. */
export interface FaintWalls {
  walls: Wall[]
  /** What the snap says: "Courtyard level wall". */
  label: string
}

export interface SnapContext {
  walls: Wall[]
  /** Other points worth snapping to, e.g. the start of the chain being drawn. */
  points?: Vec2[]
  /** The previous point when drawing a line from it. */
  anchor?: Vec2 | null
  /** Snap distance in metres (a few screen pixels). */
  tol: number
  /** Turn snapping off (Alt held, or the Snapping switch off). */
  free?: boolean
  /** Keep the line from `anchor` square to the house, however far off the pointer is (Shift held). */
  ortho?: boolean
  /** The sketch layer: its points snap as wall ends do, and its lines as walls do. */
  guides?: Guides
  /** Other levels' faint walls: snapped to only where nothing on this level is, and from half as far. */
  faint?: FaintWalls[]
}

/** How much nearer a faint wall of another level has to be than one of this level's to be snapped to. */
const FAINT_REACH = 0.5

const round = (v: number, step: number) => Math.round(v / step) * step

/**
 * Where a typed length from `a` ends, towards the pointer at `toward`. The direction keeps to the
 * nearest 0/45/90° step, the same steps the pointer snaps to, so a hand slightly off square doesn't
 * skew the wall; `free` (snapping held off: Alt, or the Key's switch) follows the pointer exactly.
 */
export function typedLengthEnd(a: Vec2, toward: Vec2, len: number, free: boolean): Vec2 | null {
  const dx = toward[0] - a[0]
  const dy = toward[1] - a[1]
  if (!(len > 0) || Math.hypot(dx, dy) < 1e-6) return null
  const ang = free ? Math.atan2(dy, dx) : round(Math.atan2(dy, dx), Math.PI / 4)
  const c = Math.cos(ang)
  const s = Math.sin(ang)
  // Clean the zeros a cos/sin of a right angle leaves, so the wall is exactly square.
  const tidy = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v)
  return [a[0] + tidy(c) * len, a[1] + tidy(s) * len]
}

/**
 * Where a point drawn at `raw` goes. This level's walls, the points given and the sketch's guides
 * come first. Another level's faint walls (`faint`) are weaker: only where the point would
 * otherwise just step along an angle, line up or sit on the grid does one of their corners or
 * lines take it, and only from half as far (FAINT_REACH). Such a snap says whose wall it is (`on`):
 * a corner pulled onto a wall of another level with only a small marker to show for it surprised
 * people.
 */
export function snap(raw: Vec2, ctx: SnapContext): SnapResult {
  const own = snapTo(raw, ctx)
  if (ctx.free || !ctx.faint?.length || own.kind === 'end' || own.kind === 'wall') return own
  let best: SnapResult | null = null
  let bestD = Infinity
  for (const f of ctx.faint) {
    const s = snapTo(raw, { ...ctx, walls: f.walls, points: [], guides: undefined, faint: undefined, tol: ctx.tol * FAINT_REACH })
    if (s.kind !== 'end' && s.kind !== 'wall') continue
    const d = Math.hypot(s.p[0] - raw[0], s.p[1] - raw[1])
    if (d < bestD) {
      bestD = d
      best = { ...s, on: f.label }
    }
  }
  return best ?? own
}

function snapTo(raw: Vec2, ctx: SnapContext): SnapResult {
  // Square wins over free: Shift is asked for on purpose, and still means a straight line with snapping off.
  if (ctx.ortho && ctx.anchor) return square(raw, ctx.anchor, ctx)
  if (ctx.free) return { p: [round(raw[0], 0.001), round(raw[1], 0.001)], kind: 'free', guides: [] }

  const points: Vec2[] = [...ctx.walls.flatMap(w => [w.a, w.b]), ...(ctx.points ?? []), ...(ctx.guides?.points ?? [])]
  // Walls and sketch lines alike, for "stop on a line" and "onto a line".
  const lines: [Vec2, Vec2][] = [...ctx.walls.map(w => [w.a, w.b] as [Vec2, Vec2]), ...(ctx.guides?.segs ?? [])]

  // 1. Existing points
  let best: Vec2 | null = null
  let bestD = ctx.tol
  for (const q of points) {
    const d = Math.hypot(q[0] - raw[0], q[1] - raw[1])
    if (d < bestD) {
      bestD = d
      best = q
    }
  }
  if (best) return { p: [best[0], best[1]], kind: 'end', guides: [] }

  // 2. Along 0/45/90° from the previous point, stopping on walls or in line with other points
  const a = ctx.anchor
  if (a) {
    const dx = raw[0] - a[0]
    const dy = raw[1] - a[1]
    const len = Math.hypot(dx, dy)
    if (len > 1e-6) {
      const ang = Math.atan2(dy, dx)
      const step = Math.PI / 4
      const snapped = Math.round(ang / step) * step
      if (Math.abs(ang - snapped) < (6 * Math.PI) / 180) {
        const dir: Vec2 = [Math.cos(snapped), Math.sin(snapped)]
        const along = dx * dir[0] + dy * dir[1]
        let p: Vec2 = [a[0] + dir[0] * along, a[1] + dir[1] * along]
        // Stop on a wall the line crosses near the cursor: the nearest crossing, so a wall's face can be told from its centreline.
        const stop = nearestCrossing(a, dir, along, lines, ctx.tol)
        if (stop !== null) return { p: [a[0] + dir[0] * stop, a[1] + dir[1] * stop], kind: 'wall', guides: [] }
        // Line up with another point (same x or y), when the line is horizontal or vertical.
        const guides: [Vec2, Vec2][] = []
        if (Math.abs(dir[1]) < 1e-9 || Math.abs(dir[0]) < 1e-9) {
          const axis = Math.abs(dir[1]) < 1e-9 ? 0 : 1
          let bestAlign: Vec2 | null = null
          let bestAlignD = ctx.tol
          for (const q of points) {
            const d = Math.abs(q[axis] - p[axis])
            if (d < bestAlignD) {
              bestAlignD = d
              bestAlign = q
            }
          }
          if (bestAlign) {
            p = axis === 0 ? [bestAlign[0], p[1]] : [p[0], bestAlign[1]]
            guides.push([bestAlign, p])
            return { p, kind: 'align', guides }
          }
        }
        const l = round(along, 0.01)
        return { p: [a[0] + dir[0] * l, a[1] + dir[1] * l], kind: 'angle', guides }
      }
    }
  }

  // 3. Onto a wall's centreline, or a sketch line, in whole 10 mm steps from its start (draw-11)
  let wallBest: Vec2 | null = null
  let wallD = ctx.tol
  for (const [wa, wb] of lines) {
    const c = closestOnSegment(raw, wa, wb)
    if (c.dist < wallD) {
      wallD = c.dist
      wallBest = stepAlong(wa, wb, c.point)
    }
  }
  if (wallBest) return { p: wallBest, kind: 'wall', guides: [] }

  // 4. In line with other points horizontally and/or vertically
  let p: Vec2 = [raw[0], raw[1]]
  const guides: [Vec2, Vec2][] = []
  let lined: 0 | 1 = 0
  for (const axis of [0, 1] as const) {
    let bestQ: Vec2 | null = null
    let bestQD = ctx.tol
    for (const q of points) {
      const d = Math.abs(q[axis] - raw[axis])
      if (d < bestQD) {
        bestQD = d
        bestQ = q
      }
    }
    if (bestQ) {
      p = axis === 0 ? [bestQ[0], p[1]] : [p[0], bestQ[1]]
      guides.push([bestQ, p])
      lined = axis
    }
  }
  if (guides.length) {
    // In line one way only: the other is free, and goes in whole 10 mm steps from the point it's in line with.
    if (guides.length === 1) {
      const free = lined === 0 ? 1 : 0
      const from = guides[0][0][free]
      p[free] = from + round(raw[free] - from, 0.01)
    }
    for (const g of guides) g[1] = p
    return { p, kind: 'align', guides }
  }

  // 5. A 50 mm grid
  return { p: [round(raw[0], 0.05), round(raw[1], 0.05)], kind: 'grid', guides: [] }
}

/** The point on a line nearest `p` that is a whole number of 10 mm steps from its start `a` (or its far end, when that is nearer than the last step). */
function stepAlong(a: Vec2, b: Vec2, p: Vec2): Vec2 {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (len < 1e-9) return p
  const along = Math.hypot(p[0] - a[0], p[1] - a[1])
  const t = Math.min(round(along, 0.01), len) / len
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

/** How far along the ray from `a` the line crossing nearest the cursor (at `along`) is, within `tol` of it; or null. */
function nearestCrossing(a: Vec2, dir: Vec2, along: number, lines: [Vec2, Vec2][], tol: number): number | null {
  let best: number | null = null
  let bestD = tol
  for (const [wa, wb] of lines) {
    const hit = rayHitsSegment(a, dir, wa, wb)
    if (hit === null || hit <= 1e-6) continue
    const d = Math.abs(hit - along)
    if (d < bestD) {
      bestD = d
      best = hit
    }
  }
  return best
}

/**
 * Shift held: the line from the anchor stays along the house's x or y, whichever the pointer is
 * nearer. Along it, it still ends on a point or a wall it meets, or in line with another point;
 * with snapping off (`free`) it ends where the pointer is.
 */
function square(raw: Vec2, a: Vec2, ctx: SnapContext): SnapResult {
  const dx = raw[0] - a[0]
  const dy = raw[1] - a[1]
  const axis = Math.abs(dx) >= Math.abs(dy) ? 0 : 1
  const dir: Vec2 = axis === 0 ? [dx < 0 ? -1 : 1, 0] : [0, dy < 0 ? -1 : 1]
  const along = Math.abs(axis === 0 ? dx : dy)
  const at = (l: number): Vec2 => [a[0] + dir[0] * l, a[1] + dir[1] * l]
  if (ctx.free) return { p: at(round(along, 0.001)), kind: 'angle', guides: [] }
  const points: Vec2[] = [...ctx.walls.flatMap(w => [w.a, w.b]), ...(ctx.points ?? []), ...(ctx.guides?.points ?? [])]
  const lines: [Vec2, Vec2][] = [...ctx.walls.map(w => [w.a, w.b] as [Vec2, Vec2]), ...(ctx.guides?.segs ?? [])]
  // A point that is on the line already (the start of the run, a wall's end).
  let end: Vec2 | null = null
  let endD = ctx.tol
  for (const q of points) {
    if (Math.abs(q[1 - axis] - a[1 - axis]) > 1e-6) continue
    const d = Math.abs((q[axis] - a[axis]) * dir[axis] - along)
    if (d < endD && (q[axis] - a[axis]) * dir[axis] > 1e-6) {
      endD = d
      end = q
    }
  }
  if (end) return { p: [end[0], end[1]], kind: 'end', guides: [] }
  const stop = nearestCrossing(a, dir, along, lines, ctx.tol)
  if (stop !== null) return { p: at(stop), kind: 'wall', guides: [] }
  // In line with another point, across the line.
  let align: Vec2 | null = null
  let alignD = ctx.tol
  for (const q of points) {
    const d = Math.abs((q[axis] - a[axis]) * dir[axis] - along)
    if (d < alignD) {
      alignD = d
      align = q
    }
  }
  if (align) {
    const p: Vec2 = axis === 0 ? [align[0], a[1]] : [a[0], align[1]]
    return { p, kind: 'align', guides: [[align, p]] }
  }
  return { p: at(round(along, 0.01)), kind: 'angle', guides: [] }
}

/** Distance along the ray a + t*dir to segment pq, or null. */
function rayHitsSegment(a: Vec2, dir: Vec2, p: Vec2, q: Vec2): number | null {
  const e: Vec2 = [q[0] - p[0], q[1] - p[1]]
  const den = dir[0] * e[1] - dir[1] * e[0]
  if (Math.abs(den) < 1e-9) return null
  const ap: Vec2 = [p[0] - a[0], p[1] - a[1]]
  const t = (ap[0] * e[1] - ap[1] * e[0]) / den
  const s = (ap[0] * dir[1] - ap[1] * dir[0]) / den
  if (s < -1e-9 || s > 1 + 1e-9) return null
  return t
}
