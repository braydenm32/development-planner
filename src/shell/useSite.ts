import { navigate, useRouter } from '../nav/router'
import { areaById, MORE, tabOf, type CanvasView } from '../nav/menu'
import { canvasOf, type AppRoute } from '../nav/route'
import { useLivePlan, usePlan, type Selection, type Tool } from '../plan/store'
import { useShell, type ShellData } from './context'
import { pickToolByKey } from './toolHome'
import type { Plan } from '../plan/model'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { onGroundTabs } from './parts'

export type Loaded = ShellData & { plan: Plan; survey: Survey; terrain: Terrain }

/** The shell's data once the survey reads and the plan has loaded; null until then. The plan is as a drag has it so far. */
export function useLoaded(): Loaded | null {
  const shell = useShell()
  const plan = useLivePlan()
  return shell.survey && shell.terrain && plan ? { ...shell, plan, survey: shell.survey, terrain: shell.terrain } : null
}

/** Pick a plan tool, and show the plan with its tool rail if it isn't showing. */
export function pickTool(tool: Tool) {
  // On Design's ground tabs a tool opens the tab that goes with it, and Design's tools go to Design (./toolHome.ts).
  const r = useRouter.getState().route
  if (onGroundTabs(r)) pickToolByKey(tool)
  else usePlan.getState().setTool(tool)
  showPlan()
}

/** The plan is the canvas showing now (Site › Existing features shows it too, with no tool rail). */
export function planShowing(): boolean {
  const r = useRouter.getState().route
  return r.kind === 'app' && canvasOf(r) === 'plan'
}

/** Make sure the plan canvas shows: switch this area to the plan, or go to Design › Plan where there is no plan here. */
export function showPlan() {
  const r = useRouter.getState().route
  if (r.kind !== 'app') return navigate({ kind: 'app', area: 'design', tab: 'plan', view: 'plan' })
  const area = areaById(r.area)!
  const tab = area.tabs.find(t => t.id === r.tab)
  if (!area.rail || tab?.canvas) navigate({ kind: 'app', area: 'design', tab: 'plan', view: 'plan', level: r.level, sel: r.sel })
  else if (r.view !== 'plan') navigate({ ...r, view: 'plan' }, { replace: true })
}

/**
 * Go to a place. A More item in it opens there, unfolded, scrolled to and flashed, as ⌘K's does:
 * the address carries the item, but only the router's focus opens it (AppShell's MorePanel).
 */
export function openPlace(route: AppRoute) {
  navigate(route, route.tab === MORE && route.item ? { focus: route.item } : {})
}

/** Select an item on its own level and show it on the plan. */
export function selectOnPlan(level: string, sel: Selection) {
  const st = usePlan.getState()
  if (st.activeLevel !== level) st.setActiveLevel(level)
  st.select(sel)
  showPlan()
}

/** The same for a roof just made, but the 3D view stays if that's where the button was pressed: a roof is easiest to judge there (journey-37). */
export function selectRoofMade(roof: { id: string; level: string }) {
  const r = useRouter.getState().route
  if (r.kind !== 'app' || canvasOf(r) !== '3d') return selectOnPlan(roof.level, { type: 'roof', id: roof.id })
  const st = usePlan.getState()
  if (st.activeLevel !== roof.level) st.setActiveLevel(roof.level)
  st.select({ type: 'roof', id: roof.id })
}

/** Said on a tab with a canvas of its own (Share › 3D print), where the 2D/3D switch is greyed. */
export const OWN_VIEW = 'The print preview has its own view'

/** The tab open now has a canvas of its own (Share › 3D print's preview). */
export function ownCanvas(): boolean {
  const r = useRouter.getState().route
  return r.kind === 'app' && !!tabOf(areaById(r.area)!, r.tab)?.canvas
}

/** Show the plan or the 3D view. A tab with a canvas of its own (3D print) gives way to its area's first tab. */
export function switchView(view: CanvasView) {
  const r = useRouter.getState().route
  if (r.kind !== 'app') return navigate({ kind: 'app', area: view === 'plan' ? 'design' : 'site', tab: view === 'plan' ? 'plan' : 'block', view })
  const area = areaById(r.area)!
  if (tabOf(area, r.tab)?.canvas) navigate({ ...r, tab: area.defaultTab, view })
  else if (r.view !== view) navigate({ ...r, view }, { replace: true })
}
