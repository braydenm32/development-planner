// Where a plan tool lives on Design's ground tabs (FL-15, TI-19). Each tool on the ground's rail opens
// the part whose panel goes with it, as the grading brush opens Cut and fill: Move house opens Place (its
// distances to the boundary), Retaining wall opens Retaining walls and Driveway opens the Driveway tab,
// each with a line that says where it went and a way back (GROUND-8).
// The house's drawing tools aren't on that rail: their keys, pressed there, go to Design › Plan with the
// tool in hand and say so, as B goes the other way.

import { navigate, useRouter } from '../nav/router'
import { tabRoute, type AppRoute, type Route } from '../nav/route'
import { DESIGN_RAIL, TOOLS } from '../components/tools'
import { usePlan, type Tool } from '../plan/store'
import { stopBrush } from '../grading/store'
import { showToast } from '../safety/store'
import { GROUND_PARTS, groundRoute, onGroundTabs, useParts, type GroundPart } from './parts'

/** The plan tools on the ground's rail (its Driveway button is the Area tool, set to a driveway). */
const EARTHWORKS_TOOLS: readonly Tool[] = ['select', 'move', 'retaining', 'area', 'measure']

/** Where on the ground's tabs each rail tool opens, by the rail's button id: a part of Ground, or the Driveway tab. Select and Measure stay where they are. */
const EARTHWORKS_TOOL_TAB: Readonly<Record<string, GroundPart | 'driveway'>> = { move: 'place', retaining: 'retaining', driveway: 'driveway', brush: 'levelling' }

/** The rail buttons' names, as the rail shows them. */
const RAIL_LABEL: Record<'select' | 'move' | 'retaining' | 'driveway' | 'measure', string> = { select: 'Select', move: 'Move house', retaining: 'Retaining wall', driveway: 'Driveway', measure: 'Measure' }

/** A spot on the ground's tabs in words: "Design › Ground › Retaining walls", "Design › Driveway". */
const spotName = (to: GroundPart | 'driveway') => (to === 'driveway' ? 'Design › Driveway' : `Design › Ground › ${GROUND_PARTS.find(p => p.id === to)?.label ?? 'Place'}`)

/** Where on the ground's tabs a route is: the Driveway tab, or the part of Ground shown; null elsewhere. */
function groundSpot(r: Route): GroundPart | 'driveway' | null {
  if (!onGroundTabs(r) || r.kind !== 'app') return null
  return r.tab === 'driveway' ? 'driveway' : useParts.getState().ground
}

/** Where a tool picked goes: picked here, or, for one of the house's tools picked on the ground's tabs, in Design › Plan. */
export function toolGoes(tool: Tool, ground: boolean): 'here' | 'design' {
  return ground && !EARTHWORKS_TOOLS.includes(tool) ? 'design' : 'here'
}

/** A tool card's title: on the ground's tabs the Area tool set to a driveway is the rail's Driveway, and says so (TI-21, FL-15). */
export function toolCardLabel(tool: Tool, areaKind: string, ground: boolean): string {
  if (tool === 'area' && areaKind === 'driveway' && ground) return 'Driveway'
  return TOOLS.find(t => t.id === tool)?.label ?? tool
}

/** Where a ground rail button goes, when it isn't there already; null to stay. */
export function earthworksTabFor(button: string, at: string | null): GroundPart | 'driveway' | null {
  const home = EARTHWORKS_TOOL_TAB[button]
  return home && home !== at ? home : null
}

/**
 * Pick one of the ground rail's tools, on the plan of the part that goes with it. `driveway` is
 * the Area tool set to a driveway.
 */
export function pickEarthworksTool(button: 'select' | 'move' | 'retaining' | 'driveway' | 'measure', toggle = false) {
  stopBrush()
  const st = usePlan.getState()
  const tool: Tool = button === 'driveway' ? 'area' : button
  // Driveways for now: the Outdoor area tool's own type comes back when it's put down or Ground is left.
  if (button === 'driveway') st.drawDriveways()
  st.setTool(toggle && st.tool === tool ? 'select' : tool)
  const r = useRouter.getState().route
  if (r.kind !== 'app') return
  const to = earthworksTabFor(button, groundSpot(r))
  if (to) {
    navigate({ ...(to === 'driveway' ? tabRoute(r, 'design', 'driveway') : groundRoute(r, to)), view: 'plan' })
    // The panel changed with the tool: say where it went, with the way back, as the grading brush does (GROUND-8).
    showToast({ text: `${RAIL_LABEL[button]}: you’re now in ${spotName(to)}.`, link: { label: 'Back', go: () => navigate(r) } })
  } else if (r.view !== 'plan') navigate({ ...r, view: 'plan' }, { replace: true })
}

/**
 * A tool's key pressed on the plan. On the ground's tabs, its own tools open their part (A is the
 * driveway there, as the rail says); the house's go to Design › Plan, with a line that says so.
 */
export function pickToolByKey(tool: Tool) {
  const r = useRouter.getState().route
  if (!onGroundTabs(r)) return usePlan.getState().setTool(tool)
  if (toolGoes(tool, true) === 'here') {
    if (tool === 'select' || tool === 'measure') return usePlan.getState().setTool(tool)
    return pickEarthworksTool(tool === 'area' ? 'driveway' : (tool as 'move' | 'retaining'))
  }
  const def = TOOLS.find(t => t.id === tool)
  stopBrush()
  usePlan.getState().setTool(tool)
  if (r.kind === 'app') {
    navigate({ ...tabRoute(r, 'design', 'plan'), view: 'plan' })
    // The tool's Done comes back here: Ground (or Driveway) was where they were working.
    cameFrom = r
  }
  // Said the same for a wall, a fence or a note: where it is drawn, not what it is part of.
  showToast({ text: `${def?.label ?? 'That'} is drawn on Design › Plan, so you are there now. Its Done takes you back to ${r.kind === 'app' && r.tab === 'driveway' ? 'Driveway' : 'Ground'}.` })
}

/**
 * Where a house tool's key, pressed on the ground's tabs, came to Design › Plan from. Its Done goes
 * back there, as long as they are still on that plan.
 */
let cameFrom: AppRoute | null = null
const onDesignPlan = (r: Route) => r.kind === 'app' && r.area === 'design' && r.tab === 'plan'

/** A tool card's Done: back to Select, and back to the panel the tool's key was pressed in, on the level drawn on now. */
export function toolDone() {
  usePlan.getState().setTool('select')
  const back = cameFrom
  cameFrom = null
  const r = useRouter.getState().route
  if (back && r.kind === 'app' && onDesignPlan(r)) navigate({ ...back, level: r.level ?? back.level, view: r.view, sel: r.sel })
}

/**
 * Leaving the ground's tabs puts the Area tool back to the type picked for it, after the Driveway
 * button had it drawing driveways: the Outdoor area tool never comes up on Driveway by itself.
 */
function leaveGroundTabs(from: Route, to: Route) {
  if (onGroundTabs(from) && !onGroundTabs(to)) usePlan.getState().endDriveway()
}

/** Whether the rail shown on a route has a button that lights for the tool in hand. */
export function toolOnRail(tool: Tool, areaKind: string, ground: boolean): boolean {
  if (tool === 'select') return true
  // The ground's Driveway button is the Area tool only while it draws driveways.
  if (ground) return EARTHWORKS_TOOLS.includes(tool) && (tool !== 'area' || areaKind === 'driveway')
  return DESIGN_RAIL.some(t => t.id === tool)
}

/**
 * The rail changes between the ground's tabs and the rest of Design. A tool in hand that the new
 * rail has no button for is put down, so the lit button always says what a click will do (as the
 * brush is put down on leaving Ground). What was drawn so far stays: each wall is kept as it's clicked.
 */
function putDownOffRail(from: Route, to: Route) {
  const ground = onGroundTabs(to)
  if (onGroundTabs(from) === ground) return
  const st = usePlan.getState()
  if (!toolOnRail(st.tool, st.areaDefault, ground)) st.setTool('select')
}

useRouter.subscribe((s, prev) => {
  if (s.route !== prev.route) {
    leaveGroundTabs(prev.route, s.route)
    putDownOffRail(prev.route, s.route)
  }
  // Gone on from the plan a key brought them to: Done stays where it is then.
  if (cameFrom && !onDesignPlan(s.route)) cameFrom = null
})
