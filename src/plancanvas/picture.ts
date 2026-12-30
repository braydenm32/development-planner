// What a layer of the plan draws, said once: a list of marks in screen pixels, which is drawn as SVG
// (PictureSvg.tsx: export, tests, and the screen while the switch is off) or on a canvas (paint.ts:
// the screen, where WebKit paints a large SVG slowly). The marks carry SVG's own names for things and
// their stylesheet classes, so the SVG comes out as it always was, and the canvas reads the same
// stylesheets for its colours, lines and type (ink.ts).
//
// A mark is only something to see. What a press picks is worked out from the plan (PlanEditor), not
// from what is drawn, so marks have no handlers.

import type { CSSProperties } from 'react'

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
}

export type Shape =
  | (Look & { t: 'path'; d: string })
  | (Look & { t: 'line'; x1: number; y1: number; x2: number; y2: number })
  | (Look & { t: 'circle'; cx: number; cy: number; r: number })
  | (Look & { t: 'rect'; x: number; y: number; w: number; h: number; rx?: number })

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

export type Photo = Look & { t: 'picture'; href: string; w: number; h: number }

export type Group = Look & {
  t: 'group'
  /** Shows only inside this clip (by its id, from a `defs` mark). */
  clip?: string
  marks: Marks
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
 * down the pattern, or a − or + in the middle of each square of it, over `ground` if there is one.
 */
export interface Hatch {
  t: 'hatch'
  id: string
  gap: number
  /** How the pattern is turned. */
  transform?: string
  ground?: string
  mark?: 'lines' | 'minus' | 'plus'
  ink: string
  /** How wide its lines are drawn. Of a hatch of lines half shows, as an SVG pattern cuts it off at its square's edge. */
  width: number
  opacity?: number
  /** Half the length of a − or +. */
  arm?: number
}

/** Clips and hatches, which draw nothing themselves. */
export interface Defs {
  t: 'defs'
  items: (Clip | Hatch)[]
}

export type Mark = Shape | Words | Photo | Group | Defs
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
