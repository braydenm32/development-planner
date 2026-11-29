// Where a plan tool lives in Earthworks (FL-15, TI-19). Each tool on the Earthworks rail opens the
// tab whose panel goes with it, as the grading brush opens Ground: Move house opens Place (its
// distances to the boundary), Retaining wall opens Walls and Driveway opens Driveway. Design's
// drawing tools aren't on the Earthworks rail: their keys, pressed in Earthworks, go to Design
// with the tool in hand and say so, as B goes the other way.

import { navigate, useRouter } from '../nav/router'
import { tabRoute } from '../nav/route'
import { TOOLS } from '../components/tools'
import { usePlan, type Tool } from '../plan/store'
import { stopBrush } from '../grading/store'
import { showToast } from '../safety/store'

/** The plan tools on the Earthworks rail (its Driveway button is the Area tool, set to a driveway). */
export const EARTHWORKS_TOOLS: readonly Tool[] = ['select', 'move', 'retaining', 'area', 'measure']

/** The Earthworks tab each rail tool opens, by the rail's button id. Select and Measure stay where they are. */
export const EARTHWORKS_TOOL_TAB: Readonly<Record<string, string>> = { move: 'place', retaining: 'walls', driveway: 'driveway', brush: 'ground' }

/** Where a tool picked in an area goes: picked here, or, for one of Design's tools picked in Earthworks, in Design. */
export function toolGoes(tool: Tool, area: string | null): 'here' | 'design' {
  return area === 'earthworks' && !EARTHWORKS_TOOLS.includes(tool) ? 'design' : 'here'
}

/** A tool card's title: in Earthworks the Area tool set to a driveway is the rail's Driveway, and says so (TI-21, FL-15). */
export function toolCardLabel(tool: Tool, areaKind: string, area: string | null): string {
  if (tool === 'area' && areaKind === 'driveway' && area === 'earthworks') return 'Driveway'
  return TOOLS.find(t => t.id === tool)?.label ?? tool
}

/** The tab an Earthworks rail button opens, when it isn't open already; null to stay. */
export function earthworksTabFor(button: string, tab: string | null): string | null {
  const home = EARTHWORKS_TOOL_TAB[button]
  return home && home !== tab ? home : null
}

/**
 * Pick one of the Earthworks rail's tools, on the plan of the tab that goes with it. `driveway` is
 * the Area tool set to a driveway.
 */
export function pickEarthworksTool(button: 'select' | 'move' | 'retaining' | 'driveway' | 'measure', toggle = false) {
  stopBrush()
  const st = usePlan.getState()
  const tool: Tool = button === 'driveway' ? 'area' : button
  if (button === 'driveway') st.setAreaDefault('driveway')
  st.setTool(toggle && st.tool === tool ? 'select' : tool)
  const r = useRouter.getState().route
  if (r.kind !== 'app') return
  const to = earthworksTabFor(button, r.area === 'earthworks' ? r.tab : null)
  if (to) navigate({ ...tabRoute(r, 'earthworks', to), view: 'plan' })
  else if (r.view !== 'plan') navigate({ ...r, view: 'plan' }, { replace: true })
}

/**
 * A tool's key pressed on the plan. In Earthworks, its own tools open their tab (A is the
 * driveway there, as the rail says); Design's go to Design › Plan, with a line that says so.
 */
export function pickToolByKey(tool: Tool) {
  const r = useRouter.getState().route
  const area = r.kind === 'app' ? r.area : null
  if (area !== 'earthworks') return usePlan.getState().setTool(tool)
  if (toolGoes(tool, area) === 'here') {
    if (tool === 'select' || tool === 'measure') return usePlan.getState().setTool(tool)
    return pickEarthworksTool(tool === 'area' ? 'driveway' : (tool as 'move' | 'retaining'))
  }
  const def = TOOLS.find(t => t.id === tool)
  stopBrush()
  usePlan.getState().setTool(tool)
  if (r.kind === 'app') navigate({ ...tabRoute(r, 'design', 'plan'), view: 'plan' })
  showToast({ text: `${def?.label ?? 'That'} is one of Design’s tools, so this is Design › Plan now. Earthworks has the ground’s tools.` })
}
