// The plan the slow working-out reads (earthworks, balance, the checks, the key numbers, costs): the
// plan itself, except while something is being dragged. Each pointer move of a drag changes the
// plan, and working everything out again on every one made the drag stutter. During a drag this
// stays at the plan as it was, catches up whenever the pointer rests for a moment, and is the plan
// again the moment the drag ends. So the wall follows the pointer at once and the numbers follow a
// beat behind. A click that places a wall while the pointer is on its way to the next corner is
// the same: the numbers catch up when the pointer rests (src/pointer/still.ts).

import { create } from 'zustand'
import type { Plan } from './model'
import { pointerMoving, whenStill } from '../pointer/still'
import { calcModeNow, useCalcMode } from '../speed/mode'
import { usePlan } from './store'

/** How long the pointer rests mid-drag before the numbers catch up (ms). */
export const SETTLE_MS = 140

/**
 * The plan as it was when the drag began, or when the pointer last rested. `behind` while a
 * change made with the pointer on the move is waiting for it to rest.
 */
export const useRested = create<{ plan: Plan | null; behind: boolean }>(() => ({ plan: usePlan.getState().plan, behind: false }))

let timer: ReturnType<typeof setTimeout> | undefined
let callOff: (() => void) | undefined
const catchUp = () => {
  callOff = undefined
  useRested.setState({ plan: usePlan.getState().plan, behind: false })
}
function clear() {
  if (timer !== undefined) {
    clearTimeout(timer)
    timer = undefined
  }
  callOff?.()
  callOff = undefined
}
usePlan.subscribe(s => {
  clear()
  const rested = useRested.getState()
  if (s.plan === rested.plan) {
    if (rested.behind) useRested.setState({ behind: false })
    return
  }
  // How soon the numbers follow is the owner's choice (src/speed/mode.ts).
  const mode = calcModeNow()
  // A step on from the rested plan (a wall placed, a drag, Undo, Redo). Anything else, another project above all, is at once.
  const step = !!rested.plan && (s.gestureStart === rested.plan || s.past.includes(rested.plan) || s.future.includes(rested.plan))
  if (mode === 'ask' && step) {
    // Not until asked (catchUpNow).
    if (!rested.behind) useRested.setState({ behind: true })
  } else if (s.gestureStart !== null)
    timer = setTimeout(
      () => {
        timer = undefined
        useRested.setState({ plan: usePlan.getState().plan, behind: false })
      },
      mode === 'live' ? 0 : SETTLE_MS,
    )
  // Made while the pointer is moving, it waits for it to rest (src/pointer/still.ts).
  else if (mode !== 'live' && step && pointerMoving()) {
    if (!rested.behind) useRested.setState({ behind: true })
    callOff = whenStill(catchUp)
  } else catchUp()
})

/** Bring the numbers up to the plan as it is now: Update, when they are set to wait until asked, and whatever needs them current. */
export function catchUpNow(): void {
  if (usePlan.getState().plan === useRested.getState().plan && !useRested.getState().behind) return
  clear()
  catchUp()
}

// A change of setting leaves nothing waiting under the old one.
useCalcMode.subscribe(catchUpNow)

/**
 * While the earthworks for a change are still being worked out on a background worker
 * (src/plan/earthAway.ts): the plan the earthworks on show belong to. The numbers stay with it
 * until the new earthworks arrive, so they are never worked out from a plan and earthworks that
 * don't match. Null the rest of the time.
 */
export const useHeld = create<{ plan: Plan | null }>(() => ({ plan: null }))

/** Outside React: the plan the slow working-out reads now. */
export function settledPlanNow(): Plan | null {
  const s = usePlan.getState()
  const held = useHeld.getState().plan
  if (held && s.plan) return held
  return (s.gestureStart !== null || useRested.getState().behind) && s.plan ? (useRested.getState().plan ?? s.plan) : s.plan
}

/**
 * `live` (the plan a caller has), but during a drag the plan as it last rested, and for the moment
 * new earthworks take to arrive, the plan the ones on show belong to. Everything worked
 * out from it in one render is worked out from the same plan. A plan that isn't the one being
 * drawn (a shared view's, another option's, one already settled) comes back as it is.
 */
export function useSettledPlan<P extends Plan | null>(live: P): P {
  const now = usePlan(s => s.plan)
  const dragging = usePlan(s => s.gestureStart !== null)
  const rested = useRested(s => s.plan)
  const behind = useRested(s => s.behind)
  const held = useHeld(s => s.plan)
  if (live !== now) return live
  if (live && held) return held as P
  return (dragging || behind) && live && rested ? (rested as P) : live
}
