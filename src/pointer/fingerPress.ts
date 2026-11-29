// A finger on the plan with Select (AP-01). A mouse's press grabs whatever is under it, which
// is what a mouse means; a finger mostly means to look around, and on a phone the house fills
// most of the plan, so most pans would start on a wall or a room's name and move it. So a
// finger only moves at once what is already selected. Anywhere else the press waits: a drag
// pans, a tap picks what is there, and a press held still for HOLD_MS (as long as a list's
// press and hold, src/phone/holdDrag.ts) picks it up, and the finger then carries it. Two
// fingers still pinch, as ever.

import { HOLD_MS, HOLD_SLOP } from '../phone/holdDrag'

/** A press as the plan's Select reads it: where, which button, the keys held, and when. */
export interface SelectPress {
  button: number
  clientX: number
  clientY: number
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  timeStamp: number
}

/**
 * What a finger's press with Select is so far: `grab` (it is on the selection, so it drags it at
 * once), `pan` (it moved off before a hold), `tap` (it lifted without moving), `hold` (still long
 * enough to pick up what is under it), or `waiting`.
 */
export function fingerPress(o: { onSelection: boolean; dist: number; ms: number; lifted: boolean }): 'grab' | 'pan' | 'tap' | 'hold' | 'waiting' {
  if (o.onSelection) return 'grab'
  if (o.dist > HOLD_SLOP) return 'pan'
  if (o.lifted) return 'tap'
  return o.ms >= HOLD_MS ? 'hold' : 'waiting'
}
