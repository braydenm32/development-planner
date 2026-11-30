// The plan the slow working-out reads (earthworks, balance, the checks, the key numbers, costs): the
// plan itself, except while something is being dragged. Each pointer move of a drag changes the
// plan, and working everything out again on every one made the drag stutter. During a drag this
// stays at the plan as it was, catches up whenever the pointer rests for a moment, and is the plan
// again the moment the drag ends. So the wall follows the pointer at once and the numbers follow a
// beat behind.

import { create } from 'zustand'
import type { Plan } from './model'
import { usePlan } from './store'

/** How long the pointer rests mid-drag before the numbers catch up (ms). */
export const SETTLE_MS = 140

/** The plan as it was when the drag began, or when the pointer last rested. */
export const useRested = create<{ plan: Plan | null }>(() => ({ plan: usePlan.getState().plan }))

let timer: ReturnType<typeof setTimeout> | undefined
usePlan.subscribe(s => {
  if (timer !== undefined) {
    clearTimeout(timer)
    timer = undefined
  }
  if (s.plan === useRested.getState().plan) return
  if (s.gestureStart === null) useRested.setState({ plan: s.plan })
  else
    timer = setTimeout(() => {
      timer = undefined
      useRested.setState({ plan: usePlan.getState().plan })
    }, SETTLE_MS)
})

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
  return s.gestureStart !== null && s.plan ? (useRested.getState().plan ?? s.plan) : s.plan
}

/**
 * `live` (the plan a caller has), but during a drag the plan as it last rested, and for the moment
 * new earthworks take to arrive, the plan the ones on show belong to. Everything worked
 * out from it in one render is worked out from the same plan.
 */
export function useSettledPlan<P extends Plan | null>(live: P): P {
  const dragging = usePlan(s => s.gestureStart !== null)
  const rested = useRested(s => s.plan)
  const held = useHeld(s => s.plan)
  if (live && held) return held as P
  return dragging && live && rested ? (rested as P) : live
}
