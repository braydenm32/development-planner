// Where the stormwater concept's words go on the plan: beside what they name, never on it, and
// inside the part of the plan that shows (between the panels and the window's edge).

import type { Vec2 } from '../lib/geom'

/** About how wide one character of these labels is (11 px, semibold), in px. */
const CHAR_PX = 6.2
/** From one line of a label to the next (px). */
export const LINE_PX = 13

export interface LabelSpot {
  lines: string[]
  x: number
  /** The first line's baseline. */
  y: number
  anchor: 'start' | 'middle' | 'end'
}

const wide = (lines: string[]) => Math.max(...lines.map(l => l.length)) * CHAR_PX

/** Words in lines of at most `most` characters. */
export function wrapWords(text: string, most: number): string[] {
  const out: string[] = []
  for (const w of text.split(' ')) {
    const last = out[out.length - 1]
    if (last !== undefined && last.length + 1 + w.length <= most) out[out.length - 1] = `${last} ${w}`
    else out.push(w)
  }
  return out
}

/** The point of the line a–b to label: `mid`, or where the line is `y` px down the screen when that's lower and still on it. */
export function atLeastDown(a: Vec2, b: Vec2, mid: Vec2, y: number): Vec2 {
  if (mid[1] >= y || Math.max(a[1], b[1]) < y) return mid
  const t = (y - a[1]) / (b[1] - a[1])
  return [a[0] + (b[0] - a[0]) * t, y]
}

/**
 * A path's label written level beside its middle, `at`: on one line to the right where that fits,
 * else in short lines to the right, else those to the left. `left` and `right` are the edges of
 * what shows of the plan.
 */
export function besidePath(text: string, at: Vec2, left: number, right: number): LabelSpot {
  const gap = 10
  const y = at[1] + 4
  if (at[0] + gap + wide([text]) <= right) return { lines: [text], x: at[0] + gap, y, anchor: 'start' }
  const lines = wrapWords(text, 21)
  const fitsRight = at[0] + gap + wide(lines) <= right
  const fitsLeft = at[0] - gap - wide(lines) >= left
  return fitsRight || !fitsLeft ? { lines, x: at[0] + gap, y, anchor: 'start' } : { lines, x: at[0] - gap, y, anchor: 'end' }
}

/** An arrow's words past its point, so the arrow never runs through them; clear of its line on the near side where there's no room past it. */
export function pastArrow(text: string, from: Vec2, to: Vec2, left: number, right: number): LabelSpot {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
  const ux = (to[0] - from[0]) / l
  const uy = (to[1] - from[1]) / l
  const lines = [text]
  const w = wide(lines)
  // Straight up or down the screen: over or under the point.
  if (Math.abs(ux) < 0.35) return { lines, x: to[0], y: to[1] + (uy > 0 ? 18 : -9), anchor: 'middle' }
  const side = ux > 0 ? 1 : -1
  const x = to[0] + side * 7
  if (side > 0 ? x + w <= right : x - w >= left) return { lines, x, y: to[1] + uy * 8 + 4, anchor: side > 0 ? 'start' : 'end' }
  // Back along the arrow, on the side of its point the line slopes away from.
  const edge = side > 0 ? Math.min(to[0], right - 6) : Math.max(to[0], left + 6)
  return { lines, x: edge, y: to[1] + (uy > 0 ? 20 : -12), anchor: side > 0 ? 'end' : 'start' }
}
