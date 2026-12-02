// The ground tint's fade keeps still during a drag (PlanEditor): what it's worked out from is held
// until it has stayed the same for a beat, so a drag doesn't work the fade out on every move.

import { useEffect, useState } from 'react'

/** How long a value has to stay the same during a drag before the ground tint follows it (ms). */
export const TINT_REST_MS = 140

/**
 * `value`, but while `hold` (a drag) only as it was when it last stayed the same for a beat. Out of
 * a drag it is `value` itself and nothing is kept or timed, so an edit, an undo or a click draws
 * the plan once, not a second time for nothing: a drag takes what it keeps from `value` as it starts.
 */
export function useRestedWhile(value: string, hold: boolean): string {
  const [kept, setKept] = useState(value)
  const [wasHeld, setWasHeld] = useState(hold)
  if (hold !== wasHeld) {
    setWasHeld(hold)
    if (hold) setKept(value)
  }
  useEffect(() => {
    if (!hold || kept === value) return
    const t = setTimeout(() => setKept(value), TINT_REST_MS)
    return () => clearTimeout(t)
  }, [value, hold, kept])
  return hold ? kept : value
}
