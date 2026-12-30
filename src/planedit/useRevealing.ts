// The plan sliding by itself, by as little as it can, so that what was picked or asked for can be seen:
// clear of the card at the right, clear of a phone's sheet, or framed for a row of a list.

import { useEffect, useRef } from 'react'
import type { Vec2 } from '../lib/geom'
import { clearOfSheet } from '../phone/gestures'
import { selectionScreenY } from '../phone/selectionPeek'
import { usePlanFocus } from '../plan/planFocus'
import { revealShift, selectionPoints } from '../plan/reveal'
import { usePlan } from '../plan/store'
import type { Hand } from './useHand'
import type { ViewState } from './useKeptView'
import type { PlanState } from './usePlanState'

interface Revealing extends Pick<ViewState, 'setView' | 'setFitAs' | 'focusedAt' | 'size' | 'vRef' | 'rhoRef' | 'live'> {
  setAround: (to: { pts: Vec2[]; token: number }) => void
  rho: number
  /** Whether some points are in sight already (useKeptView.ts). */
  showing: (pts: Vec2[]) => boolean
}

export function useRevealing(now: PlanState, hand: Hand, { setView, setFitAs, setAround, focusedAt, size, vRef, rho, rhoRef, live, showing }: Revealing) {
  const { fitToken, frame, insets, plan, selection, touch, wallZoom } = now
  const { drag, lastDown, pressedAt } = hand
  const rc = Math.cos(rho)
  const rs = Math.sin(rho)
  useEffect(() => {
    if (!wallZoom) return
    // A wall already in sight is pointed at where it is: the plan doesn't move (src/plan/holdStill.ts).
    if (showing(wallZoom.pts)) return
    setAround({ pts: wallZoom.pts, token: fitToken })
    setView(null)
    // Once for each wall asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallZoom?.token])

  // The selection's card opens over the right of the plan. Something picked from elsewhere (a list,
  // a key, search) that lies under it slides out by just enough to see it (src/plan/reveal.ts).
  // Something picked on the plan itself was where the person pointed: the plan holds still, so
  // the next click lands where they mean it to.
  const coveredRight = insets?.r ?? 0
  const selId = selection?.id
  // The card's width settling just after the pick counts with it; widening later doesn't move the plan.
  const pickedAt = useRef({ id: selId, at: -Infinity })
  if (pickedAt.current.id !== selId) pickedAt.current = { id: selId, at: performance.now() }
  useEffect(() => {
    if (!frame || !selId) return
    const t = performance.now()
    if (drag.current || t - pressedAt.current < 1500 || t - pickedAt.current.at > 1000) return
    const slide = () => {
      const st = usePlan.getState()
      const cur = vRef.current
      const { size: sz, insets: ins } = live.current
      if (!st.plan || !st.selection || !ins) return
      const xs = selectionPoints(st.plan, st.selection).map(p => ((p[0] - cur.cx) * rc - (p[1] - cur.cy) * rs) * cur.k + sz.w / 2)
      const d = revealShift(xs, sz.w, ins) / cur.k
      if (d > 0) setView({ ...cur, cx: cur.cx + d * rc, cy: cur.cy - d * rs, token: live.current.fitToken })
    }
    slide()
    // Only as the selection or the card's width changes: panning afterwards is the person's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId, coveredRight])

  // A phone's sheet opens over the lower half of the plan, often on top of what was just tapped:
  // the plan slides up (at the same zoom) so the thing shows in the part left clear (PH-12).
  const sheet = touch?.phone ? (frame?.sheet ?? 0) : 0
  const lastSheet = useRef({ sheet, sel: selection?.id })
  useEffect(() => {
    const before = lastSheet.current
    lastSheet.current = { sheet, sel: selection?.id }
    const d = lastDown.current
    const tapped = !!d && performance.now() - d.t <= 1500
    // The one-line peek opening into the full card: the selection itself is what must show (src/phone/SelectionPeek.tsx).
    const opened = !tapped && !!selection && before.sel === selection.id && sheet > before.sheet
    const y = tapped ? d!.y : opened ? selectionScreenY(plan, selection!, vRef.current, rhoRef.current, size) : null
    if (!sheet || !selection || y === null) return
    lastDown.current = null
    const was = vRef.current
    const to = clearOfSheet(y, size.h, frame?.insets.t ?? 0, sheet)
    if (!to) return
    // Slide the page by `to` pixels: what was at the tap ends up in the middle of the clear part.
    const qy = to / was.k
    setView({ ...was, cx: was.cx - qy * Math.sin(rhoRef.current), cy: was.cy - qy * Math.cos(rhoRef.current), token: fitToken })
    // Once for each tap that a sheet then covers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, selection])

  // A list's row asks for something to be framed (src/plan/planFocus.ts), often on another level:
  // the level's own view (above) gives way to it.
  useEffect(
    () =>
      usePlanFocus.subscribe(f => {
        focusedAt.current = Date.now()
        // Already in sight (on whichever level): the plan stays where it is.
        if (showing(f.of)) return
        setView(null)
        setFitAs(null)
        setAround({ pts: f.pts, token: live.current.fitToken })
      }),
    // Once, for the life of the plan: what it reads is kept in refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
}
