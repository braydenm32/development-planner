// What Design › Ground › Place does to where the house sits: turn it, centre it, square it to the
// block, and start a new house's floor on its ground. Each is one undoable step.

import type { Survey } from '../lib/survey'
import type { Heightfield } from '../lib/terrain'
import { sidesAgain } from '../plan/earthSide'
import { firstFloorPlan } from '../plan/levelGround'
import type { Plan } from '../plan/model'
import { planBounds } from '../plan/ops'
import { centredPlacement, squaredTurn } from '../plan/placement'
import type { PlacementInfo } from '../plan/keyNumbers'
import { usePlan } from '../plan/store'
import { useRouter } from '../nav/router'
import { projectsNow } from '../projects/session'
import { aboveStreet } from '../start/sketch'
import { dismissToast, showToast } from '../safety/store'
import { rotateHouse } from './planNumbers'
import { moveHouseTo } from './houseMove'


/** The placement's turn (anticlockwise from east) as the panel shows it: degrees clockwise, 0 to 360. */
export const clockwiseOf = (rotation: number) => {
  const cw = Math.round(((((-rotation % 360) + 360) % 360) * 10)) / 10
  return cw === 360 ? 0 : cw
}

/** Degrees clockwise back to the placement's anticlockwise turn, in (-180, 180]. */
export const rotationFromClockwise = (cw: number) => {
  let r = -cw % 360
  if (r <= -180) r += 360
  if (r > 180) r -= 360
  return Math.round(r * 10) / 10 + 0
}

/** Turn the house about its own middle, then fit the plan to it again: the view turns with a house-square plan. */
export function turnHouse(rotation: number, survey: Survey) {
  moveHouseTo(p => rotateHouse(p, rotation), survey)
  usePlan.getState().requestFit('house')
}

/** Slide the house to the middle of the block. */
export function centreOnBlock(plan: Plan, survey: Survey) {
  const b = planBounds(plan)
  if (!b) return
  moveHouseTo(p => centredPlacement(p.placement, [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2], survey), survey)
}

/** Turn the house the least way that squares it to the nearest side of the block. */
export function squareToBoundary(info: PlacementInfo | null, survey: Survey) {
  const plan = usePlan.getState().plan
  if (!plan || !info?.sides.length) return
  const closest = [...info.sides].sort((a, b) => a.dist - b.dist)[0]
  turnHouse(squaredTurn(plan.placement.rotation, closest.angle), survey)
}

/**
 * After a run of walls: a house's first walls (none before the run) put its floor at the mean
 * ground under them, as its own undoable step, and say so.
 */
export function floorToFirstWalls(before: Plan, survey: Pick<Survey, 'origin'>, natural: Heightfield) {
  const st = usePlan.getState()
  if (!st.plan) return
  const first = firstFloorPlan(before, st.plan, survey, natural)
  if (!first) return
  // Retaining walls those walls were drawn on read the floor where it is now.
  st.commit(() => sidesAgain(first.plan))
  const after = usePlan.getState().plan
  // On a sketch block the RL is off a made-up datum: say how high above the street the floor is.
  const sketch = !!projectsNow().opened?.survey?.sketch
  const id = showToast({
    text: `Floor set ${sketch ? `${aboveStreet(first.rl)} (RL ${first.rl.toFixed(2)})` : `to RL ${first.rl.toFixed(2)}`}${first.raised ? ', so the slab’s pad isn’t dug below the ground round it' : ', the mean ground under the walls'}. Change it in Design › Ground › Place.`,
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
  // Its Undo only works while the plan is as it left it: the next change (a roof, a door) takes
  // the toast away instead of leaving it over the plan for its full time (U2).
  const stop = usePlan.subscribe(s => {
    if (s.plan === after) return
    stop()
    dismissToast(id)
  })
}

/** The tab a route is on, as "area/tab", or '' off the app. */
const tabOfRoute = (r: { kind: string; area?: string; tab?: string }) => (r.kind === 'app' ? `${r.area}/${r.tab}` : '')

// The Move tool is for where the house sits: going to another tab puts it down, so a drag on the
// plan there doesn't carry the house off (NU-20). Design › Ground (where Place is) keeps it.
useRouter.subscribe((s, prev) => {
  const to = tabOfRoute(s.route)
  if (to === tabOfRoute(prev.route) || to === 'design/ground') return
  const st = usePlan.getState()
  if (st.tool === 'move') st.setTool('select')
})
