// Remembering where the plan was left (src/plan/viewMemory.ts), and keeping the block still on the
// screen when the house moves without a drag.

import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import type { Vec2 } from '../lib/geom'
import { allInView } from '../plan/holdStill'
import { centreWithBlockStill } from '../plan/placement'
import { isPlace, loadPlanView, savePlanView } from '../plan/viewMemory'
import type { View } from './types'
import type { PlanState } from './usePlanState'

/** What the hooks that move the view share (useViewport.ts makes it). */
export interface ViewState {
  view: View | null
  setView: Dispatch<SetStateAction<View | null>>
  setFitAs: Dispatch<SetStateAction<{ target: 'house' | 'block'; token: number } | null>>
  /** The view a fit came to, held as it was drawn: it isn't one the person moved to, so it isn't remembered as a place. */
  heldFit: RefObject<View | null>
  /** When a list last asked for something to be framed. */
  focusedAt: RefObject<number>
  size: { w: number; h: number }
  /** The view as drawn, and how far the page is turned, for what runs after a drawing. */
  vRef: RefObject<View>
  rhoRef: RefObject<number>
  /** What the handlers outside React need: where to remember, and the view and screen now. */
  live: RefObject<{ key: string | null; view: View | null; fitToken: number; size: { w: number; h: number }; insets: PlanState['insets'] }>
}

export function useKeptView(now: PlanState, { view, setView, setFitAs, heldFit, focusedAt, vRef, rhoRef, live }: ViewState, settled: number, settle: () => void) {
  const { fitToken, plan, survey, viewKey } = now
  /** Whether these points (house frame) are in sight already, clear of what floats over the plan. */
  const showing = (pts: Vec2[]) => !fittingNow() && allInView(vRef.current, rhoRef.current, live.current.size, live.current.insets, pts)
  const fittingNow = () => !live.current.view || live.current.view.token !== live.current.fitToken

  /** Remember the view, when it's one the person moved to (not a fit, which remembers itself). */
  const saveView = () => {
    const m = live.current
    if (m.key && m.view && m.view.token === m.fitToken && m.view !== heldFit.current) savePlanView(m.key, { cx: m.view.cx, cy: m.view.cy, k: m.view.k })
  }
  useEffect(() => {
    if (settled) saveView()
    // Once for each time it settles; the view is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled])
  // The house moved without a drag (a typed distance, Centre on block, an undo) while the view is
  // one the person set: the block stays where it is on screen and the house moves, as in a drag.
  // The view is put right while the plan is being worked out, so the move draws once, not twice.
  const [sat, setSat] = useState({ at: plan.placement, view, key: viewKey, survey })
  const to = plan.placement
  if (sat.at !== to || sat.view !== view || sat.key !== viewKey || sat.survey !== survey) {
    const same = sat.view === view && sat.key === viewKey && sat.survey === survey
    if (!same || !view || view.token !== fitToken || (sat.at.e === to.e && sat.at.n === to.n && sat.at.rotation === to.rotation)) setSat({ at: to, view, key: viewKey, survey })
    else {
      const [cx, cy] = centreWithBlockStill([view.cx, view.cy], sat.at, to)
      const kept = { ...view, cx, cy }
      setSat({ at: to, view: kept, key: viewKey, survey })
      setView(kept)
      settle()
    }
  }
  // Leaving (Back, the 3D view) or the page going away keeps it too, so a wheel that hasn't
  // settled yet isn't lost.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') saveView()
    }
    window.addEventListener('pagehide', saveView)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', saveView)
      document.removeEventListener('visibilitychange', onHide)
      saveView()
    }
    // Once, for the life of the plan: what it saves is read when it goes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Another project: back to where it was left there; a project not opened before fits, as it
  // always has. Another floor keeps the view as it is: one view serves the whole drawing.
  const shownFor = useRef(viewKey)
  useLayoutEffect(() => {
    if (shownFor.current === viewKey) return
    shownFor.current = viewKey
    // Just framed for a list's row: that's what to see now.
    if (!viewKey || Date.now() - focusedAt.current < 1000) return
    const r = loadPlanView(viewKey)
    if (isPlace(r)) {
      setView({ ...r, token: fitToken })
      setFitAs(null)
    } else {
      setView(null)
      setFitAs(r ? { target: r.fit, token: fitToken } : null)
    }
    // Setters and refs, the same from one drawing to the next, are left out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey, fitToken])

  return showing
}
