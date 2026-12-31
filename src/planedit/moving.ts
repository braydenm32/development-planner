// The pointer moving over the plan: a pan or a pinch, a drag that changes the plan, or only the tool's
// own preview following it.

import type { PointerEvent as ReactPointerEvent } from 'react'
import { clockwiseOf } from '../components/placeActions'
import { rotateHouse } from '../components/planNumbers'
import type { Vec2 } from '../lib/geom'
import { clampToBounds, pinchView, TAP_SLOP } from '../phone/gestures'
import { translateSelection } from '../plan/editing'
import { fitFurniture, snapRotation } from '../plan/furniture'
import { closestOnSegment } from '../plan/geometry'
import { wallLength } from '../plan/model'
import { moveHouse } from '../plan/moveHouse'
import { moveJoint, moveWall, updateFurniture, updateOpening, updateStair } from '../plan/ops'
import { draggedPlacement, snapToBoundary, snapTurn } from '../plan/placement'
import { keepAskedHeights } from '../plan/retainingSession'
import { reshapedByHand } from '../plan/roofHouse'
import { snap } from '../plan/snap'
import { isOpeningTool, livePlanNow, usePlan } from '../plan/store'
import type { Drags } from './drags'
import type { PlanEnv } from './env'
import { fingerPress } from '../pointer/fingerPress'
import { FREE_KEY, snapFree } from '../pointer/snapping'
import { hoverStreetEdge } from '../start/streetQuestion'

/** How near a side of the boundary the moved house snaps onto it (px). */
const MOVE_SNAP_PX = 8

export function planMoving(env: PlanEnv, { moveDrawDrag }: Drags) {
  const { askingStreet, draftKey, earth, frame, level, survey, terrain, tool, touch, viewOnly } = env.now
  const { afterPinch, box, cursor, downAt, drag, dragKind, fingerHold, fingers, houseKept, hoverOpening, pinch, pointer, shift } = env.hand
  const { areaPts, chain, stairStart } = env.draft
  const { guides, panBounds } = env.scene
  const { W, awayFromWheel, canvasRect, glide, glideTo, landGlide, local, rc, rho, rs, size, v } = env.screen
  const { furnTol, nearestWall, snapHere, tol } = env.aim
  const { brush, flow, ld, mn, sections, site, sk } = env.tools
  const { streetEdgeAt } = env.tools.picking
  const { carry, notify } = usePlan.getState()

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (touch && e.pointerType === 'touch' && fingers.current.has(e.pointerId)) {
      fingers.current.set(e.pointerId, local(e))
      const p = pinch.current
      if (p) {
        const [a, b] = [...fingers.current.values()]
        if (b) glideTo(clampToBounds(pinchView(p.start, rho, size, p.from, [a, b]), panBounds))
        return
      }
      // One finger left after a pinch does nothing until it lifts.
      if (afterPinch.current) return
    }
    // The pointer moving over a plan the wheel has just moved: draw it where it is, so what's under the pointer is what's seen.
    if (glide.current && drag.current?.type !== 'pan') {
      if (!drag.current && !awayFromWheel(e)) return
      landGlide()
    }
    const rect = canvasRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const d = drag.current
    // A pan moves the plan as a picture (src/plan/glide.ts), and nothing drawn follows the pointer
    // meanwhile (the point of the plan under it stays the same one): the plan isn't drawn again
    // until the pan ends (lag-05).
    if (d?.type === 'pan') {
      shift.current = e.shiftKey
      const f = fingerHold.current
      if (f && fingerPress({ onSelection: false, dist: Math.hypot(sx - f.sx, sy - f.sy), ms: 0, lifted: false }) === 'pan') {
        // The finger moved off: it's a pan, not a tap or a hold.
        clearTimeout(f.timer)
        fingerHold.current = null
      }
      if (Math.hypot(sx - d.sx, sy - d.sy) < (e.pointerType === 'touch' ? TAP_SLOP : 4)) return
      const dx = sx - d.sx
      const dy = sy - d.sy
      const next = { ...d.start, cx: d.start.cx - (dx * rc - dy * rs) / d.start.k, cy: d.start.cy + (dx * rs + dy * rc) / d.start.k }
      // A finger in the new layout stays over the block; the mouse pans as it always has.
      glideTo(touch && e.pointerType === 'touch' ? clampToBounds(next, panBounds) : next)
      return
    }
    const world = W(sx, sy)
    pointer.set(world)
    // Alt (or the Key's Snapping switch, off) turns snapping off; Shift keeps a line square (src/pointer/snapping.ts).
    const free = snapFree(e)
    shift.current = e.shiftKey
    if (askingStreet && frame && !viewOnly && !d) hoverStreetEdge(streetEdgeAt(sx, sy))
    flow.move(world, sx, sy, { dragging: !!d || dragKind !== null || brush.active, pointerType: e.pointerType, buttons: e.buttons })
    sections.move(world, free, e.shiftKey)
    brush.move(world)
    if (d?.type === 'brush') return
    if (d?.type === 'draw') moveDrawDrag(d, sx, sy, free, e.shiftKey)
    if (viewOnly) return
    if (flow.active || sections.active) return
    if (site.active) {
      site.move(world, free)
      return
    }
    if (mn.active) {
      mn.move(world, free)
      return
    }
    if (d?.type === 'sketch') {
      cursor.set(sk.drag(world, free))
      return
    }
    if (sk.active) {
      cursor.set(sk.move(world, free))
      return
    }
    if (d?.type === 'land') {
      cursor.set(ld.drag(world, free))
      return
    }
    if (ld.active) {
      cursor.set(ld.move(world, free))
      return
    }
    if (d?.type === 'box') {
      if (Math.hypot(sx - d.fromPx[0], sy - d.fromPx[1]) > 4) box.set({ a: d.fromPx, b: [sx, sy] })
      return
    }
    // The plan as the drag has it so far: the plan editor isn't drawn again until it's let go, so what it has is the plan before.
    const plan = livePlanNow() ?? env.now.plan
    const walls = plan.walls.filter(w => w.level === level)
    if (d?.type === 'group') {
      // Snapping off here too: free, or in 10 mm steps.
      const raw: Vec2 = [world[0] - d.startWorld[0], world[1] - d.startWorld[1]]
      const delta: Vec2 = free ? raw : [Math.round(raw[0] * 100) / 100, Math.round(raw[1] * 100) / 100]
      carry(() => keepAskedHeights(d.start, translateSelection(d.start, d.sels, delta), survey.origin, earth?.result.grid ?? terrain.grid))
      return
    }
    if (d?.type === 'joint') {
      const s = snap(world, { walls: walls.filter(w => !d.exclude.has(w.id)), anchor: d.anchor, tol, free, guides, ortho: e.shiftKey })
      cursor.set(s)
      const start = usePlan.getState().gestureStart!
      carry(() => keepAskedHeights(start, moveJoint(start, d.level, d.from, s.p), survey.origin, earth?.result.grid ?? terrain.grid))
      return
    }
    if (d?.type === 'wall') {
      if (d.cycle) {
        // A press on walls that sit on one another: still a click until it moves past the slop.
        if (downAt.current && Math.hypot(sx - downAt.current.x, sy - downAt.current.y) <= (e.pointerType === 'touch' ? TAP_SLOP : 4)) return
        d.cycle = undefined
      }
      let delta: Vec2 = [world[0] - d.startWorld[0], world[1] - d.startWorld[1]]
      if (!free) {
        // Walls move square to themselves, in 10 mm steps.
        const n: Vec2 = [-d.dir[1], d.dir[0]]
        const along = Math.round((delta[0] * n[0] + delta[1] * n[1]) * 100) / 100
        delta = [n[0] * along, n[1] * along]
      }
      // A retaining wall asked a height keeps holding it where it goes (TI-05).
      carry(() => keepAskedHeights(d.start, moveWall(d.start, d.id, delta, d.start), survey.origin, earth?.result.grid ?? terrain.grid))
      return
    }
    if (d?.type === 'opening') {
      const w = d.wall
      const c = closestOnSegment(world, w.a, w.b)
      const offset = Math.round(c.t * wallLength(w) * 100) / 100
      carry(p => updateOpening(p, d.id, { offset }))
      return
    }
    if (d?.type === 'room') {
      carry(p => ({ ...p, rooms: p.rooms.map(r => (r.id === d.id ? { ...r, at: [world[0] + d.offset[0], world[1] + d.offset[1]] } : r)) }))
      return
    }
    if (d?.type === 'areaVertex') {
      const area = plan.areas.find(a => a.id === d.id)
      const others = area ? area.pts.filter((_, i) => i !== d.index) : []
      const s = snap(world, { walls, points: others, tol, free, guides })
      cursor.set(s)
      carry(p => ({
        ...p,
        areas: p.areas.map(a => (a.id === d.id ? { ...a, pts: a.pts.map((q, i) => (i === d.index ? s.p : q)) } : a)),
      }))
      return
    }
    if (d?.type === 'roofVertex') {
      const r = plan.roofs.find(x => x.id === d.id)
      const others = r ? r.pts.filter((_, i) => i !== d.index) : []
      const s = snap(world, { walls, points: others, tol, free, guides })
      cursor.set(s)
      carry(p => ({
        ...p,
        roofs: p.roofs.map(x => (x.id === d.id ? reshapedByHand(x, x.pts.map((q, i) => (i === d.index ? s.p : q))) : x)),
      }))
      return
    }
    if (d?.type === 'stair') {
      const at: Vec2 = [world[0] + d.offset[0], world[1] + d.offset[1]]
      const snapped: Vec2 = free ? at : [Math.round(at[0] * 100) / 100, Math.round(at[1] * 100) / 100]
      carry(p => updateStair(p, d.id, { at: snapped }))
      return
    }
    if (d?.type === 'furniture') {
      const fit = fitFurniture(d.item, [world[0] + d.offset[0], world[1] + d.offset[1]], walls, { tol: furnTol, free })
      cursor.set(fit.touch ? { p: fit.touch, kind: 'wall', guides: [] } : null)
      carry(p => updateFurniture(p, d.item.id, { at: fit.at, rotation: fit.rotation }))
      return
    }
    if (d?.type === 'furnitureTurn') {
      const f = plan.furniture.find(x => x.id === d.id)
      if (!f || Math.hypot(world[0] - f.at[0], world[1] - f.at[1]) * v.k < 8) return
      // The handle sits in front of the piece, so point its front at the pointer.
      const rotation = snapRotation((Math.atan2(world[0] - f.at[0], -(world[1] - f.at[1])) * 180) / Math.PI, free)
      cursor.set({ p: world, kind: 'free', guides: [] })
      carry(p => updateFurniture(p, d.id, { rotation }))
      return
    }
    if (d?.type === 'houseTurn') {
      // Clockwise on the screen is clockwise on the block; the house turns, the block stays (TI-12).
      const turned = ((Math.atan2(sy - d.at[1], sx - d.at[0]) - d.a0) * 180) / Math.PI
      const snapped = snapTurn(d.startPlacement.rotation - turned, d.sides, snapFree(e))
      const to = rotateHouse(d.plan, snapped.rotation)
      // What belongs with the house turns with it; the driveway keeps its street end (src/plan/moveHouse.ts).
      const m = moveHouse(d.plan, to, survey)
      houseKept.current = m.kept
      // Where the pointer is on the block, not the spot of the house it took hold of (PlanStatus.tsx).
      cursor.set(null)
      carry(() => m.plan)
      notify(`Turned ${clockwiseOf(snapped.rotation)}° clockwise${snapped.squared ? ', square to a side of the block' : ''}. ${FREE_KEY} for any angle, Esc to put it back.`)
      return
    }
    if (d?.type === 'move') {
      const pl = d.startPlacement
      // The house follows the pointer and the block stays where it is on screen (onScreen.ts).
      let by: Vec2 = [world[0] - v.cx + d.start.cx - d.startWorld[0], world[1] - v.cy + d.start.cy - d.startWorld[1]]
      // Shift keeps the move straight, along one of the house's own sides (TI-13).
      if (e.shiftKey) by = Math.abs(by[0]) >= Math.abs(by[1]) ? [by[0], 0] : [0, by[1]]
      // A side of the house that comes within a few pixels of the boundary sits on it; Alt/Option turns that off.
      // (Not while Shift holds it straight: sitting it on a side could take it off its line.)
      const to = snapFree(e) || e.shiftKey ? draggedPlacement(pl, by) : snapToBoundary(d.rings, draggedPlacement(pl, by), survey, MOVE_SNAP_PX / v.k)
      const m = moveHouse(d.plan, to, survey)
      houseKept.current = m.kept
      cursor.set(null)
      carry(() => m.plan)
      return
    }

    // Hover feedback for drawing tools
    if (tool === 'wall' || tool === 'retaining') {
      const anchor = chain.at(-1) ?? null
      cursor.set(snapHere(world, { anchor, points: chain.slice(0, 1), free }))
    } else if (tool === 'area' || tool === 'roof') {
      cursor.set(snapHere(world, { anchor: areaPts.at(-1) ?? null, points: areaPts, free }))
    } else if (tool === 'stair') {
      // once the start is down, 'free' vs 'angle' records whether snapping is off
      cursor.set(stairStart ? { p: world, kind: free ? 'free' : 'angle', guides: [] } : snapHere(world, { free }))
    } else if (isOpeningTool(tool)) {
      const h = nearestWall(world)
      hoverOpening.set(h ? { ...h, key: draftKey } : null)
      cursor.set(null)
    } else if (tool === 'furniture') {
      // 'free' records that snapping is off
      cursor.set({ p: world, kind: free ? 'free' : 'grid', guides: [] })
    } else {
      cursor.set({ p: world, kind: 'free', guides: [] })
    }
  }

  return onPointerMove
}
