// The floor put at the level the search found (./FloorFind.tsx): one undo step, and a toast to take it back.

import { setHouseFloor } from '../plan/floorLevel'
import { usePlan } from '../plan/store'
import { showToast } from '../safety/store'

/** `words` is the level as the page says it: "RL 45.35". */
export function moveFloorTo(rl: number, words: string) {
  usePlan.getState().commit(p => setHouseFloor(p, rl))
  const after = usePlan.getState().plan
  showToast({
    text: `Floor moved to ${words}.`,
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
}
