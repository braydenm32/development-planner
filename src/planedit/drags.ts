// A drag on the plan ending some other way than by letting go: Esc or a second finger puts it back. And
// the drag that draws, with the tools that draw from point to point (src/pointer/dragDraw.ts).

import type { Vec2 } from '../lib/geom'
import { usePlan } from '../plan/store'
import type { PlanEnv } from './env'
import type { Placing } from './placing'
import type { Drag } from './types'
import { continuesRun, pastSlop } from '../pointer/dragDraw'
import { startSectionLine, useSections } from '../sections/store'

/** The drags Esc puts back where they began; a pan has nothing to put back, and the brush and a drawing drag see to their own. */
const ESC_CANCELS = new Set<Drag['type']>(['joint', 'wall', 'opening', 'room', 'areaVertex', 'move', 'houseTurn', 'roofVertex', 'stair', 'furniture', 'furnitureTurn', 'group', 'box', 'sketch', 'land'])

export type Drags = ReturnType<typeof planDrags>

export function planDrags(env: PlanEnv, { placeWallPoint, placeRetainingPoint, clickAt }: Placing) {
  const { tool } = env.now
  const { downAt, drag, escaped, fingerHold, setBox, setCursor, setDragKind, shift } = env.hand
  const { chain, stairStart, typed, updateDraft } = env.draft
  const { S, landGlide, setView } = env.screen
  const { snapHere, typedEnd } = env.aim
  const { finishChain } = env.run
  const { brush, ld, mn, sections, sk } = env.tools
  const { notify } = usePlan.getState()

  /** Drop what a finger started (a drag, or a drag's changes) when a second finger turns it into a pinch. */
  const cancelDrag = () => {
    landGlide()
    clearTimeout(fingerHold.current?.timer)
    fingerHold.current = null
    const d = drag.current
    drag.current = null
    downAt.current = null
    setDragKind(null)
    // A drag that was drawing: the first point it put down goes again.
    if (d?.type === 'draw' && d.placedFirst) drawRun().drop()
    // The sketch and landscape layers let go of what they were dragging; the plan goes back below.
    if (d?.type === 'sketch') sk.release()
    if (d?.type === 'land') ld.release()
    if (d?.type === 'brush') brush.cancel()
    else if (d && d.type !== 'pan') {
      const start = usePlan.getState().gestureStart
      if (start) usePlan.setState({ plan: start, gestureStart: null })
      setCursor(null)
    }
  }

  /**
   * Esc while a drag is under way puts things back where the drag began (TI-03), as the grading
   * brush drops its stroke: the house, a wall, a corner, a piece, a group. True when it did.
   */
  const escapeDrag = (): boolean => {
    const d = drag.current
    if (!d || !ESC_CANCELS.has(d.type)) return false
    if (d.type === 'move' || d.type === 'houseTurn') setView(d.start)
    if (d.type === 'box') setBox(null)
    cancelDrag()
    escaped.current = true
    notify('Put back where it was.')
    return true
  }

  // Esc during a press and drag that draws: the run ends as it would anyway (usePlanKeys.ts), and letting go starts no new one.
  const endDrawing = () => {
    if (drag.current?.type !== 'draw') return
    drag.current = null
    setDragKind(null)
    escaped.current = true
  }

  /** The run a drag would draw on from, with the tool out now: its last point, ending it, and dropping a lone first point. */
  const drawRun = (): { last: Vec2 | null; end: () => void; drop: () => void } => {
    if (sections.active) return { last: useSections.getState().drawing?.a ?? null, end: startSectionLine, drop: startSectionLine }
    if (tool === 'measure') return { last: mn.last, end: () => void mn.dblclick(), drop: mn.drop }
    if (tool === 'sketch') return { last: sk.last, end: sk.end, drop: sk.end }
    const clearStair = () => updateDraft(() => ({ stairStart: null }))
    if (tool === 'stair') return { last: stairStart, end: clearStair, drop: clearStair }
    return { last: chain.at(-1) ?? null, end: finishChain, drop: finishChain }
  }

  /**
   * A drawing press moving: once past its slop it's a drag, and the press point goes down as a
   * click would put it (unless the press was on the run's last point, which it carries on from).
   * Pressed away from a run under way, the run ends first and the point goes down on the next move,
   * once the plan has caught up.
   */
  const moveDrawDrag = (d: Extract<Drag, { type: 'draw' }>, sx: number, sy: number, free: boolean, shiftKey: boolean) => {
    if (d.pending) {
      d.pending = false
      d.placedFirst = true
      clickAt(d.world, free, shiftKey)
      return
    }
    if (d.started || !pastSlop({ x: d.sx, y: d.sy }, { x: sx, y: sy }, d.slop)) return
    d.started = true
    const run = drawRun()
    if (run.last && continuesRun({ x: d.sx, y: d.sy }, { x: S(run.last)[0], y: S(run.last)[1] })) return
    if (run.last) {
      run.end()
      d.pending = true
      return
    }
    d.placedFirst = true
    clickAt(d.world, free, shiftKey)
  }

  /** The release of a drag that drew: the next click, at the release (a typed length still sets a wall's length). */
  const endDrawDrag = (d: Extract<Drag, { type: 'draw' }>, world: Vec2, free: boolean, shiftKey: boolean) => {
    shift.current = shiftKey
    if (d.pending) {
      // Let go before the plan caught up: the press point starts the next run.
      clickAt(d.world, free, shiftKey)
      return
    }
    const from = chain.at(-1)
    if ((tool === 'wall' || tool === 'retaining') && typed && from) {
      const end = typedEnd(from, snapHere(world, { anchor: from, points: chain.slice(0, 1), free }).p)
      if (end) {
        if (tool === 'wall') placeWallPoint(end)
        else placeRetainingPoint(end)
        return
      }
    }
    clickAt(world, free, shiftKey)
  }
  return { cancelDrag, escapeDrag, endDrawing, moveDrawDrag, endDrawDrag }
}
