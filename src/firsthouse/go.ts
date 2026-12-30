// Moving through the guided first house: each step opens the tab its work is on.

import { navigate, useRouter } from '../nav/router'
import { usePlan } from '../plan/store'
import { pickTool } from '../shell/useSite'
import { GUIDE_STEPS, stepDone, stepRoute, type GUIDE_NEXT } from './steps'
import { closeGuide, goToStep, openGuide, useFirstHouse } from './store'

/** Take the guide to a step and its tab. */
export function showStep(n: number) {
  goToStep(n)
  const r = useRouter.getState().route
  navigate(stepRoute(GUIDE_STEPS[useFirstHouse.getState().step], r.kind === 'app' ? r : null))
}

/** Finish the guide by going on to one of the things it leaves out. */
export function showNext(next: (typeof GUIDE_NEXT)[number]) {
  closeGuide()
  const r = useRouter.getState().route
  navigate(stepRoute(next, r.kind === 'app' ? r : null))
  if (next.tool) pickTool(next.tool)
}

/** Start the guide from ⌘K or the project menu, at the first step not done. */
export function startGuide() {
  const { seen } = useFirstHouse.getState()
  const plan = usePlan.getState().plan
  const first = GUIDE_STEPS.findIndex(s => !stepDone(s, plan, seen))
  openGuide(first < 0 ? 0 : first)
  showStep(useFirstHouse.getState().step)
}

