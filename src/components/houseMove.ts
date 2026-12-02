// Moving the house from the panels and the plan (Move house, turning it, Centre on block, the
// distances to the boundary, Best spot): with what belongs with it, as one undoable step, and a
// toast with Undo when a driveway couldn't follow (src/plan/moveHouse.ts).

import { keptText, moveHouse, type HouseMove, type SiteFrame } from '../plan/moveHouse'
import type { Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { dismissToast, showToast } from '../safety/store'

/**
 * After a move of the house that left a driveway where it was: say so, with Undo. The toast goes
 * once something else changes the plan, so its Undo never undoes another thing.
 */
export function sayKept(kept: HouseMove['kept']) {
  const text = keptText(kept)
  if (!text) return
  const after = usePlan.getState().plan
  const id = showToast({
    text,
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
  const stop = usePlan.subscribe(s => {
    if (s.plan === after) return
    stop()
    dismissToast(id)
  })
}

/**
 * Move the house to where `to` puts it, with what belongs with it (src/plan/moveHouse.ts): the
 * driveway stretches to it from the street, and the paths, steps and areas touching it go too.
 * One undoable step. Returns the driveways left where they were (already said).
 */
export function moveHouseTo(to: (p: Plan) => Plan['placement'], site: SiteFrame): HouseMove['kept'] {
  let kept: HouseMove['kept'] = []
  usePlan.getState().commit(p => {
    const m = moveHouse(p, to(p), site)
    kept = m.kept
    return m.plan
  })
  sayKept(kept)
  return kept
}
