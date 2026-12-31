// Corners put down with the drawing tools: when two of them are the same one.

import type { Vec2 } from '../lib/geom'

/** A click this close to the corner just put down (m) is the second click of a double-click, not a new corner. */
export const SAME_CORNER = 0.005

/** An outline without corners put down twice in the same place, the last and the first included (draw-09). */
export const withoutRepeats = (pts: Vec2[]) => pts.filter((p, i) => !near(p, pts[(i + pts.length - 1) % pts.length]))

export const near = (a: Vec2, b: Vec2) => Math.abs(a[0] - b[0]) < 1e-3 && Math.abs(a[1] - b[1]) < 1e-3

