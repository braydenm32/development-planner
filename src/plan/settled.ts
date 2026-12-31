// The plan the slow working-out reads (earthworks, balance, the checks, the key numbers, costs): the
// plan itself, except while something is being dragged. Each pointer move of a drag changes the
// plan, and working everything out again on every one made the drag stutter. During a drag this
// stays at the plan as it was, catches up whenever the pointer rests for a moment, and is the plan
// again the moment the drag ends. So the wall follows the pointer at once and the numbers follow a
// beat behind. A click that places a wall while the pointer is on its way to the next corner is
// the same: the numbers catch up when the pointer rests (src/pointer/still.ts).

import { createContext, useContext } from 'react'
import { create } from 'zustand'
import type { Vec2 } from '../lib/geom'
import type { Plan } from './model'
import { pointerMoving, whenStill } from '../pointer/still'
import { calcModeNow, useCalcMode } from '../speed/mode'
import { livePlanNow, usePlan } from './store'

/** How long the pointer rests mid-drag before the numbers catch up (ms). */
export const SETTLE_MS = 140

/**
 * The plan as it was when the drag began, or when the pointer last rested. `behind` while a
 * change made with the pointer on the move is waiting for it to rest.
 */
export const useRested = create<{ plan: Plan | null; behind: boolean }>(() => ({ plan: usePlan.getState().plan, behind: false }))

let timer: ReturnType<typeof setTimeout> | undefined
let callOff: (() => void) | undefined
const catchUp = () => {
  callOff = undefined
  useRested.setState({ plan: livePlanNow(), behind: false })
}
function clear() {
  if (timer !== undefined) {
    clearTimeout(timer)
    timer = undefined
  }
  callOff?.()
  callOff = undefined
}
usePlan.subscribe(s => {
  clear()
  const rested = useRested.getState()
  const now = s.moving ?? s.plan
  if (now === rested.plan) {
    if (rested.behind) useRested.setState({ behind: false })
    return
  }
  // How soon the numbers follow is the owner's choice (src/speed/mode.ts).
  const mode = calcModeNow()
  // A step on from the rested plan (a wall placed, a drag, Undo, Redo). Anything else, another project above all, is at once.
  const step = !!rested.plan && (s.gestureStart === rested.plan || s.past.includes(rested.plan) || s.future.includes(rested.plan))
  if (mode === 'ask' && step) {
    // Not until asked (catchUpNow).
    if (!rested.behind) useRested.setState({ behind: true })
  } else if (s.gestureStart !== null) {
    // Mid-drag the numbers follow each metre the drag carries things, not every step of it: the
    // walls follow the pointer at once, and the earthworks and checks catch up a metre at a time
    // (Live), or when the pointer rests a metre or more on (When I pause). All at the drop.
    if (!rested.plan || !now || movedFar(rested.plan, now))
      timer = setTimeout(
        () => {
          timer = undefined
          useRested.setState({ plan: livePlanNow(), behind: false })
        },
        mode === 'live' ? 0 : SETTLE_MS,
      )
  }
  // Made while the pointer is moving, it waits for it to rest (src/pointer/still.ts).
  else if (mode !== 'live' && step && pointerMoving()) {
    if (!rested.behind) useRested.setState({ behind: true })
    callOff = whenStill(catchUp)
  } else catchUp()
})

/** How far a drag has to carry a wall, an area or a piece before the numbers catch up mid-drag (m). */
const DRAG_STEP = 1

const far = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= DRAG_STEP

/** Has anything been added, taken away or moved DRAG_STEP or more between two plans? Openings, rooms and the rest sliding along don't count. */
function movedFar(from: Plan, to: Plan): boolean {
  const list = <T extends { id: string }>(a: T[], b: T[], moved: (x: T, y: T) => boolean) => {
    if (a === b) return false
    if (a.length !== b.length) return true
    const by = new Map(a.map(x => [x.id, x]))
    for (const y of b) {
      const x = by.get(y.id)
      if (!x) return true
      if (x !== y && moved(x, y)) return true
    }
    return false
  }
  return (
    list(from.walls, to.walls, (x, y) => far(x.a, y.a) || far(x.b, y.b) || x.level !== y.level || x.kind !== y.kind) ||
    list(from.areas, to.areas, (x, y) => x.pts.length !== y.pts.length || x.pts.some((p, i) => far(p, y.pts[i]))) ||
    list(from.furniture, to.furniture, (x, y) => far(x.at, y.at)) ||
    from.placement !== to.placement && (Math.hypot(from.placement.e - to.placement.e, from.placement.n - to.placement.n) >= DRAG_STEP || from.placement.rotation !== to.placement.rotation || from.placement.ffl !== to.placement.ffl)
  )
}

/** Bring the numbers up to the plan as it is now: Update, when they are set to wait until asked, and whatever needs them current. */
export function catchUpNow(): void {
  if (livePlanNow() === useRested.getState().plan && !useRested.getState().behind) return
  clear()
  catchUp()
}

// A change of setting leaves nothing waiting under the old one.
useCalcMode.subscribe(catchUpNow)

/**
 * While the earthworks for a change are still being worked out on a background worker
 * (src/plan/earthAway.ts): the plan the earthworks on show belong to. The numbers stay with it
 * until the new earthworks arrive, so they are never worked out from a plan and earthworks that
 * don't match. Null the rest of the time.
 */
export const useHeld = create<{ plan: Plan | null }>(() => ({ plan: null }))

/**
 * Outside React: the plan the slow working-out reads now. useSettledPlan's twin for the tests (the
 * app itself calls useSettledPlan), giving what it gives for the plan being drawn: change the two
 * together.
 */
export function settledPlanNow(): Plan | null {
  const now = livePlanNow()
  const held = useHeld.getState().plan
  if (held && now) return held
  return (usePlan.getState().gestureStart !== null || useRested.getState().behind) && now ? (useRested.getState().plan ?? now) : now
}

/**
 * The plan the earthworks on show belong to, for a figure beside something drawn or typed that shows at once:
 * `live`, but the plan before the change for the moment new earthworks take to arrive. While something is dragged
 * it is `live`: what follows the pointer says its figures as it goes.
 */
export function useHeldPlan(live: Plan): Plan {
  const now = usePlan(s => s.gestureStart === null && s.plan === live)
  const held = useHeld(s => s.plan)
  return now && held ? held : live
}

/**
 * `live` (the plan a caller has), but during a drag the plan as it last rested, and for the moment
 * new earthworks take to arrive, the plan the ones on show belong to. Everything worked
 * out from it in one render is worked out from the same plan. A plan that isn't the one being
 * drawn (a shared view's, another option's, one already settled) comes back as it is.
 */
export function useSettledPlan<P extends Plan | null>(live: P): P {
  const now = usePlan(s => live === s.plan || live === s.moving)
  const dragging = usePlan(s => s.gestureStart !== null)
  const carried = usePlan(s => s.moving !== null)
  const rested = useRested(s => s.plan)
  const behind = useRested(s => s.behind)
  const held = useHeld(s => s.plan)
  const still = useContext(StillDrawing)
  // The plan's own drawing stays as it was while something in it is dragged (src/planedit/Carried.tsx).
  if (!now || (still && carried)) return live
  if (live && held) return held as P
  return (dragging || behind) && live && rested ? (rested as P) : live
}

/** Round the plan's own drawing: what is in it waits for a drag to be let go, as the drawing does. */
export const StillDrawing = createContext(false)
