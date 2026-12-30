// Panning and zooming without drawing the plan again on every step (src/plan/glide.ts): the picture of
// it moves at once, and the plan is drawn at the new view when the move rests. The wheel is here too.

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { panBy, zoomAbout } from '../phone/gestures'
import { coolGlide, GLIDE_APART_MS, GLIDE_WARM_MS, glideRest, glideSpent, glideTransform, glideWait, placeGlide, warmGlide } from '../plan/glide'
import { wheelZoom } from '../plan/viewMemory'
import { isOnCanvas } from '../plancanvas/switch'
import { holdSheets } from '../plancanvas/sheet'
import { trace } from '../plan/tryout'
import { restOn } from './paper'
import type { View } from './types'
import { wheelPan } from '../pointer/wheel'

/** A trackpad's pinch, as WebKit tells of it (Safari, the Mac app): `scale` is how far the fingers have spread since it began. */
interface GestureLike extends Event {
  scale: number
  clientX: number
  clientY: number
}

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
  const glideFrame = useRef(0)
  const warmTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The view a pan or zoom last asked to be drawn at. */
  const landing = useRef<View | null>(null)
  /** A wheel or trackpad is moving the plan: where the pointer is meanwhile (page px). The view is remembered once it stops. */
  const wheel = useRef<{ x: number; y: number } | null>(null)
  /** When it last moved, and how far apart its moves come (ms): kept past a landing, which may only have come too soon. */
  const pace = useRef({ at: -Infinity, gap: 0 })
  /** The plan drawn afresh for a pan or zoom: since when it is being drawn (0: it isn't), what the last time took and when it showed. */
  const redraw = useRef({ from: 0, cost: 0, shown: -Infinity })

  /** When the view last changed without a picture. */
  const jumped = useRef(-Infinity)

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
  /** The view a pan or zoom has reached, to draw the plan at: with the ground on canvases, a whole number of the screen's pixels from the last. */
  const landingOn = (to: View): View => {
    const d = drawnAt.current
    return (glide.current = isOnCanvas() && to.token === d.v.token ? restOn(d.v, to, d.rho, d.size, window.devicePixelRatio || 1) : to)
  }
  /** Draw the plan at the view a pan or zoom has reached. */
  const landGlide = () => {
    clearTimeout(glideTimer.current)
    cancelAnimationFrame(glideFrame.current)
    if (glide.current) {
      const to = landingOn(glide.current)
      redraw.current.from = performance.now()
      trace('land')
      landing.current = to
      setView(to)
    } else showGlide()
    // A wheel's move is over with it, and its view remembered, in the same drawing.
    if (wheel.current) settle()
    wheel.current = null
  }
  /** Land once the wheel has been still a while: counted from the frame that shows its last move, and only when no more of it is waiting to be heard. */
  const landAtRest = () => {
    glideFrame.current = requestAnimationFrame(() => {
      glideTimer.current = setTimeout(() => (glideFrame.current = requestAnimationFrame(() => landRef.current())), glideRest(pace.current.gap, redraw.current.cost))
    })
  }
  /** The picture has run out part way: draw the plan where it is now, unless that has just been done, and carry on from there. */
  const drawOnTheWay = (to: View) => {
    const r = redraw.current
    const now = performance.now()
    // (One asked for that never came, some other view having been drawn instead, is forgotten.)
    const wait = r.from && now - r.from < 1000 ? 100 : glideWait(r.cost, now - r.shown)
    if (!wait) {
      r.from = now
      trace('onway')
      landing.current = landingOn(to)
      setView(landing.current)
    } else {
      showGlide()
      // (A wheel's own rest draws it.) A finger or mouse that stops here with a bare edge gets its drawing too.
      if (!wheel.current) glideTimer.current = setTimeout(() => glide.current && glideToRef.current(glide.current), wait)
    }
  }
  /** Pan or zoom to a view: the drawn plan moves there at once, and is drawn afresh when the move ends (landGlide). */
  const glideTo = (to: View) => {
    const d = drawnAt.current
    clearTimeout(glideTimer.current)
    cancelAnimationFrame(glideFrame.current)
    if (to.token !== d.v.token) {
      glide.current = null
      setView(to)
    } else {
      glide.current = to
      if (glideSpent(glideTransform(d.v, to, d.rho, d.size), d.size)) drawOnTheWay(to)
      else showGlide()
    }
    if (wheel.current) landAtRest()
  }
  /** For the handlers set up once (the wheel). */
  const glideToRef = useRef(glideTo)
  const landRef = useRef(landGlide)
  useLayoutEffect(() => {
    const same = (a: View | null, b: View) => !!a && a.cx === b.cx && a.cy === b.cy && a.k === b.k && a.token === b.token
    const was = drawnAt.current
    drawnAt.current = { v, rho, size }
    glideToRef.current = glideTo
    landRef.current = landGlide
    const r = redraw.current
    if (r.from && !same(was.v, v)) {
      const from = r.from
      // Shown once the browser is ready for the frame after its own. (WebKit paints in another process: the
      // page is free again long before the drawing is there, but gets no next frame until it is.)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          r.shown = performance.now()
          r.cost = r.shown - from
          r.from = 0
        }),
      )
    }
    const stage = svgRef.current?.parentElement
    const g = glide.current
    const ours = same(g, v) || same(landing.current, v)
    if (!same(was.v, v)) trace(ours ? 'commit' : 'jump')
    if (stage && ours && !same(was.v, v) && was.rho === rho && was.size === size) holdSheets(glideTransform(was.v, v, rho, size), size)
    if (g && same(g, v)) glide.current = null
    else if (g && !same(was.v, v) && !ours) {
      // The view was set some other way (a fit, a key, a button) part way through: that stands.
      glide.current = null
      wheel.current = null
      clearTimeout(glideTimer.current)
      cancelAnimationFrame(glideFrame.current)
    }
    const resized = was.size.w !== size.w || was.size.h !== size.h
    if (stage && (resized || was.rho !== rho || (!same(was.v, v) && !ours))) {
      // A view that changed without a picture (the house moved, a zoom button, a fit) may change again
      // next frame, and then again: from its second change without its margin, so the drawing paints
      // faster. It gets it back once the view has stayed put. One that changes once keeps it, as putting
      // it off and on again would paint everything twice more. (A canvas resized needs a new one.)
      const now = performance.now()
      const again = now - jumped.current < GLIDE_WARM_MS
      jumped.current = now
      if (resized || again) {
        coolGlide(stage)
        clearTimeout(warmTimer.current)
        warmTimer.current = setTimeout(warmSoon, GLIDE_WARM_MS)
      }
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
  useEffect(
    () => () => {
      clearTimeout(glideTimer.current)
      cancelAnimationFrame(glideFrame.current)
    },
    [],
  )

  // Wheel zoom about the cursor (non-passive so the page doesn't scroll), at most one 12% step
  // an event however far the wheel says it turned; remembered once the wheel stops.
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    let pannedAt = -Infinity
    /** A move of the wheel or trackpad: the view it goes to, from the one now. */
    const turn = (e: { clientX: number; clientY: number }, to: (now: View) => View) => {
      const at = performance.now()
      const was = pace.current.at
      // Moves that waited for the plan to be drawn came no further apart than the hand made them.
      const r = redraw.current
      const [from, shown] = r.from ? [r.from, at] : [r.shown - r.cost, r.shown]
      const apart = at - was - Math.max(0, shown - Math.max(from, was))
      pace.current = { at, gap: apart < GLIDE_APART_MS ? Math.max(apart, pace.current.gap / 2) : 0 }
      wheel.current = { x: e.clientX, y: e.clientY }
      glideToRef.current(to(glide.current ?? vRef.current))
    }
    /** Zoom about the pointer: the point under it stays still. */
    const zoomAt = (e: { clientX: number; clientY: number }, factor: number) => {
      const rect = canvasRect()
      turn(e, now => zoomAbout(now, rhoRef.current, { w: rect.width, h: rect.height }, [e.clientX - rect.left, e.clientY - rect.top], factor))
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // Two fingers on a trackpad move the plan; a wheel, or a pinch, zooms (src/pointer/wheel.ts).
      const by = wheelPan(e, e.timeStamp - pannedAt)
      if (by) {
        pannedAt = e.timeStamp
        turn(e, now => panBy(now, rhoRef.current, by))
        return
      }
      const factor = wheelZoom(e.deltaY, e.deltaMode, el.parentElement!.clientHeight)
      if (factor !== 1) zoomAt(e, factor)
    }
    // WebKit tells of a trackpad's pinch this way and not as a wheel. (On a touch screen too, where
    // two fingers on the plan are followed one by one: src/planedit/moving.ts.)
    let spread = 1
    const onGesture = (ev: Event) => {
      if (navigator.maxTouchPoints > 1) return
      const e = ev as GestureLike
      e.preventDefault()
      if (e.type === 'gesturestart') spread = 1
      if (e.scale > 0 && e.scale !== spread) {
        zoomAt(e, e.scale / spread)
        spread = e.scale
      }
      if (e.type === 'gestureend' && wheel.current) landRef.current()
    }
    const gestures = ['gesturestart', 'gesturechange', 'gestureend']
    el.addEventListener('wheel', onWheel, { passive: false })
    for (const g of gestures) el.addEventListener(g, onGesture, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      for (const g of gestures) el.removeEventListener(g, onGesture)
    }
    // Once, for the life of the plan: what it reads is kept in refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** The pointer has moved off where the wheel is moving the plan from. (Browsers tell of a pointer that hasn't, when what is under it has.) */
  const awayFromWheel = (e: { clientX: number; clientY: number }) => !wheel.current || Math.hypot(e.clientX - wheel.current.x, e.clientY - wheel.current.y) >= 1

  return { glide, viewNow, landGlide, glideTo, awayFromWheel }
}
