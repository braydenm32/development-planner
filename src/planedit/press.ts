// The pointer going down on the plan: a finger, a second one (a pinch), or a mouse, and what it starts.

import type { PointerEvent as ReactPointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { houseOutline } from '../components/planNumbers'
import { endTyping } from '../nav/keys'
import { isDoubleTap, TAP_SLOP, type Pt } from '../phone/gestures'
import { HOLD_MS } from '../phone/holdDrag'
import { usePlan } from '../plan/store'
import type { Drags } from './drags'
import type { PlanEnv } from './env'
import type { Grabbing } from './grabbing'
import type { Placing } from './placing'
import type { Drag } from './types'
import { dragDraws, DRAW_SLOP } from '../pointer/dragDraw'
import { fingerPress, type SelectPress } from '../pointer/fingerPress'

export type Press = ReturnType<typeof planPress>

export function planPress(env: PlanEnv, { clickAt }: Placing, { cancelDrag }: Drags, { selectPress, grabHouseTurn, grabTurnHandle, grabFurniture }: Grabbing) {
  const { askingStreet, fitToken, frame, plan, sketchMode, tool, touch, viewOnly, wallMode } = env.now
  const {
    afterPinch, downAt, drag, escaped, fingerHold, fingers, floorNext, lastDown, lastTap, pinch, pressNow, pressedAt, selectPressNow, setCursor, setDragKind, shift,
    streetPress,
  } = env.hand
  const { W, canvasRect, glide, landGlide, local, setView, stopZoom, svgRef, v, view, viewNow, zoomInAt } = env.screen
  const { brush, flow, habits, ld, rectRoom, sections, site, sk } = env.tools
  const { grabsSelection, streetEdgeAt } = env.tools.picking
  const { beginGesture, endGesture } = usePlan.getState()

  /** A tap that didn't move: true when it was the second of a double tap, and zoomed. */
  const doubleTapped = (e: ReactPointerEvent<SVGSVGElement>, s: Pt): boolean => {
    const tap = { t: e.timeStamp, x: s[0], y: s[1] }
    if (isDoubleTap(lastTap.current, tap)) {
      lastTap.current = null
      zoomInAt(s)
      return true
    }
    lastTap.current = tap
    return false
  }

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    // A wheel pan or zoom not yet drawn is drawn now, and the press is read from that drawing
    // (editor-02): where it lands, what is under it and how near counts all go by the plan as it
    // is seen. Only the drawing that would follow the press anyway, brought forward.
    if (glide.current && !fingers.current.size) {
      flushSync(landGlide)
      pressNow.current(e)
    } else press(e)
  }
  /** A press on the plan, read with this drawing's view. */
  const press = (e: ReactPointerEvent<SVGSVGElement>) => {
    const [downX, downY] = local(e)
    lastDown.current = { x: downX, y: downY, t: performance.now() }
    pressedAt.current = performance.now()
    flow.leave()
    if (touch && e.pointerType === 'touch') {
      fingers.current.set(e.pointerId, local(e))
      if (fingers.current.size >= 2) {
        // A second finger: whatever the first one started becomes a pinch.
        svgRef.current!.setPointerCapture(e.pointerId)
        cancelDrag()
        stopZoom()
        const [a, b] = [...fingers.current.values()]
        pinch.current = { start: viewNow(), from: [a, b] }
        afterPinch.current = true
        if (!view || view.token !== fitToken) setView(v)
        return
      }
    }
    if (viewOnly) {
      // View: a finger only pans, and a tap reads (on the way up).
      const [sx, sy] = local(e)
      downAt.current = { x: sx, y: sy }
      svgRef.current!.setPointerCapture(e.pointerId)
      stopZoom()
      if (!view || view.token !== fitToken) setView(v)
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }
    stopZoom()
    startPointer(e)
    setDragKind(drag.current?.type ?? null)
  }
  pressNow.current = press

  const startPointer = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = canvasRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const world = W(sx, sy)
    downAt.current = { x: sx, y: sy }
    shift.current = e.shiftKey
    escaped.current = false
    floorNext.current = null
    svgRef.current!.setPointerCapture(e.pointerId)
    if (!view || view.token !== fitToken) setView(v) // freeze the fitted view once the user interacts

    // The street question: a side of the block clicked is its answer (on pointer-up); a drag still pans.
    streetPress.current = askingStreet && frame && !viewOnly ? streetEdgeAt(sx, sy) : null
    if (streetPress.current !== null) {
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }
    const spaceHeld = e.button !== 1 && e.button !== 2 && habits.space.grab()
    // A press and drag with a tool that draws point to point draws, from here to the release (src/pointer/dragDraw.ts).
    const drawDrag =
      e.button === 0 && !spaceHeld && !site.active && !flow.active && !brush.active && dragDraws({ tool, wallMode, sketchMode, sectionLine: sections.active })
    if (drawDrag) {
      const slop = touch && e.pointerType === 'touch' ? TAP_SLOP : DRAW_SLOP
      drag.current = { type: 'draw', sx, sy, world, slop, started: false, pending: false, placedFirst: false }
      return
    }
    if (e.button === 1 || e.button === 2 || spaceHeld || site.active || flow.active || sections.active || (brush.active && !brush.painting)) {
      // With a site tool (or picking a contour or an earth side), a click acts on pointer-up and a drag pans.
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }

    if (brush.down(world)) {
      drag.current = { type: 'brush' }
      return
    }

    if (tool === 'move' && grabHouseTurn(sx, sy)) return
    if (tool === 'move') {
      beginGesture()
      drag.current = { type: 'move', startWorld: world, startPlacement: plan.placement, start: v, rings: houseOutline(plan).rings, plan }
      return
    }

    if (tool === 'furniture' && (grabTurnHandle(sx, sy) || grabFurniture(world, true))) return

    // The Rectangle room: a press and drag goes from one corner to the opposite one.
    if (rectRoom.down(world, e)) {
      drag.current = { type: 'rect' }
      return
    }

    if (tool !== 'select') {
      // Drawing tools act on click (pointer up); dragging pans.
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }

    // A finger (AP-01): only what is already selected moves at once. Anywhere else a drag pans, a tap
    // picks what is there (on the way up), and a press held still picks it up to drag (src/pointer/fingerPress.ts).
    if (touch && e.pointerType === 'touch' && fingerPress({ onSelection: grabsSelection(world, sx, sy), dist: 0, ms: 0, lifted: false }) === 'waiting') {
      const press: SelectPress = { button: 0, clientX: e.clientX, clientY: e.clientY, shiftKey: false, ctrlKey: false, metaKey: false, timeStamp: e.timeStamp }
      const pan: Drag = { type: 'pan', sx, sy, start: viewNow() }
      drag.current = pan
      clearTimeout(fingerHold.current?.timer)
      fingerHold.current = {
        world,
        sx,
        sy,
        press,
        timer: setTimeout(() => {
          const f = fingerHold.current
          if (!f || drag.current !== pan) return
          fingerHold.current = null
          selectPressNow.current(f.world, f.sx, f.sy, f.press)
          // Picked up: a little buzz says the finger now carries it.
          const now = drag.current as Drag | null
          if (now && now.type !== 'pan') {
            navigator.vibrate?.(10)
            setDragKind(now.type)
          }
        }, HOLD_MS),
      }
      return
    }
    selectPress(world, sx, sy, e)
  }

  /** A finger's tap that was waiting (see startPointer): pick there now, as a mouse's press and release would. */
  const fingerTap = (f: NonNullable<typeof fingerHold.current>, free: boolean) => {
    // A box in the card being typed in keeps its value first, for the thing it was typed for (panels-01).
    // Not as the finger lands: that would close the phone's keyboard on every pan or pinch.
    endTyping()
    selectPress(f.world, f.sx, f.sy, f.press)
    const d = drag.current
    drag.current = null
    setDragKind(null)
    if (d?.type === 'sketch') sk.release()
    if (d?.type === 'land') ld.release()
    if (d && d.type !== 'pan') {
      endGesture()
      setCursor(null)
      return
    }
    clickAt(f.world, free, false)
  }

  return { doubleTapped, onPointerDown, fingerTap }
}
