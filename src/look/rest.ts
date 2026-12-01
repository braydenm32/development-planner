// When the 3D view may stop drawing: the sums behind src/look/RestWhenIdle.tsx.

import type { Matrix4 } from 'three'

/** How long the camera stays still before the view rests (ms): longer than any easing in the camera rigs. */
export const REST_AFTER_MS = 1200

/**
 * Frames in a row with the camera still that let the view rest sooner. A frame shows any move
 * that is under way, so three still ones in a row mean nothing is; on a computer that draws
 * slowly (a few frames a second) this saves seconds of drawing the same picture.
 */
export const REST_AFTER_FRAMES = 3

/** The least time after a stir before those frames count (ms): a camera move asked for starts within it. */
export const REST_FRAMES_AFTER_MS = 250

/**
 * Whether the view may rest: nothing has stirred for REST_AFTER_MS, or the camera has stayed
 * still for REST_AFTER_FRAMES frames (`still`) and REST_FRAMES_AFTER_MS has passed.
 */
export const mayRest = (now: number, lastStir: number, still = 0): boolean =>
  now - lastStir > REST_AFTER_MS || (still >= REST_AFTER_FRAMES && now - lastStir > REST_FRAMES_AFTER_MS)

/**
 * Whether something the person does wakes the view: a press, a touch or the wheel on the 3D view
 * itself, or a drag that goes on over it. A click in a panel, typing in a field or moving the
 * pointer past the view draws nothing new, so it leaves the view resting (anything it changes in
 * the scene draws its own frame). The view's keys and buttons move the camera through its store,
 * which wakes it on its own.
 */
export function stirs(type: string, onView: boolean, buttons = 0): boolean {
  if (!onView) return false
  if (type === 'pointermove') return buttons !== 0
  return type === 'pointerdown' || type === 'wheel' || type === 'touchstart'
}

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
