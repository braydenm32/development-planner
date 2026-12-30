// The plan on the screen: how big the canvas is, where it is looked at from and how it is fitted, and
// how a point of the plan becomes a point of the page and back.

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Vec2 } from '../lib/geom'
import { planTurn } from '../lib/orientation'
import { clampToBounds, DOUBLE_TAP_ZOOM, PHONE_FIT, zoomAbout, zoomStep, type Pt } from '../phone/gestures'
import { keepOnPage, type CanvasBox } from '../plan/holdStill'
import type { Plan } from '../plan/model'
import { houseBounds } from '../plan/ops'
import { FOCUS_WAIT_MS, usePlanFocus } from '../plan/planFocus'
import { isPlace, loadPlanView, usePlanZoom } from '../plan/viewMemory'
import { useOnCanvas } from '../plancanvas/switch'
import { onScreen } from './onScreen'
import { paperFor, type Paper } from './paper'
import type { View } from './types'
import { useGlide } from './useGlide'
import type { Hand } from './useHand'
import { useKeptView } from './useKeptView'
import type { PlanScene } from './usePlanScene'
import type { PlanState } from './usePlanState'
import { useRevealing } from './useRevealing'

export type PlanScreen = ReturnType<typeof useViewport>

const STILL: readonly [number, number] = [0, 0]

/** The screen for what is drawn on the ground, under the plan: its paper (paper.ts). */
export const groundScreen = (screen: PlanScreen): PlanScreen => (!screen.paper.along[0] && !screen.paper.along[1] ? screen : { ...screen, ...screen.paper, v: screen.v })

export function useViewport(now: PlanState, hand: Hand, scene: PlanScene) {
  const { fitTarget, fitToken, frame, insets, plan, touch, up, viewKey } = now
  const { drag, pinch } = hand
  const { panBounds, underlay } = scene
  const svgRef = useRef<SVGSVGElement>(null)
  /** The canvas's box on the page. Not the drawing's own: a pan or zoom in flight moves that (src/plan/glide.ts). */
  const canvasRect = () => svgRef.current!.parentElement!.getBoundingClientRect()
  const [size, setSize] = useState({ w: 800, h: 600 })
  // Where the plan was left on this floor of this project, or a fit asked for there; nothing, and it fits as before.
  // Something a list asked to see, just before the plan opened (src/plan/planFocus.ts), wins over where it was left.
  const [focusOnOpen] = useState(() => {
    const f = usePlanFocus.getState()
    return f.n && Date.now() - f.at <= FOCUS_WAIT_MS ? f.pts : null
  })
  const [view, setView] = useState<View | null>(() => {
    const r = viewKey && !focusOnOpen ? loadPlanView(viewKey) : null
    return isPlace(r) ? { ...r, token: fitToken } : null
  })
  const [fitAs, setFitAs] = useState<{ target: 'house' | 'block'; token: number } | null>(() => {
    const r = viewKey && !focusOnOpen ? loadPlanView(viewKey) : null
    return r && !isPlace(r) ? { target: r.fit, token: fitToken } : null
  })
  /** The view a fit came to, held as it was drawn: it isn't one the person moved to, so it isn't remembered as a place. */
  const heldFit = useRef<View | null>(null)
  /** Points to keep fitted (a drawing being lined up) in place of the plan, until the user moves the view. */
  const [around, setAround] = useState<{ pts: Vec2[]; token: number } | null>(() => (focusOnOpen ? { pts: focusOnOpen, token: fitToken } : null))
  /** When a list last asked for something to be framed. */
  const focusedAt = useRef(0)
  // What the handlers outside React need: where to remember, and the view and screen now.
  const live = useRef({ key: viewKey, view, fitToken, size, insets })
  // A gesture or the wheel has ended: remember the view once it has drawn, so it's the latest.
  const [settled, setSettled] = useState(0)
  const settle = () => setSettled(n => n + 1)

  // The page is turned by `rho` (anticlockwise) from the house's own frame.
  const rho = planTurn(up, plan.placement.rotation)
  const rc = Math.cos(rho)
  const rs = Math.sin(rho)
  const rhoRef = useRef(rho)
  useEffect(() => {
    rhoRef.current = rho
  })

  // The canvas changing size or place (a panel beside it opening or closing, the window resized)
  // leaves every point of the plan under the same pixel of the page (src/plan/holdStill.ts).
  // Until it has been measured once, the plan fits; from then on a fit is held as it was drawn.
  const [sized, setSized] = useState(false)
  const canvasBox = useRef<CanvasBox | null>(null)
  useLayoutEffect(() => {
    const stage = svgRef.current?.parentElement
    if (!stage) return
    const ro = new ResizeObserver(() => {
      const r = canvasRect()
      // The canvas, not the drawing: a pan or zoom in flight makes the drawing bigger than it.
      const to: CanvasBox = { l: r.left, t: r.top, w: stage.clientWidth, h: stage.clientHeight }
      const from = canvasBox.current
      canvasBox.current = to
      setSize({ w: to.w, h: to.h })
      setSized(true)
      if (!from || !to.w || !to.h || !from.w || !from.h) return
      setView(prev => {
        if (!prev || prev.token !== live.current.fitToken) return prev
        const next = keepOnPage(prev, rhoRef.current, from, to)
        if (prev === heldFit.current) heldFit.current = next
        return next
      })
    })
    ro.observe(stage)
    return () => ro.disconnect()
  }, [])

  /** Frame the house (or the block, when there is no house yet), the whole block, or some points (a drawing being lined up). */
  const fitView = (target: 'house' | 'block' | Vec2[] = 'house', of: Plan = plan, under = 0): View => {
    const b = target === 'house' ? houseBounds(of) : null
    const pts: Vec2[] = Array.isArray(target) && target.length
      ? target
      : b
      ? [
          [b.minX, b.minY],
          [b.maxX, b.minY],
          [b.maxX, b.maxY],
          [b.minX, b.maxY],
        ]
      : underlay.boundary
    // Fit in the turned frame, then bring the centre back to the house frame.
    const xs = pts.map(p => p[0] * rc - p[1] * rs)
    const ys = pts.map(p => p[0] * rs + p[1] * rc)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    // Keep clear of anything floating over the canvas's edges.
    // (`under`: more room to leave at the foot, for the section strip about to open.)
    const edge = insets ?? { l: 0, r: 0, t: 0, b: 0 }
    const ins = { ...edge, b: edge.b + under }
    const w = frame ? Math.max(size.w - ins.l - ins.r, 100) : size.w
    const h = frame ? Math.max(size.h - ins.t - ins.b, 100) : size.h
    // A phone's insets already keep the house clear of its buttons, so it takes more of what's left (PH-16).
    const k = Math.min(Math.max(Math.min(w / Math.max(maxX - minX, 1), h / Math.max(maxY - minY, 1)) * (touch?.phone ? PHONE_FIT : 0.75), 5), 400)
    const mx = (minX + maxX) / 2 - (ins.l - ins.r) / 2 / k
    const my = (minY + maxY) / 2 + (ins.t - ins.b) / 2 / k
    return { cx: mx * rc + my * rs, cy: -mx * rs + my * rc, k, token: fitToken }
  }

  // A fit asked for (or the plan opening) frames the drawing; once drawn at the canvas's measured
  // size it is held, so nothing the person didn't ask for moves the plan: a card, panel or toast
  // opening, the live section, the first walls closing, a delete, undo or redo.
  const fitting = !view || view.token !== fitToken
  const v: View = fitting ? fitView(around?.token === fitToken ? around.pts : fitAs?.token === fitToken ? fitAs.target : fitTarget) : view
  const vRef = useRef(v)
  // Kept as the plan is drawn, as the glide's refs are (below): a wheel step taken before the
  // passive effects run must start from the view just drawn, not the one before it.
  useLayoutEffect(() => {
    vRef.current = v
  })
  const { glide, viewNow, landGlide, glideTo, awayFromWheel } = useGlide({ svgRef, canvasRect, v, vRef, rho, rhoRef, size, setView, settle, busy: () => !!(drag.current || pinch.current) })
  useLayoutEffect(() => {
    if (!fitting || !sized) return
    heldFit.current = v
    // eslint-disable-next-line react/set-state-in-effect -- the fit is held as it was drawn: one more drawing, the same to the pixel
    setView(v)
  }, [fitting, sized, v])

  useLayoutEffect(() => {
    live.current = { key: viewKey, view, fitToken, size, insets }
  })
  const showing = useKeptView(now, { view, setView, setFitAs, heldFit, focusedAt, size, vRef, rhoRef, live }, settled, settle)
  useRevealing(now, hand, { setView, setFitAs, setAround, focusedAt, size, vRef, rho, rhoRef, live, showing })

  const zoomFrame = useRef(0)
  // The + and − buttons, their keys and ⌘K: zoom about the middle of the part of the plan nothing covers.
  useEffect(() => {
    let seen = usePlanZoom.getState().n
    return usePlanZoom.subscribe(z => {
      if (z.n === seen) return
      seen = z.n
      const { size: sz, insets } = live.current
      const ins = insets ?? { l: 0, r: 0, t: 0, b: 0 }
      const mid: Pt = [(ins.l + sz.w - ins.r) / 2, (ins.t + sz.h - ins.b) / 2]
      cancelAnimationFrame(zoomFrame.current)
      setView(zoomAbout(vRef.current, rhoRef.current, sz, mid, z.factor))
      settle()
    })
    // Once, for the life of the plan: what it reads is kept in refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stopZoom = () => cancelAnimationFrame(zoomFrame.current)

  /** A double tap: zoom in about the finger, quickly and smoothly. */
  const zoomInAt = (s: Pt) => {
    stopZoom()
    const start = v
    let t0 = -1
    const step = (now: number) => {
      if (t0 < 0) t0 = now
      const t = Math.min((now - t0) / 220, 1)
      setView(clampToBounds(zoomStep(start, rho, size, s, DOUBLE_TAP_ZOOM, t), panBounds))
      if (t < 1) zoomFrame.current = requestAnimationFrame(step)
      else settle()
    }
    zoomFrame.current = requestAnimationFrame(step)
  }
  useEffect(() => () => cancelAnimationFrame(zoomFrame.current), [])

  const { S, W, path, k, viewSig } = onScreen(v, rho, size)
  // What the ground under the plan is written on (paper.ts): as the plan is, unless it is on canvases and was panned.
  const onCanvas = useOnCanvas()
  const lastPaper = useRef<Paper | null>(null)
  // eslint-disable-next-line react-hooks/refs -- where the paper is only ever stands for the view being drawn now
  const paper = (lastPaper.current = paperFor(onCanvas ? lastPaper.current : null, v, rho, size, plan.placement))
  /** Where a pointer is on the plan, in pixels from its top left. */
  const local = (e: ReactPointerEvent<SVGSVGElement>): Pt => {
    const rect = canvasRect()
    return [e.clientX - rect.left, e.clientY - rect.top]
  }
  return {
    svgRef,
    canvasRect,
    size,
    view,
    setView,
    setAround,
    fitView,
    v,
    rho,
    rc,
    rs,
    glide,
    viewNow,
    landGlide,
    glideTo,
    awayFromWheel,
    showing,
    settle,
    stopZoom,
    zoomInAt,
    S,
    W,
    path,
    local,
    k,
    viewSig,
    paper,
    /** How far from where they are written things on this screen are seen: nowhere, but for the ground's (groundScreen). */
    along: STILL,
  }
}
