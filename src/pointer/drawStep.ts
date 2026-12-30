// The corner put down last while something is being drawn on the plan, for Undo (journey-03). A
// corner of a driveway's outline, or a wall's first corner, isn't in the plan yet, so the plan's own
// history knows nothing of it: Undo, by its button or its key, takes that corner off first, and
// only then the last finished thing. The plan editor says when there is one (PlanEditor.tsx) and
// the top bar's Undo asks here before anything else (src/shell/undoTarget.ts).

import { create } from 'zustand'

export interface DrawStep {
  /** What Undo would take, as the button says it: "last corner". */
  label: string
  back: () => void
}

export const useDrawStep = create<{ step: DrawStep | null }>(() => ({ step: null }))

/** Say what Undo would take from the drawing under way, or that there is nothing. Only a change of words is a change. */
export function setDrawStep(step: DrawStep | null) {
  if ((useDrawStep.getState().step?.label ?? null) !== (step?.label ?? null)) useDrawStep.setState({ step })
}
