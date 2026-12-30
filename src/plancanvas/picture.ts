// What a layer of the plan draws, said once: a list of marks in screen pixels, which is drawn as SVG
// (PictureSvg.tsx: export, tests, and the screen while the switch is off) or on a canvas (paint.ts:
// the screen, where WebKit paints a large SVG slowly). The marks carry SVG's own names for things and
// their stylesheet classes, so the SVG comes out as it always was, and the canvas reads the same
// stylesheets for its colours, lines and type (ink.ts).
//
// A mark is something to see. What a press picks is nearly always worked out from the plan
// (planedit/picking.ts), not from what is drawn. The few that a pointer, a mouse's tip or the labels'
// sorting out must find where they are drawn say so (`felt`): on a canvas each leaves an unseen copy
// of itself in the drawing, which answers in its place (Unseen, in PictureSvg.tsx).

import type { CSSProperties, PointerEvent } from 'react'

/** Settings written on a mark itself (SVG's presentation attributes): a stylesheet rule wins over them. */
export interface Paint {
  fill?: string
  fillOpacity?: number
  fillRule?: 'nonzero' | 'evenodd'
  stroke?: string
  strokeWidth?: number
  strokeOpacity?: number
  strokeLinecap?: 'butt' | 'round' | 'square'
  strokeDasharray?: string
  opacity?: number
  visibility?: 'hidden'
}

export interface Look {
  /** Tells it from the marks beside it, when the list changes (React's key); its place in the list without. */
  key?: string
  /** Its stylesheet classes. */
  cls?: string
  paint?: Paint
  /** Written on the mark and winning over the stylesheets: a width in metres, a colour of the person's own. */
  style?: CSSProperties
  /** As SVG writes it: translate, rotate (about a point), scale and matrix. */
  transform?: string
  /** The tip a mouse shows over it, on the SVG only. */
  title?: string
  /** SVG's aria-label. (The plan is one named picture to a screen reader, which doesn't look inside it: src/a11y/planCanvas.ts.) */
  label?: string
  /** Not for a screen reader (aria-hidden). */
  unread?: boolean
  /** What a drag of it is known by: hidden here and drawn on the top sheet while it moves (planedit/Carried.tsx). */
  lift?: string
  /** Found on the page by the pointer or the labels' sorting out, or in the way of one that is: drawn on a canvas, an unseen copy stays where it stood. */
  felt?: boolean
  /** Its own answer to a press, which then goes no further. */
  press?: (e: PointerEvent) => void
}

export type Shape =
  | (Look & { t: 'path'; d: string })
  | (Look & { t: 'line'; x1: number; y1: number; x2: number; y2: number })
  | (Look & { t: 'circle'; cx: number; cy: number; r: number })
  | (Look & { t: 'rect'; x?: number; y?: number; w: number; h: number; rx?: number })

export type Words = Look & {
  t: 'text'
  x: number
  y: number
  /** Down from `y`: px, or a share of the type's size ("0.35em"). */
  dy?: number | string
  anchor?: 'start' | 'middle' | 'end'
  baseline?: 'middle' | 'central'
  /** One line, or several one under another, `leading` px apart. */
  text: string | string[]
  leading?: number
}

export type Photo = Look & { t: 'picture'; href: string; x?: number; y?: number; w: number; h: number }

export type Group = Look & {
  t: 'group'
  /** Shows only inside this clip (by its id, from a `defs` mark). */
  clip?: string
  marks: Marks
}

/** A box: left, top, right, bottom. */
export type Box = [number, number, number, number]

/**
 * Marks that fade out in bands round something: all of them in each band, that much fainter. As SVG
 * they are drawn once for every band and cut to it. On a canvas they are drawn once, whole, on a
 * canvas of their own, laid on from there in one go and thinned band by band (paint.ts): drawing a
 * large tint five times over is most of what a sheet takes. That canvas is kept while what is on it
 * stays the same, so an edit that only moves the bands draws none of them again, nor does a pan.
 */
export interface Faded {
  t: 'faded'
  /**
   * One outside another and nowhere over one another, each also a clip of a `defs` mark by its id.
   * `laid`: how much of the marks drawn whole to leave there, where that isn't the weight (they lie over one another).
   */
  bands: (Clip & { weight: number; laid?: number })[]
  /** The outside of the last band, past which there is none of it. */
  edge: string
  /** What all of it is drawn in: its units, and what it is cut to. */
  matrix: Matrix
  clip: string
  marks: Marks
  /** What the marks were made from: while each of these is the same, so are they, wherever their zero goes. */
  from: readonly unknown[]
  /** Where the bands are (screen px). The marks go this much further each way, for bands that move out a little. */
  reach: Box
  slack: number
}

/** A shape things are cut to, by name. */
export interface Clip {
  t: 'clip'
  id: string
  d: string
  rule?: 'nonzero' | 'evenodd'
}

/**
 * What a shape filled with `url(#id)`, by its class or its own paint, is filled with: lines `gap` apart
 * down the pattern, a − or + in the middle of each square of it, or squares, over `ground` if there is one.
 */
export interface Hatch {
  t: 'hatch'
  id: string
  gap: number
  /** How the pattern is turned. */
  transform?: string
  ground?: string
  mark?: 'lines' | 'minus' | 'plus' | 'squares'
  /** Its colour; squares take theirs from the stylesheets, by `cls`. */
  ink?: string
  cls?: string
  /** How wide its lines are drawn. Of a hatch of lines half shows, as an SVG pattern cuts it off at its square's edge. */
  width: number
  opacity?: number
  /** Half the length of a − or +. */
  arm?: number
}

/** Clips and hatches, which draw nothing themselves. */
export interface Defs {
  t: 'defs'
  /** Written straight in the group, with no <defs> round them. */
  bare?: boolean
  items: (Clip | Hatch)[]
}

export type Mark = Shape | Words | Photo | Group | Defs | Faded
/** One that draws something itself. */
export type Seen = Exclude<Mark, Defs | Faded>
/** The marks, first drawn first; anything falsy is left out, so a layer can write `cond && mark`. */
export type Marks = readonly (Mark | null | undefined | false | '')[]

/** A turn, shift and size as [a, b, c, d, e, f]: x' = ax + cy + e, y' = bx + dy + f. */
export type Matrix = readonly [number, number, number, number, number, number]

export const STILL: Matrix = [1, 0, 0, 1, 0, 0]

/** `n` first, then `m`. (Not called `then`: a module that exports a `then` is taken for a promise, and waits for ever.) */
export const joined = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]

/** Where a point goes under what undoes `m`; null when `m` flattens everything. */
export function undo(m: Matrix): Matrix | null {
  const det = m[0] * m[3] - m[1] * m[2]
  if (!det) return null
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det]
}

/** An SVG transform as one matrix. Throws on what it doesn't know, rather than draw it in the wrong place. */
export function matrixOf(transform: string | undefined): Matrix {
  if (!transform) return STILL
  let m = STILL
  const left = transform.replace(/([a-zA-Z]+)\s*\(([^)]*)\)/g, (_, name: string, args: string) => {
    const n = args.trim().split(/[\s,]+/).map(Number)
    m = joined(m, one(name, n))
    return ''
  })
  if (left.trim().replaceAll(',', '')) throw new Error(`Not a transform: ${transform}`)
  return m
}

function one(name: string, n: number[]): Matrix {
  if (n.some(Number.isNaN)) throw new Error(`Not numbers in a transform: ${name}(${n.join(' ')})`)
  if (name === 'translate') return [1, 0, 0, 1, n[0], n[1] ?? 0]
  if (name === 'scale') return [n[0], 0, 0, n[1] ?? n[0], 0, 0]
  if (name === 'matrix' && n.length === 6) return n as unknown as Matrix
  if (name === 'rotate') {
    const a = (n[0] * Math.PI) / 180
    const [c, s, x, y] = [Math.cos(a), Math.sin(a), n[1] ?? 0, n[2] ?? 0]
    return [c, s, -s, c, x - x * c + y * s, y - x * s - y * c]
  }
  throw new Error(`Not a transform the plan uses: ${name}`)
}

/**
 * `now`, made of the pieces of `was` wherever they say the same: `was` itself when nothing would be
 * drawn differently. So a canvas is painted again only for a change that shows, and what was worked
 * out for a mark (its path) lasts as long as the mark says the same. A handler is handed on, not compared.
 */
export function kept<T>(was: T, now: T): T {
  if (Object.is(was, now)) return was
  if (!was || !now || typeof was !== 'object' || typeof now !== 'object' || Array.isArray(was) !== Array.isArray(now)) return now
  if (Array.isArray(now)) {
    const out = now.map((x, i) => kept((was as unknown[])[i], x))
    return (was as unknown[]).length === out.length && out.every((x, i) => x === (was as unknown[])[i]) ? was : (out as T)
  }
  const [a, b] = [was as Record<string, unknown>, now as Record<string, unknown>]
  const names = Object.keys(b)
  let same = Object.keys(a).length === names.length
  const out: Record<string, unknown> = {}
  for (const k of names) {
    out[k] = typeof a[k] === 'function' && typeof b[k] === 'function' ? b[k] : kept(a[k], b[k])
    if (out[k] !== a[k] && typeof out[k] !== 'function') same = false
    else if (typeof out[k] !== typeof a[k]) same = false
  }
  if (!same) return out as T
  for (const k of names) if (typeof b[k] === 'function') a[k] = b[k]
  return was
}

/** Faded marks as groups, one for each band. */
export const banded = (f: Faded): Group[] => f.bands.map(b => ({ t: 'group', clip: b.id, marks: [{ ...whole(f), marks: fainter(f.marks, b.weight) }] }))

/** Faded marks as they are before they fade. */
export const whole = (f: Faded): Group => ({ t: 'group', transform: `matrix(${f.matrix.map(n => n.toFixed(4)).join(' ')})`, clip: f.clip, marks: f.marks })

function fainter(marks: Marks, weight: number): Marks {
  return marks.map(m => {
    if (!m || m.t === 'defs' || m.t === 'faded') return m
    if (m.t === 'group') return { ...m, marks: fainter(m.marks, weight) }
    const paint = { ...m.paint }
    for (const k of ['fillOpacity', 'strokeOpacity'] as const) if (paint[k] !== undefined) paint[k] *= weight
    return { ...m, paint }
  })
}

/** Whether a mark must be found on the page. `words`: only its words, where there is no pointer to find the rest. */
export const isFelt = (m: Seen, words: boolean): boolean => !!m.felt && (!words || m.t === 'text')

/** Whether any of the marks must. (Faded ones never.) */
export const anyFelt = (marks: Marks, words: boolean): boolean => marks.some(m => m && m.t !== 'defs' && m.t !== 'faded' && (isFelt(m, words) || (m.t === 'group' && anyFelt(m.marks, words))))

/** What each unseen copy in the drawing (PictureSvg.tsx) is a copy of. */
export const copyOf = new WeakMap<Element, Mark>()
