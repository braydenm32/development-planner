// A press with Select: what it picks, or picks up to drag, the handles of what is already picked first.

import { houseOutline } from '../components/planNumbers'
import type { Vec2 } from '../lib/geom'
import { upBearing } from '../lib/orientation'
import { modKey } from '../nav/keys'
import { forTouch } from '../phone/words'
import { dormerAtClick, dormerFit, dormerMisfitText, placeDormer, useDormerPlace } from '../plan/dormers'
import { selectedList } from '../plan/editing'
import { floorStack, nextOnFloor } from '../plan/floorPick'
import { furnitureContains } from '../plan/furniture'
import { isRetaining, wallDir, type Roof, type Wall } from '../plan/model'
import { updateRoof } from '../plan/ops'
import { boundaryClearances } from '../plan/placement'
import { hasLowSide, hasRoofMarkers, roofSide, toggleGable } from '../plan/roof'
import { usePlan, type Selection } from '../plan/store'
import { near } from './corners'
import type { PlanEnv } from './env'
import type { SelectPress } from '../pointer/fingerPress'
import { showToast } from '../safety/store'

export type Grabbing = ReturnType<typeof planGrabbing>

export function planGrabbing(env: PlanEnv, noteStack: (stack: Wall[], id: string) => void) {
  const { group, guarded, houseLocked, isSel, level, onPlaceTab, onUpChange, plan, selection, survey, up } = env.now
  const { drag, floorNext, lastFloorPress, selectPressNow } = env.hand
  const { faces, furniture, moveRings, roofs, selFurniture, walls } = env.scene
  const { S, v, viewNow } = env.screen
  const { houseTurnHandle, roofMarkers, turnHandle } = env.handles
  const { brush, habits, ld, sk } = env.tools
  const { grabsSelection, pickAt, pickOtherLevelSite } = env.tools.picking
  const { commit, beginGesture, select, toggleSelect, notify } = usePlan.getState()

  /** A press on one of the selected roof's end markers (G, H or the skillion's low side) switches that end. */
  const roofMarkerPress = (r: Roof, sx: number, sy: number): boolean => {
    const m = hasRoofMarkers(r) ? roofMarkers(r).findIndex((p, i) => roofSide(r, i) === 'eaves' && Math.hypot(S(p)[0] - sx, S(p)[1] - sy) < 11) : -1
    if (m < 0) return false
    if (hasLowSide(r)) commit(p => updateRoof(p, r.id, { lowEdge: m }))
    else {
      // Two gable ends can't share a corner: a new gable hips its neighbours, and says so.
      const { gables, hipped } = toggleGable(r.gables, r.pts.length, m)
      commit(p => updateRoof(p, r.id, { gables }))
      notify(hipped ? `Two gable ends can’t share a corner, so the ${hipped > 1 ? 'ends either side are' : 'end next to it is'} hipped now.` : null)
    }
    return true
  }

  /** A press on the plan with Select, and what it picks or starts to drag: a mouse's at once, a finger's on a tap or a hold. */
  const selectPress = (world: Vec2, sx: number, sy: number, e: SelectPress) => {
    // The selected roof's end markers sit over the walls' length labels: a press on one is the marker's, not the label's.
    if (!group && selection?.type === 'roof' && !modKey(e) && !e.shiftKey && !guarded && useDormerPlace.getState().roof !== selection.id) {
      const r = plan.roofs.find(x => x.id === selection.id)
      if (r && roofMarkerPress(r, sx, sy)) return
    }
    // A press on a wall's length types it, there (src/pointer/useDimLabels.tsx).
    if (habits.dimPress(e)) return
    // Ctrl/⌘ and a click adds an item to the group, or takes it out.
    const mod = modKey(e)
    if (mod || e.shiftKey) {
      const hit = mod ? pickAt(world, sx, sy) : null
      if (hit) {
        toggleSelect({ type: hit.type, id: hit.item.id })
        drag.current = { type: 'pan', sx, sy, start: viewNow() }
        return
      }
      // On empty ground, Shift or Ctrl/⌘ and a drag draws a box (a plain drag still pans).
      if (!pickAt(world, sx, sy)) {
        drag.current = { type: 'box', from: world, fromPx: [sx, sy], add: mod }
        return
      }
    }
    // Outside Design and Earthworks a press only selects (and a drag pans); what is already selected can be dragged.
    if (guarded && !grabsSelection(world, sx, sy)) {
      const hit = pickAt(world, sx, sy)
      if (!hit || !isSel(hit.type, hit.item.id)) select(hit ? { type: hit.type, id: hit.item.id } : null)
      drag.current = { type: 'pan', sx, sy, start: viewNow() }
      return
    }
    // Handles on the selected wall or area first.
    if (!group && selection?.type === 'wall') {
      const w = walls.find(x => x.id === selection.id)
      if (w && !(houseLocked && !isRetaining(w))) {
        for (const [end, other] of [
          [w.a, w.b],
          [w.b, w.a],
        ] as [Vec2, Vec2][]) {
          const [hx, hy] = S(end)
          if (Math.hypot(hx - sx, hy - sy) < 9) {
            const attached = walls.filter(x => near(x.a, end) || near(x.b, end))
            beginGesture()
            drag.current = {
              type: 'joint',
              level,
              from: end,
              anchor: attached.length === 1 ? other : null,
              exclude: new Set(attached.map(x => x.id)),
            }
            return
          }
        }
      }
    }
    if (!group && selection?.type === 'area') {
      const a = plan.areas.find(x => x.id === selection.id)
      const i = a ? a.pts.findIndex(p => Math.hypot(S(p)[0] - sx, S(p)[1] - sy) < 9) : -1
      if (a && i >= 0) {
        beginGesture()
        drag.current = { type: 'areaVertex', id: a.id, index: i }
        return
      }
    }
    if (!group && selection?.type === 'roof') {
      const r = plan.roofs.find(x => x.id === selection.id)
      if (r) {
        // Placing a dormer from the roof's card: this click puts it on the side nearest, where along it the click was.
        if (useDormerPlace.getState().roof === r.id) {
          const dm = dormerAtClick(plan, r, world, 14 / v.k)
          if (dm) {
            commit(p => updateRoof(p, r.id, { dormers: [...(r.dormers ?? []), dm] }))
            placeDormer(null)
            // On a roof too shallow for it, it's kept but not built: said plainly, with the pitch it needs.
            const fit = dormerFit(r, dm)
            if (fit.fits) notify('Dormer added. Its size and pitch are in the roof’s card.')
            else {
              notify(null)
              showToast({ text: `Dormer added, but not built. ${dormerMisfitText(r, fit, 'It')}`, error: true, ms: 9000 })
            }
          } else notify(forTouch('Click one of the roof’s sides (not a gable end) to put the dormer there.'))
          return
        }
        const i = r.pts.findIndex(p => Math.hypot(S(p)[0] - sx, S(p)[1] - sy) < 9)
        if (i >= 0) {
          beginGesture()
          drag.current = { type: 'roofVertex', id: r.id, index: i }
          return
        }
        if (roofMarkerPress(r, sx, sy)) return
      }
    }
    if (grabTurnHandle(sx, sy)) return
    if (!group && sk.grabHandle(sx, sy)) {
      drag.current = { type: 'sketch' }
      return
    }
    if (!group && ld.grabHandle(sx, sy)) {
      drag.current = { type: 'land' }
      return
    }
    const hit = pickAt(world, sx, sy)
    // Landscaping lies on the ground, over an outdoor area or under a roof's eaves: picked before those.
    if (!group && (!hit || hit.type === 'area' || hit.type === 'roof') && ld.pick(world)) {
      drag.current = { type: 'land' }
      return
    }
    // A click on one of several picked items moves them all.
    if (group && hit && isSel(hit.type, hit.item.id)) {
      beginGesture()
      drag.current = { type: 'group', start: plan, startWorld: world, sels: selectedList(usePlan.getState()), solo: { type: hit.type, id: hit.item.id } }
      return
    }
    // Earthworks: a press on the house (a wall, door, window, room or stair; on Place its floor too) never reshapes it.
    if (houseLocked && !group) {
      const onHouse =
        hit && (hit.type === 'opening' || hit.type === 'room' || hit.type === 'stair' || (hit.type === 'wall' && !isRetaining(hit.item)))
          ? true
          : !hit && onPlaceTab && floorStack(plan, level, faces, roofs, world, 6 / v.k).some(u => u.type === 'room')
      if (onHouse) {
        if (onPlaceTab) {
          beginGesture()
          drag.current = { type: 'move', startWorld: world, startPlacement: plan.placement, start: v, rings: houseOutline(plan).rings, plan }
          return
        }
        if (hit) select({ type: hit.type, id: hit.item.id } as Selection)
        drag.current = { type: 'pan', sx, sy, start: viewNow() }
        return
      }
    }
    // On a floor (no wall, door, furniture or label there): the room it's in is picked, then on
    // another click what lies with it, a slab under it or the roof over it. A drag still pans.
    if (!hit || hit.type === 'area' || hit.type === 'roof') {
      const under = floorStack(plan, level, faces, roofs, world, 6 / v.k)
      if (under.length) {
        if (group || !under.some(u => isSel(u.type, u.id))) select(under[0])
        // Not the second click of a double-click, which is for the room's name.
        else if (under.length > 1 && e.timeStamp - lastFloorPress.current > 500) floorNext.current = nextOnFloor(under, u => isSel(u.type, u.id))
        lastFloorPress.current = e.timeStamp
        drag.current = { type: 'pan', sx, sy, start: viewNow() }
        return
      }
    }
    switch (hit?.type) {
      case 'opening': {
        const op = hit.item
        select({ type: 'opening', id: op.id })
        beginGesture()
        drag.current = { type: 'opening', id: op.id, wall: walls.find(x => x.id === op.wall)! }
        return
      }
      case 'room': {
        const room = hit.item
        select({ type: 'room', id: room.id })
        beginGesture()
        drag.current = { type: 'room', id: room.id, offset: [room.at[0] - world[0], room.at[1] - world[1]] }
        return
      }
      case 'furniture':
        grabFurniture(world, false)
        return
      case 'stair': {
        const stair = hit.item
        select({ type: 'stair', id: stair.id })
        beginGesture()
        drag.current = { type: 'stair', id: stair.id, offset: [stair.at[0] - world[0], stair.at[1] - world[1]] }
        return
      }
      case 'wall': {
        const wall = hit.item
        const again = hit.stack.length > 1 && isSel('wall', wall.id)
        select({ type: 'wall', id: wall.id })
        if (!again) noteStack(hit.stack, wall.id)
        beginGesture()
        const d = wallDir(wall)
        drag.current = { type: 'wall', id: wall.id, start: plan, startWorld: world, dir: d, cycle: again ? hit.stack : undefined }
        return
      }
      case 'area':
        select({ type: 'area', id: hit.item.id })
        return
      case 'roof':
        select({ type: 'roof', id: hit.item.id })
        // A drag from inside a roof still pans.
        drag.current = { type: 'pan', sx, sy, start: viewNow() }
        return
      case 'sketch':
        select({ type: 'sketch', id: hit.item.id })
        sk.grabItem(hit.item.id, world)
        drag.current = { type: 'sketch' }
        return
    }
    drag.current = { type: 'pan', sx, sy, start: viewNow() }
    if (pickOtherLevelSite(world)) return
    // Painted ground under nothing else, on Design › Ground: picked, so Delete takes it away (TI-11).
    if (!group && brush.pick(world)) return
    select(null)
  }

  /** A press on the house's turn handle starts turning it, the block staying still on the screen. */
  const grabHouseTurn = (sx: number, sy: number): boolean => {
    const h = houseTurnHandle()
    if (!h || Math.hypot(h.handle[0] - sx, h.handle[1] - sy) > 10) return false
    // A plan kept square to the house would turn the block instead: hold the block where it is.
    if (up === 'house') onUpChange(upBearing('house', plan.placement.rotation))
    beginGesture()
    const sides = boundaryClearances(moveRings ?? [], plan.placement, survey).map(c => c.angle)
    drag.current = { type: 'houseTurn', startPlacement: plan.placement, start: v, plan, at: h.at, a0: Math.atan2(sy - h.at[1], sx - h.at[0]), sides }
    return true
  }

  const grabTurnHandle = (sx: number, sy: number): boolean => {
    if (!selFurniture) return false
    const [hx, hy] = S(turnHandle(selFurniture))
    if (Math.hypot(hx - sx, hy - sy) >= 9) return false
    beginGesture()
    drag.current = { type: 'furnitureTurn', id: selFurniture.id }
    return true
  }

  /** Start dragging the piece of furniture under the pointer (or only the selected one). */
  const grabFurniture = (world: Vec2, onlySelected: boolean): boolean => {
    const hit = onlySelected
      ? selFurniture && furnitureContains(selFurniture, world)
        ? selFurniture
        : undefined
      : [...furniture].reverse().find(f => furnitureContains(f, world))
    if (!hit) return false
    select({ type: 'furniture', id: hit.id })
    beginGesture()
    drag.current = { type: 'furniture', item: hit, offset: [hit.at[0] - world[0], hit.at[1] - world[1]] }
    return true
  }

  // The hold's timer (press.ts) picks with the plan as it is when it fires.
  selectPressNow.current = selectPress
  return { selectPress, grabHouseTurn, grabTurnHandle, grabFurniture }
}
