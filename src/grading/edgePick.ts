// A levelled thing's edge choice, picked from the list on Design › Ground › Cut and fill
// (src/grading/ChangePreview.tsx): set at once, as one undo step, with Undo in the toast, and
// "Back to …" to the choice it had.

import { EDGE_LABELS, edgeOf, withEdge } from '../plan/edges'
import type { EdgeChoice, Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { showToast } from '../safety/store'

/** An edge choice just made from the list: the choice and plan before it, and the plan it made. */
export interface EdgeChange {
  from: EdgeChoice
  to: EdgeChoice
  before: Plan
  after: Plan
}

/** Set a thing's edge choice as one undo step, with Undo in the toast; the plan it made. */
function setEdge(plan: Plan, id: string, choice: EdgeChoice, text: string): Plan | null {
  usePlan.getState().commit(() => withEdge(plan, id, choice))
  const after = usePlan.getState().plan
  showToast({
    text,
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
  return after
}

/** The edge choice picked from the list, set at once (one undo step, a toast to undo it); null when it's the one it has. */
export function chooseEdge(id: string, choice: EdgeChoice): EdgeChange | null {
  const before = usePlan.getState().plan
  if (!before) return null
  const from = edgeOf(before, id)
  if (choice === from) return null
  const after = setEdge(before, id, choice, `Edges set to ${EDGE_LABELS[choice]}.`)
  return after ? { from, to: choice, before, after } : null
}

/** "Back to …": straight back when nothing else has changed since; else the choice alone goes back, as a step of its own. */
export function edgeBack(id: string, change: EdgeChange) {
  const st = usePlan.getState()
  if (st.plan === change.after) st.undo()
  else if (st.plan && edgeOf(st.plan, id) === change.to) setEdge(st.plan, id, change.from, `Edges back to ${EDGE_LABELS[change.from]}.`)
}
