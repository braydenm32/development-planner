// Panning and zooming without drawing the plan again on every step (src/plan/glide.ts): the picture of
// it moves at once, and the plan is drawn at the new view when the move rests. The wheel is here too.

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { panBy, zoomAbout } from '../phone/gestures'
import { coolGlide, GLIDE_REST_MS, GLIDE_WARM_MS, glideSpent, glideTransform, placeGlide, warmGlide } from '../plan/glide'
import { wheelZoom } from '../plan/viewMemory'
import type { View } from './types'
import { wheelPan } from '../pointer/wheel'

/** How long after the last wheel notch the view counts as settled, and is remembered (ms). */
const WHEEL_SETTLE_MS = 250

interface GlideOf {
  svgRef: RefObject<SVGSVGElement | null>
  canvasRect: () => DOMRect
  /** The view the plan is drawn at, how far the page is turned, and the canvas's size. */
  v: View
  vRef: RefObject<View>
  rho: number
  rhoRef: RefObject<number>
  size: { w: number; h: number }
  setView: (to: View) => void
  settle: () => void
  /** Something is being dragged, or pinched. */
  busy: () => boolean
}

export function useGlide({ svgRef, canvasRect, v, vRef, rho, rhoRef, size, setView, settle, busy }: GlideOf) {
  /** The view a pan or zoom has reached while the plan is still drawn at the one before (src/plan/glide.ts). */
  const glide = useRef<View | null>(null)
  const glideTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const warmTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The view a pan or zoom last asked to be drawn at. */
  const landing = useRef<View | null>(null)

  // ---- Panning and zooming without redrawing (src/plan/glide.ts) ----
  // While the plan is panned or zoomed, the plan as drawn is moved and scaled as a picture, which
  // costs the same however much is on it; it is drawn afresh at the new view when the move stops
  // (or has gone far enough to run out of picture).
  const drawnAt = useRef({ v, rho, size })
  /** The view now: where a pan or zoom has got to, else the one drawn. */
  const viewNow = (): View => glide.current ?? vRef.current
  const showGlide = () => {
    const stage = svgRef.current?.parentElement
    if (!stage) return
    const to = glide.current
    const d = drawnAt.current
    placeGlide(stage, to && to.token === d.v.token ? glideTransform(d.v, to, d.rho, d.size) : null)
  }
  /** Draw the plan at the view a pan or zoom has reached. */
  const landGlide = () => {
    clearTimeout(glideTimer.current)
    const to = glide.current
    if (to) {
      landing.current = to
      setView(to)
    } else showGlide()
  }
  /** Pan or zoom to a view: the drawn plan moves there at once, and is redrawn `rest` ms after the last move (never, until asked, without it). */
  const glideTo = (to: View, rest?: number) => {
    const d = drawnAt.current
    clearTimeout(glideTimer.current)
    if (to.token !== d.v.token) {
      glide.current = null
      setView(to)
      return
    }
    glide.current = to
    if (glideSpent(glideTransform(d.v, to, d.rho, d.size), d.size)) {
      // Too far, or too much bigger or smaller, for the picture: draw it now and carry on from there.
      landing.current = to
      setView(to)
      return
    }
    showGlide()
    if (rest !== undefined) glideTimer.current = setTimeout(landGlide, rest)
  }
  /** For the handlers set up once (the wheel). */
  const glideToRef = useRef(glideTo)
  useLayoutEffect(() => {
    const same = (a: View | null, b: View) => !!a && a.cx === b.cx && a.cy === b.cy && a.k === b.k && a.token === b.token
    const was = drawnAt.current
    drawnAt.current = { v, rho, size }
    glideToRef.current = glideTo
    const stage = svgRef.current?.parentElement
    const g = glide.current
    const ours = same(g, v) || same(landing.current, v)
    if (g && same(g, v)) glide.current = null
    else if (g && !same(was.v, v) && !ours) {
      // The view was set some other way (a fit, a key, a button) part way through: that stands.
      glide.current = null
      clearTimeout(glideTimer.current)
    }
    if (stage && (was.size.w !== size.w || was.size.h !== size.h || was.rho !== rho || (!same(was.v, v) && !ours))) {
      // A view that changed without a picture (the house moved, a zoom button, a fit, the canvas
      // resized) may change again next frame: without its margin the drawing paints faster. It
      // gets it back once the view has stayed put.
      coolGlide(stage)
      clearTimeout(warmTimer.current)
      warmTimer.current = setTimeout(warmSoon, GLIDE_WARM_MS)
    }
    showGlide()
  })
  /** Put the margin on once nothing is being dragged; while something is, look again shortly. */
  const warmSoon = () => {
    const stage = svgRef.current?.parentElement
    if (!stage) return
    if (busy()) warmTimer.current = setTimeout(warmSoon, GLIDE_WARM_MS)
    else warmGlide(stage)
  }
  useEffect(() => {
    warmTimer.current = setTimeout(warmSoon, GLIDE_WARM_MS)
    return () => clearTimeout(warmTimer.current)
    // Once, as the plan opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => () => clearTimeout(glideTimer.current), [])

  // Wheel zoom about the cursor (non-passive so the page doesn't scroll), at most one 12% step
  // an event however far the wheel says it turned; remembered once the wheel stops.
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let pannedAt = -Infinity
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // Two fingers on a trackpad move the plan; a wheel, or a pinch, zooms (src/pointer/wheel.ts).
      const by = wheelPan(e, e.timeStamp - pannedAt)
      if (by) {
        pannedAt = e.timeStamp
        glideToRef.current(panBy(glide.current ?? vRef.current, rhoRef.current, by), GLIDE_REST_MS)
        clearTimeout(timer)
        timer = setTimeout(settle, WHEEL_SETTLE_MS)
        return
      }
      const factor = wheelZoom(e.deltaY, e.deltaMode, el.parentElement!.clientHeight)
      if (factor === 1) return
      const rect = canvasRect()
      // The point under the cursor stays still.
      glideToRef.current(zoomAbout(glide.current ?? vRef.current, rhoRef.current, { w: rect.width, h: rect.height }, [e.clientX - rect.left, e.clientY - rect.top], factor), GLIDE_REST_MS)
      clearTimeout(timer)
      timer = setTimeout(settle, WHEEL_SETTLE_MS)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      clearTimeout(timer)
    }
    // Once, for the life of the plan: what it reads is kept in refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { glide, viewNow, landGlide, glideTo }
}
