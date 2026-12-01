// Slow working-out waits for the pointer to rest. A click that places a wall is followed at once
// by the pointer moving on to the next corner, and working the checks, the earthworks' numbers
// and the sun out again in the middle of that move made the line following the pointer stop and
// start. So work that can take a tenth of a second or more is handed to whenStill: it runs at
// once when the pointer isn't moving (typing a length, Undo, a test), and otherwise the moment
// the pointer has rested for a beat. With the numbers set to Live (src/speed/mode.ts) nothing waits.

import { calcModeNow } from '../speed/mode'

/** How long the pointer rests before waiting work runs (ms). */
export const STILL_MS = 140
/** Waiting work runs after this long (ms) even if the pointer never rests, so nothing stays out of date. */
export const STILL_CAP_MS = 3000

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

let moved = -Infinity
if (typeof window !== 'undefined') {
  // Only a person's own moves count, so a script that drives the page (and a test) isn't made to wait.
  const mark = (e: Event) => {
    if (e.isTrusted) moved = now()
  }
  for (const type of ['pointermove', 'pointerdown', 'wheel'] as const) window.addEventListener(type, mark, { capture: true, passive: true })
}

/** Whether the pointer moved within the last beat. */
export const pointerMoving = () => now() - moved < STILL_MS

/** For tests: as if the pointer moved just now, or (false) as if it never had. */
export function markPointer(moving = true) {
  moved = moving ? now() : -Infinity
}

/**
 * Run `work` once the pointer is at rest: now if it is, otherwise when it has rested for
 * STILL_MS, or after `cap` at the latest. Returns a way to call it off.
 */
export function whenStill(work: () => void, cap = STILL_CAP_MS): () => void {
  if (!pointerMoving() || calcModeNow() === 'live') {
    work()
    return () => {}
  }
  const start = now()
  let timer: ReturnType<typeof setTimeout> | undefined
  const look = () => {
    const rested = now() - moved
    if (rested >= STILL_MS || now() - start >= cap) {
      timer = undefined
      work()
    } else timer = setTimeout(look, Math.min(STILL_MS - rested, cap - (now() - start)) + 1)
  }
  timer = setTimeout(look, STILL_MS)
  return () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
}
