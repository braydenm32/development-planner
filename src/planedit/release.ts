// The pointer let go: the end of a pan, a pinch, a box or a drag, or a click, and what each comes to.

import type { PointerEvent as ReactPointerEvent } from 'react'
import { sayKept } from '../components/houseMove'
import { TAP_SLOP } from '../phone/gestures'
import { itemsWhere, selectedList } from '../plan/editing'
import { floorStack, menuPick } from '../plan/floorPick'
import type { Wall } from '../plan/model'
import { usePlan } from '../plan/store'
import { nextInStack } from '../plan/wallStack'
import type { Drags } from './drags'
import type { PlanEnv } from './env'
import type { Placing } from './placing'
import type { Press } from './press'
import type { Drag } from './types'
import { dragHint } from '../pointer/dragHint'
import { fingerPress } from '../pointer/fingerPress'
import { openPlanMenu } from '../pointer/planMenuStore'
import { snapFree } from '../pointer/snapping'
import { chooseStreetEdge } from '../start/streetQuestion'

export function planRelease(
  env: PlanEnv,
  { clickAt }: Placing,
  { cancelDrag, endDrawDrag }: Drags,
  { doubleTapped, fingerTap }: Press,
  noteStack: (stack: Wall[], id: string) => void,
) {
  const { askingStreet, frame, isSel, level, plan, roofMode, selection, tool, touch, viewOnly } = env.now
  const { afterPinch, downAt, drag, escaped, fingerHold, fingers, houseKept, pinch, setBox, setCursor, setDragKind, setGroundPin, streetPress } = env.hand
  const { areaPts, chain, stairStart } = env.draft
  const { faces, roofs, sketchShown } = env.scene
  const { S, W, canvasRect, landGlide, local, settle, v } = env.screen
  const { brush, comments, flow, habits, ld, mn, rectRoom, sections, site, sk, tm } = env.tools
  const { pickAt, pickOtherLevelSite, streetEdgeAt } = env.tools.picking
  const { endGesture, select, notify } = usePlan.getState()

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    // The pan or pinch has ended (for a pinch, with its last finger): draw the plan where it got to.
    if (!(touch && e.pointerType === 'touch' && fingers.current.size > 1)) landGlide()
    // Esc already put the drag back: letting go does nothing more.
    if (escaped.current) {
      escaped.current = false
      drag.current = null
      downAt.current = null
      setCursor(null)
      habits.space.release()
      return
    }
    if (touch && e.pointerType === 'touch') {
      fingers.current.delete(e.pointerId)
      if (pinch.current || afterPinch.current) {
        // The end of a pinch is never a tap; wait for the last finger to lift.
        if (fingers.current.size < 2) pinch.current = null
        if (fingers.current.size === 0) {
          afterPinch.current = false
          settle()
        }
        drag.current = null
        downAt.current = null
        return
      }
    }
    if (viewOnly) {
      // View: a tap shows what's there and its numbers; a second tap zooms in.
      drag.current = null
      const s = local(e)
      const moved = downAt.current ? Math.hypot(s[0] - downAt.current.x, s[1] - downAt.current.y) : Infinity
      downAt.current = null
      if (moved > TAP_SLOP) settle()
      if (moved <= TAP_SLOP && tm.tap(W(s[0], s[1]), snapFree(e))) return
      if (moved <= TAP_SLOP && comments.click(W(s[0], s[1]))) return
      if (moved > TAP_SLOP || doubleTapped(e, s)) return
      // While the street question is open, a tap on a side of the block picks it, as a click does in Edit.
      const side = askingStreet && frame ? streetEdgeAt(s[0], s[1]) : null
      if (side !== null) {
        chooseStreetEdge(side)
        return
      }
      const hit = pickAt(W(s[0], s[1]), s[0], s[1], true)
      if (hit?.type === 'wall' && hit.stack.length > 1) {
        // Walls on one another: a tap on the selected one steps to the next.
        const pick = isSel('wall', hit.item.id) ? (nextInStack(hit.stack, hit.item.id) ?? hit.item) : hit.item
        select({ type: 'wall', id: pick.id })
        noteStack(hit.stack, pick.id)
        return
      }
      if (!hit && pickOtherLevelSite(W(s[0], s[1]))) return
      // On empty ground a tap reads its level, as it does in 3D; a tap on the pin's own spot or on anything else takes it away.
      setGroundPin(!hit && touch?.phone && !selection ? W(s[0], s[1]) : null)
      select(hit ? { type: hit.type, id: hit.item.id } : null)
      return
    }
    // Edit, with a finger and Select: a double tap on empty ground zooms in too.
    if (touch && e.pointerType === 'touch' && tool === 'select' && drag.current?.type === 'pan' && downAt.current) {
      const s = local(e)
      if (Math.hypot(s[0] - downAt.current.x, s[1] - downAt.current.y) <= TAP_SLOP && doubleTapped(e, s)) {
        drag.current = null
        downAt.current = null
        return
      }
    }
    const waiting = fingerHold.current
    if (waiting) {
      clearTimeout(waiting.timer)
      fingerHold.current = null
      const s = local(e)
      const tapped = drag.current?.type === 'pan' && fingerPress({ onSelection: false, dist: Math.hypot(s[0] - waiting.sx, s[1] - waiting.sy), ms: 0, lifted: true }) === 'tap'
      if (tapped) {
        downAt.current = null
        fingerTap(waiting, snapFree(e))
        return
      }
    }
    const pressed = drag.current
    // A drawing press that never moved past the draw slop is a click, as any press that doesn't move
    // is: a shaky hand doesn't draw a wall. The click goes where it was pressed.
    const shaky = pressed?.type === 'draw' && !pressed.started ? pressed : null
    const d: Drag | null = shaky ? { type: 'pan', sx: shaky.sx, sy: shaky.sy, start: v } : pressed
    drag.current = null
    setDragKind(null)
    setBox(null)
    const edge = streetPress.current
    streetPress.current = null
    if (edge !== null && d?.type === 'pan') {
      const [sx, sy] = local(e)
      if (Math.hypot(sx - d.sx, sy - d.sy) <= (e.pointerType === 'touch' ? TAP_SLOP : 4)) {
        downAt.current = null
        chooseStreetEdge(edge)
        return
      }
    }
    if (d?.type === 'brush') {
      downAt.current = null
      brush.up()
      return
    }
    if (d?.type === 'rect') {
      const [sx, sy] = local(e)
      const dragged = !!downAt.current && Math.hypot(sx - downAt.current.x, sy - downAt.current.y) > 4
      downAt.current = null
      rectRoom.up(W(sx, sy), dragged, snapFree(e))
      return
    }
    if (d?.type === 'draw' && d.started) {
      const [sx, sy] = local(e)
      downAt.current = null
      habits.space.release()
      endDrawDrag(d, W(sx, sy), snapFree(e), e.shiftKey)
      return
    }
    if (d?.type === 'box') {
      downAt.current = null
      const [sx, sy] = local(e)
      if (Math.hypot(sx - d.fromPx[0], sy - d.fromPx[1]) <= 4) {
        // No box was drawn: it's a click on empty ground.
        if (!d.add) select(null)
        return
      }
      const x0 = Math.min(sx, d.fromPx[0])
      const x1 = Math.max(sx, d.fromPx[0])
      const y0 = Math.min(sy, d.fromPx[1])
      const y1 = Math.max(sy, d.fromPx[1])
      // The box is on the screen, so it stays square to the picture when the plan is turned.
      const found = itemsWhere(
        plan,
        level,
        p => {
          const [px, py] = S(p)
          return px >= x0 && px <= x1 && py >= y0 && py <= y1
        },
        { sketch: sketchShown },
      )
      const st = usePlan.getState()
      const have = d.add ? selectedList(st) : []
      st.selectMany([...have, ...found.filter(f => !have.some(h => h.id === f.id))])
      return
    }
    if (d && d.type !== 'pan') endGesture()
    // A driveway that couldn't follow the house stayed where it was: say so, with Undo.
    if (d?.type === 'move' || d?.type === 'houseTurn') {
      if (usePlan.getState().plan !== d.plan) sayKept(houseKept.current)
      houseKept.current = []
    }
    if (d?.type === 'group') {
      const [gx, gy] = local(e)
      if (downAt.current && Math.hypot(gx - downAt.current.x, gy - downAt.current.y) <= 4) select(d.solo)
    }
    if (d?.type === 'sketch') sk.release()
    if (d?.type === 'land') ld.release()
    if (d?.type === 'joint' || d?.type === 'areaVertex' || d?.type === 'roofVertex' || d?.type === 'furniture' || d?.type === 'furnitureTurn' || d?.type === 'sketch' || d?.type === 'land') setCursor(null)
    const rect = canvasRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const moved = shaky ? 0 : downAt.current ? Math.hypot(sx - downAt.current.x, sy - downAt.current.y) : 0
    downAt.current = null
    if ((d?.type === 'pan' || d?.type === 'move' || d?.type === 'houseTurn') && moved > 4) settle()
    // Space and drag only ever pans: nothing is clicked, even if Space lifted first.
    if (habits.space.release()) return
    if (d?.type === 'wall' && d.cycle && e.button === 0) {
      // A click on a selected wall with others under it: the next one in the stack.
      const next = nextInStack(d.cycle, d.id)
      if (next) {
        select({ type: 'wall', id: next.id })
        noteStack(d.cycle, next.id)
      }
      return
    }
    // A right-click that didn't move: the menu for what's under it (a right-drag pans).
    if (e.button === 2 && moved <= 4 && d?.type === 'pan' && !site.active && !flow.active && !sections.active && !brush.active) {
      const at = W(sx, sy)
      const hit = tool === 'select' ? pickAt(at, sx, sy) : null
      // On a floor, the room a left click would pick (src/plan/floorPick.ts).
      const pick = tool === 'select' ? menuPick(hit && { type: hit.type, id: hit.item.id }, floorStack(plan, level, faces, roofs, at, 6 / v.k), u => isSel(u.type, u.id)) : null
      openPlanMenu(pick, [sx, sy], at)
      return
    }
    // A press and drag with a tool that draws click by click moved the plan: say how the tool draws.
    if (e.button === 0 && moved > 4 && d?.type === 'pan' && !site.active && !flow.active && !sections.active && !brush.active) {
      const say = dragHint(tool, { started: chain.length > 0 || areaPts.length > 0 || !!stairStart || sk.drawing || mn.drawing || ld.drawing, roofOutline: roofMode === 'outline' })
      if (say) notify(say)
    }
    if (e.button !== 0 || moved > 4 || (d && d.type !== 'pan')) return
    clickAt(shaky ? shaky.world : W(sx, sy), snapFree(e), e.shiftKey)
  }

  /** The system took the touch (a call, a swipe home): drop it without acting on it. */
  const onPointerCancel = (e: ReactPointerEvent<SVGSVGElement>) => {
    fingers.current.delete(e.pointerId)
    if (fingers.current.size < 2) pinch.current = null
    if (fingers.current.size === 0) afterPinch.current = false
    cancelDrag()
    settle()
  }

  return { onPointerUp, onPointerCancel }
}
