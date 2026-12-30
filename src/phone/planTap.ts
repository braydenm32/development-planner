// Hears a finger draw on the plan: a tap, or a press and drag that drew something. A pan or a pinch
// isn't one. For what gets out of the way once drawing starts (the tool's card, src/shell/CanvasChrome.tsx).

import { useEffect, useRef } from 'react'
import { usePlan } from '../plan/store'
import { TAP_SLOP } from './gestures'

/**
 * Told this long after the finger lifts (ms): the browser sends the tap's click a moment later, to
 * whatever is under it by then, so nothing may move until it has.
 */
const AFTER_MS = 300

/** Call `drawn` after each tap or drawn stroke on the plan heard on `win`; returns the way to stop. */
export function watchDrawn(win: Pick<Window, 'addEventListener' | 'removeEventListener'>, drawn: () => void): () => void {
  let wait: ReturnType<typeof setTimeout> | undefined
  let down: { id: number; x: number; y: number; plan: unknown } | null = null
  const press = (e: PointerEvent) => {
    // A second finger makes it a pinch.
    const onPlan = e.isPrimary && !!(e.target as Element | null)?.closest?.('.plan-svg')
    down = onPlan ? { id: e.pointerId, x: e.clientX, y: e.clientY, plan: usePlan.getState().plan } : null
  }
  const lift = (e: PointerEvent) => {
    const was = down
    down = null
    if (!was || was.id !== e.pointerId) return
    const tap = Math.hypot(e.clientX - was.x, e.clientY - was.y) <= TAP_SLOP
    clearTimeout(wait)
    wait = setTimeout(() => (tap || usePlan.getState().plan !== was.plan) && drawn(), AFTER_MS)
  }
  const cancel = () => void (down = null)
  win.addEventListener('pointerdown', press, true)
  win.addEventListener('pointerup', lift, true)
  win.addEventListener('pointercancel', cancel, true)
  return () => {
    clearTimeout(wait)
    win.removeEventListener('pointerdown', press, true)
    win.removeEventListener('pointerup', lift, true)
    win.removeEventListener('pointercancel', cancel, true)
  }
}

/** The same from a component, while `on`. Listens beside the plan's own handling and changes none of it. */
export function useDrawnOnPlan(on: boolean, drawn: () => void) {
  const say = useRef(drawn)
  useEffect(() => {
    say.current = drawn
  })
  useEffect(() => (on ? watchDrawn(window, () => say.current()) : undefined), [on])
}
