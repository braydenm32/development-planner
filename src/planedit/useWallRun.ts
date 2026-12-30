// A run of walls being drawn, one after another: what the plan was before it, so its questions wait for
// the end, and each wall with its corner, so Undo and Redo part way through take both.

import { useEffect, useEffectEvent, useRef } from 'react'
import { floorToFirstWalls } from '../components/placeActions'
import { wallsPlaced } from '../flow/store'
import type { Vec2 } from '../lib/geom'
import type { Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import type { FaceRun } from '../plan/wallFace'
import type { Drafting } from './useDraft'
import type { PlanState } from './usePlanState'

export type WallRun = ReturnType<typeof useWallRun>

export function useWallRun(now: PlanState, draft: Drafting) {
  const { draftKey, level, survey, terrain } = now
  const { chain, updateDraft } = draft
  // The plan before the run of walls being drawn now, so the floor type question waits until the
  // run ends (closed, double-clicked or Esc) rather than popping up over the drawing mid-run.
  const chainStart = useRef<{ plan: Plan; level: string } | null>(null)
  const askAfterChain = () => {
    const c = chainStart.current
    chainStart.current = null
    if (!c) return
    // A house's first walls: its floor starts at the mean ground under them (src/plan/levelGround.ts).
    floorToFirstWalls(c.plan, survey, terrain.grid)
    wallsPlaced(c.plan, c.level)
  }
  // Switching tool or level drops the run, and leaving the plan ends it: ask then.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => askAfterChain, [draftKey])
  /** The walls of a run drawn by a face so far, so each corner can meet the next wall. */
  const faceRun = useRef<FaceRun>({ ids: [] })
  /**
   * The run of walls being drawn, wall by wall: the plan before and after each, and the run's
   * corners once it was in (`at`: how many of them stand now). Undo and Redo part way through a
   * run take the run's corners with its walls, so the next wall starts from a corner that is
   * still there (draw-04).
   */
  const runSteps = useRef<{ at: number; steps: { before: Plan; after: Plan; chain: Vec2[]; face: FaceRun }[] }>({ at: 0, steps: [] })
  const forgetRun = () => {
    runSteps.current = { at: 0, steps: [] }
  }
  useEffect(() => forgetRun, [draftKey])
  /** A corner of the run went down, from the plan as it was `before`: with its wall, or (one already there) without. */
  const noteRunStep = (before: Plan, corners: Vec2[]) => {
    const r = runSteps.current
    const after = usePlan.getState().plan!
    // No wall was added: Undo takes this corner off on its own (looseCorner, below).
    if (after === before) return
    r.steps = [...r.steps.slice(0, r.at), { before, after, chain: corners, face: faceRun.current }]
    r.at = r.steps.length
  }
  /** The plan changed under a run: when Undo or Redo took it to before or after one of the run's walls, the run's corners follow. */
  const followRun = useEffectEvent((now: Plan) => {
    const r = runSteps.current
    if (!r.at && !r.steps.length) return
    if (r.at > 0 && now === r.steps[0].before) {
      // Every wall of the run is undone: only its first corner is left, and nothing to ask about.
      r.at = 0
      chainStart.current = null
      faceRun.current = { ids: [] }
      const first = r.steps[0].chain.slice(0, 1)
      updateDraft(() => ({ chain: first, typed: '' }))
      return
    }
    const i = r.steps.findIndex(s => s.after === now)
    if (i < 0 || i + 1 === r.at) return
    r.at = i + 1
    chainStart.current ??= { plan: r.steps[0].before, level }
    faceRun.current = r.steps[i].face
    const corners = r.steps[i].chain
    updateDraft(() => ({ chain: corners, typed: '' }))
  })
  useEffect(
    () =>
      usePlan.subscribe((s, prev) => {
        if (s.plan && s.plan !== prev.plan) followRun(s.plan)
      }),
    [],
  )
  /** Whether the run's last corner is down with no wall of its own in the plan: its first corner, or one put on a wall already there. */
  const looseCorner = () => {
    const r = runSteps.current
    return chain.length > (r.at > 0 ? r.steps[r.at - 1].chain.length : 0)
  }
  const finishChain = () => {
    forgetRun()
    updateDraft(() => ({ chain: [], typed: '' }))
    askAfterChain()
  }
  /** Walls made some other way (a rectangle room), from the plan before them: what a run asks once it ends. */
  const askSince = (before: Plan) => {
    chainStart.current = { plan: before, level }
    askAfterChain()
  }
  return { askSince, chainStart, askAfterChain, faceRun, forgetRun, noteRunStep, looseCorner, finishChain }
}
