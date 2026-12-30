// Where words go on a printed sheet. Each label has places it could go, the one it likes best
// first; it takes the first that is clear of the words already on the sheet and of the lines and
// things it shouldn't cross, or the least crowded one when there is no clear place. A label is
// never left off for want of room unless its sheet says so.

import { pointInPolygon } from '../lib/geom'
import { textBoxes, textWidth, type Box, type Font, type PdfPage, type RGB } from './pdfWriter'

/** A point on the paper (mm). */
export type Pt = [number, number]

/** Do two boxes touch, or come within half a millimetre? */
export const overlaps = (a: Box, b: Box) => a[0] < b[2] + 0.5 && a[2] + 0.5 > b[0] && a[1] < b[3] + 0.5 && a[3] + 0.5 > b[1]

/** Is each of these boxes clear of every one already taken? */
export const clearOf = (taken: readonly Box[], ...boxes: Box[]) => boxes.every(b => !taken.some(t => overlaps(t, b)))

/** Does the line from a to b, drawn `half` thick each side, run through the box? */
export function lineThroughBox(a: Pt, b: Pt, half: number, box: Box): boolean {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  let t0 = 0
  let t1 = 1
  for (const [q, d] of [
    [a[0] - (box[0] - half), -dx],
    [box[2] + half - a[0], dx],
    [a[1] - (box[1] - half), -dy],
    [box[3] + half - a[1], dy],
  ]) {
    if (Math.abs(d) < 1e-12) {
      if (q < 0) return false
      continue
    }
    const t = q / d
    if (d < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
  }
  return t0 <= t1
}

/** Does the edge of this ring run through the box? */
const edgeThrough = (ring: Pt[], box: Box, half = 0.1) => ring.some((p, i) => lineThroughBox(p, ring[(i + 1) % ring.length], half, box))
const middle = (b: Box): Pt => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
/** Is the whole box inside the ring? */
const within = (ring: Pt[], b: Box) => pointInPolygon(...middle(b), ring) && !edgeThrough(ring, b)

/** A way to set a label, and what it costs beside the one it likes best. */
export interface Layout {
  lines: LabelLine[]
  cost: number
}

/** The words of a label: each line's text, and how far its baseline is above or below the label's point (mm). */
export interface LabelLine {
  dy: number
  text: string
  size: number
  font?: Font
  color?: RGB
}

/** Words cost more to print over than anything; then leaving the ground they name, then a thing or line in the way. */
export const OVER_WORDS = 1000
const OUTSIDE = 200
const CROSSED = 10
/** Room between words and what they keep clear of (mm). */
const AIR = 0.7

/** What is on a sheet that its labels keep clear of. */
export class LabelSheet {
  /** Every line of text on the page, including those drawn before this began. */
  readonly pg: PdfPage
  private readonly lines: { pts: Pt[]; half: number }[] = []
  private readonly things: Pt[][] = []
  private readonly fills: { ring: Pt[]; color: RGB }[] = []
  /** Places kept for words not drawn yet. */
  readonly kept: Box[] = []

  constructor(pg: PdfPage) {
    this.pg = pg
  }

  /** A line labels keep off, drawn `half` mm thick each side. */
  line(a: Pt, b: Pt, half = 0.2) {
    this.lines.push({ pts: [a, b], half })
  }
  /** A run of lines, one thing in the way however many of them are crossed: a door's swing, a roof's edge. */
  path(pts: Pt[], close = false) {
    if (pts.length > 1) this.lines.push({ pts: close ? [...pts, pts[0]] : pts, half: 0.2 })
  }
  /** A thing labels keep off altogether: a piece of furniture, a stair. */
  thing(ring: Pt[]) {
    if (ring.length > 2) this.things.push(ring)
  }
  /** Ground filled in a colour, for the patch behind a label on it. */
  fill(ring: Pt[], color: RGB) {
    this.fills.push({ ring, color })
  }
  /** Under a fill, so a label for what is there (a contour) has nothing to sit on. */
  hidden(p: Pt): boolean {
    return this.fills.some(f => pointInPolygon(p[0], p[1], f.ring))
  }
  /** The colour under a point: the last fill over it, or the paper's white. */
  under(p: Pt): RGB {
    for (let i = this.fills.length - 1; i >= 0; i--) if (pointInPolygon(p[0], p[1], this.fills[i].ring)) return this.fills[i].color
    return [1, 1, 1]
  }

  overWords(boxes: Box[]): boolean {
    return !clearOf(this.kept, ...boxes) || !clearOf(this.pg.words, ...boxes)
  }

  /** How crowded these boxes are: 0 for a clear place. */
  cost(boxes: Box[]): number {
    let c = this.overWords(boxes) ? OVER_WORDS : 0
    // A little air round the words, so they don't touch what they are clear of.
    for (const { pts, half } of this.lines) if (pts.some((p, i) => i > 0 && boxes.some(b => lineThroughBox(pts[i - 1], p, half + AIR, b)))) c += CROSSED
    for (const t of this.things) if (boxes.some(b => edgeThrough(t, b, AIR) || pointInPolygon(...middle(b), t))) c += CROSSED
    return c
  }

  /** The best of the places offered, the first of those as good as each other. Null when `limit` or more is wrong with them all. */
  best<T>(places: Iterable<T>, boxes: (at: T) => Box[], extra: (at: T, boxes: Box[]) => number = () => 0, limit = Infinity): { at: T; cost: number } | null {
    let best: { at: T; cost: number } | null = null
    for (const at of places) {
      const bs = boxes(at)
      const add = extra(at, bs)
      if (add >= (best?.cost ?? limit)) continue
      const cost = add + this.cost(bs)
      if (cost < (best?.cost ?? limit)) best = { at, cost }
      if (!best || best.cost > 0) continue
      break
    }
    return best
  }

  /**
   * One line of words along the line from a to b, `offsets` mm off it (to its left; negative to its
   * right), at the middle or slid along it to where it reads. Says whether it drew: not when the
   * line is shorter than the words, or when `limit` rules every place out (with `middle`, every place at the middle).
   */
  along(a: Pt, b: Pt, text: string, size: number, color: RGB, offsets: number[], o: { extra?: (boxes: Box[]) => number; limit?: number; back?: boolean; middle?: boolean } = {}): boolean {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const w = textWidth(text, size)
    if (len < w + 2) return false
    const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
    let angle = (Math.atan2(u[1], u[0]) * 180) / Math.PI
    while (angle > 90) angle -= 180
    while (angle <= -90) angle += 180
    const place = { angle, align: 'center', baseline: 'middle' } as const
    const slide = (len - w) / 2 - 1
    const boxes = (p: { x: number; y: number }) => textBoxes(p.x, p.y, text, size, place)
    const extra = (_: unknown, bs: Box[]) => o.extra?.(bs) ?? 0
    const places: { x: number; y: number }[] = []
    for (const f of [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.8, -0.8, 1, -1])
      for (const off of offsets) places.push({ x: a[0] + u[0] * (len / 2 + slide * f) - u[1] * off, y: a[1] + u[1] * (len / 2 + slide * f) + u[0] * off })
    if (o.middle && !this.best(places.slice(0, offsets.length), boxes, extra, o.limit)) return false
    const best = this.best(places, boxes, extra, o.limit)
    if (!best) return false
    const { x, y } = best.at
    this.pg.text(x, y, text, { size, color, ...place, back: o.back || best.cost > 0 ? this.under([x, y]) : undefined })
    return true
  }

  /**
   * A label of a few lines about `at`, or as near to it as is clear inside `ring`. `layouts` are the
   * ways it can be set, the one it likes best first (its name on one line, then on two). `extra`
   * adds what else is wrong with a place, and `outside` is what it costs to run over the ring's edge.
   */
  block(at: Pt, layouts: Layout[], ring: Pt[] | null, o: { extra?: (boxes: Box[]) => number; limit?: number; back?: RGB; step?: number; outside?: number } = {}): Pt | null {
    const boxes = (p: Pt, lines: LabelLine[]) => lines.flatMap(l => textBoxes(p[0], p[1] + l.dy, l.text, l.size, { font: l.font, align: 'center' }))
    const spots: { p: Pt; far: number }[] = [{ p: at, far: 0 }]
    if (ring?.length) {
      const [x0, x1] = [Math.min(...ring.map(p => p[0])), Math.max(...ring.map(p => p[0]))]
      const [y0, y1] = [Math.min(...ring.map(p => p[1])), Math.max(...ring.map(p => p[1]))]
      const step = Math.max(o.step ?? 1, Math.max(x1 - x0, y1 - y0) / 60)
      for (let x = x0 + step / 2; x < x1; x += step)
        for (let y = y0 + step / 2; y < y1; y += step) if (pointInPolygon(x, y, ring)) spots.push({ p: [x, y], far: Math.hypot(x - at[0], y - at[1]) })
      spots.sort((a, b) => a.far - b.far)
    }
    let best: { p: Pt; lines: LabelLine[]; cost: number; patch: boolean } | null = null
    layouts.forEach(({ lines, cost: dearer }) => {
      const found = this.best(
        spots,
        s => boxes(s.p, lines),
        // The dearer way to set it, and the way from where it was put, count a little.
        (s, bs) => dearer + Math.min(2.9, s.far * 0.03) + (ring?.length && !bs.every(b => within(ring, b)) ? (o.outside ?? OUTSIDE) : 0) + (o.extra?.(bs) ?? 0),
        Math.min(best?.cost ?? Infinity, o.limit ?? Infinity),
      )
      if (found) best = { p: found.at.p, lines, cost: found.cost, patch: this.cost(boxes(found.at.p, lines)) > 0 && (!ring?.length || boxes(found.at.p, lines).every(b => within(ring, b))) }
    })
    if (!best) return null
    // A patch behind it where it crosses something; not one that would rub out the walls of a room too small for its name.
    const { p, lines, patch } = best as { p: Pt; lines: LabelLine[]; cost: number; patch: boolean }
    for (const l of lines) this.pg.text(p[0], p[1] + l.dy, l.text, { size: l.size, font: l.font, align: 'center', color: l.color, back: patch ? (o.back ?? this.under(p)) : undefined })
    return p
  }
}

/** A name on two lines, broken at the space nearest its middle; null for one word. */
export function onTwoLines(s: string): [string, string] | null {
  const words = s.split(/\s+/).filter(Boolean)
  if (words.length < 2) return null
  let best: [string, string] | null = null
  let bestW = Infinity
  for (let i = 1; i < words.length; i++) {
    const pair: [string, string] = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const w = Math.max(...pair.map(t => textWidth(t, 1, 'bold')))
    if (w < bestW) [best, bestW] = [pair, w]
  }
  return best
}

/**
 * The ways to set a name with smaller lines under it: on one line, the name on two, then both
 * again smaller, down to what can still be read. Baselines are about the label's own point.
 */
export function nameLayouts(name: LabelLine, under: LabelLine[]): Layout[] {
  const two = onTwoLines(name.text)
  // The smallest only where the others would cross something more, or leave the room.
  return [[1, 0], [0.85, 4], [0.72, 15]].flatMap(([k, cost]) => {
    const set = (names: string[]): Layout => {
      const lift = (names.length - 1) * name.size * 0.6
      const lines = [
        ...names.map((text, i) => ({ ...name, text, size: name.size * k, dy: (name.dy + lift - i * name.size * 1.2) * k })),
        ...under.map(l => ({ ...l, size: l.size * k, dy: (l.dy - lift) * k })),
      ]
      return { lines, cost: cost + (names.length - 1) * 3 }
    }
    return two ? [set([name.text]), set(two)] : [set([name.text])]
  })
}

/** Points along a run of points, `step` apart. */
export function alongRun(pts: readonly Pt[], step: number): Pt[] {
  const out: Pt[] = []
  let next = 0
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    for (; next <= len && len > 0; next += step) out.push([a[0] + ((b[0] - a[0]) * next) / len, a[1] + ((b[1] - a[1]) * next) / len])
    next -= len
  }
  return out
}
