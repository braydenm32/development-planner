// What this browser keeps about a project outside its records, for it to forget once the project
// is deleted for good (here, or on another device and removed here by cloud sync): the aerial
// photo of its lot, the plan's view, the builder's plan's name and source, and its place in the
// first-house guide. Nothing here imports the session, which calls it.

import { forgetGuide } from '../firsthouse/store'
import { forgetFitInfo } from '../fitplan/fitInfo'
import { forgetPhoto } from '../map/groundPhoto'

export async function forgetProjectExtras(id: string): Promise<void> {
  forgetFitInfo(id)
  forgetGuide(id)
  await forgetPhoto(id)
  // Loaded when wanted, not imported above: the plan's view memory reads the session.
  await import('../plan/viewMemory').then(
    m => m.forgetPlanViews(id),
    () => {},
  )
}
