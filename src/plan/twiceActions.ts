// What the app does about a stair, door, window or wall drawn on top of another (./drawnTwice.ts):
// says so with Undo the moment one is placed, and takes the copy away when asked.

import { newlyTwice, placedWords, removeCopy, type Twice } from './drawnTwice'
import { undoToastFor } from './editActions'
import { OPENING_NAMES, type Plan } from './model'
import { usePlan } from './store'

/** Take the copy away as one undoable step, with an Undo toast; with `pick`, the one it lay on is picked. */
export function removeTheCopy(t: Twice, pick = true) {
  const st = usePlan.getState()
  if (!st.plan) return
  const o = t.kind === 'opening' ? st.plan.openings.find(x => x.id === t.id) : undefined
  const what = o ? OPENING_NAMES[o.kind].toLowerCase() : t.kind
  st.commit(p => removeCopy(p, t))
  if (pick) st.select({ type: t.kind, id: t.of })
  undoToastFor(`The copy of the ${what} is removed.`)
}

/**
 * After placing a stair, door, window or wall: when it lies on another, say so with Undo
 * ("That's on top of another stair."). It isn't refused: the card, the plan and Checks keep saying it.
 */
export function sayIfPlacedTwice(before: Plan) {
  const after = usePlan.getState().plan
  if (!after) return
  const t = newlyTwice(before, after)[0]
  if (t) undoToastFor(placedWords(t, after))
}
