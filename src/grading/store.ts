// The grading brush's settings while it's in use: Cut, Fill or the eraser, the level it paints to
// and its size. Kept for the session, not with the plan; what it paints goes into the plan.

import { create } from 'zustand'
import { groundRoute, onGround } from '../shell/parts'
import { navigate, useRouter } from '../nav/router'
import { housePadRL } from '../plan/platforms'
import type { Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { BRUSH_DEFAULT, BRUSH_MAX, BRUSH_MIN, type BrushMode } from './model'

/** The key that starts and stops the brush (every other plan letter is taken). */
export const BRUSH_KEY = 'B'

export interface BrushUi {
  /** The brush has the plan: a drag paints. */
  on: boolean
  mode: BrushMode
  /** The level it paints to (RL); none until one is set. */
  rl: number | null
  /** Radius (m). */
  radius: number
  /** The next click on the plan picks the level, from a contour or the ground there. */
  picking: boolean
}

export const useBrush = create<BrushUi>(() => ({ on: false, mode: 'cut', rl: null, radius: BRUSH_DEFAULT, picking: false }))

/** The level to start from: the house pad's, to the 10 mm. */
const startLevel = (plan: Plan | null) => (plan ? Math.round(housePadRL(plan) * 100) / 100 : null)

// Another project opened (a plan with no history either way): its ground is at its own height, so the
// brush starts again from that house's pad.
usePlan.subscribe((s, was) => {
  if (s.plan === was.plan || s.past.length || s.future.length) return
  useBrush.setState(b => ({ rl: b.on ? startLevel(s.plan) : null, picking: false }))
})

/** Design › Ground › Cut and fill (was Earthworks' Ground tab, and before that Cut & fill; old routes are mapped in ../nav/route.ts). */
export const isGroundTab = (part: string | undefined) => part === 'levelling'
/** Design › Ground › Retaining walls (was Earthworks' Walls tab). */
export const isWallsTab = (part: string | undefined) => part === 'retaining'
/** Whether Design › Ground › Cut and fill is open. */
export const onCutFill = (r: ReturnType<typeof useRouter.getState>['route']) => onGround(r, 'levelling')

/** Pick up the brush: from the panel, the B key or search. Opens Design › Ground › Cut and fill on the plan, where the brush lives. */
export function beginBrush(mode?: BrushMode) {
  const r = useRouter.getState().route
  if (!onCutFill(r) || (r.kind === 'app' && r.view !== 'plan')) navigate({ ...groundRoute(r, 'levelling'), view: 'plan' })
  const st = usePlan.getState()
  if (st.tool !== 'select') st.setTool('select')
  useBrush.setState(s => ({ on: true, picking: false, mode: mode ?? s.mode, rl: s.rl ?? startLevel(st.plan) }))
}

/** Put the brush down. */
export const stopBrush = () => useBrush.setState({ on: false, picking: false })

export const setBrushMode = (mode: BrushMode) => useBrush.setState({ mode })

export const setBrushLevel = (rl: number) => {
  if (Number.isFinite(rl)) useBrush.setState({ rl: Math.round(rl * 1000) / 1000, picking: false })
}

export const setBrushRadius = (r: number) => useBrush.setState({ radius: Math.min(BRUSH_MAX, Math.max(BRUSH_MIN, Math.round(r * 20) / 20)) })

/** Bigger or smaller by a step that suits the size: [ and ]. */
export const stepBrushRadius = (dir: 1 | -1) => {
  const r = useBrush.getState().radius
  // Going down from where the step changes takes the smaller step it came up by, so ] then [ is the size it was.
  const under = (at: number) => (dir > 0 ? r < at : r <= at)
  setBrushRadius(r + dir * (under(2) ? 0.25 : under(5) ? 0.5 : 1))
}

/** The next click picks the level (the brush stays up). */
export const startLevelPick = () => {
  const st = usePlan.getState()
  useBrush.setState(s => ({ on: true, picking: true, rl: s.rl ?? startLevel(st.plan) }))
}
export const stopLevelPick = () => useBrush.setState({ picking: false })
