// Names written on the plan: a long one in lines, and where an outdoor area's goes.

import { NAME_LINE_PX } from '../components/declutter'
import type { Vec2 } from '../lib/geom'

/** An outdoor area's name, and a selected room's, goes on another line past this many letters. */
export const AREA_NAME_CHARS = 24

/** A name in its lines, as a mark's text: a space at the end of each but the last, so it is copied and read as it is written. */
export const nameLinesOf = (lines: string[]): string | string[] => (lines.length === 1 ? lines[0] : lines.map((l, i) => (i < lines.length - 1 ? `${l} ` : l)))

/** A name in its lines, one under the other. */
export const nameSpans = (lines: string[], x: number) =>
  lines.length === 1
    ? lines[0]
    : lines.map((l, i) => (
        <tspan key={i} x={x} dy={i ? NAME_LINE_PX : 0}>
          {i < lines.length - 1 ? `${l} ` : l}
        </tspan>
      ))

/** The average of the corners (not the area's centre, as lib/geom's centroidOf is). */
export function cornerAverage(pts: Vec2[]): Vec2 {
  let x = 0
  let y = 0
  for (const p of pts) {
    x += p[0]
    y += p[1]
  }
  return [x / pts.length, y / pts.length]
}

