// When the 3D view may stop drawing: the sums behind src/look/RestWhenIdle.tsx.

import type { Matrix4 } from 'three'

/** How long the camera stays still before the view rests (ms): longer than any easing in the camera rigs. */
export const REST_AFTER_MS = 1200

/** Whether the view may rest: nothing has stirred for REST_AFTER_MS. */
export const mayRest = (now: number, lastStir: number): boolean => now - lastStir > REST_AFTER_MS

/**
 * Whether two camera matrices differ by anything that could show: more than a hundredth of a
 * millimetre or a millionth of a turn. The orbit's easing tails off for seconds in steps far
 * smaller than a pixel; those don't keep the view awake. (`a` is only brought up to date when it
 * differs, so a slow drift still adds up to a move.)
 */
export function differs(a: Matrix4, b: Matrix4): boolean {
  for (let i = 0; i < 16; i++) if (Math.abs(a.elements[i] - b.elements[i]) > 1e-5) return true
  return false
}
