// Putting things on the plan: what a click does with the tool that is out, and the wall, outline, stair,
// door, piece or room it makes.

import { askName, askNameIfUnnamed } from '../components/nameFocus'
import { roomMade } from '../flow/store'
import { pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { newAreaFields } from '../plan/areaLevel'
import { nextRoomName, roomsMadeNote, stillToName } from '../plan/autoRooms'
import { fitFurniture, newFurniture } from '../plan/furniture'
import { roomShape } from '../plan/geometry'
import { addArea, addFurniture, addOpening, addRoom, addStair, drawWall, newStair, wallAlreadyThere, wallStyleAt } from '../plan/ops'
import { extendRun, newRetainingWall, placeRetainingWall, waitingForSide } from '../plan/retainingSession'
import { madeByRoofTool } from '../plan/roofHouse'
import { setRoomType, suggestedRoomName } from '../plan/roomTypes'
import { isOpeningTool, usePlan } from '../plan/store'
import { sayIfPlacedTwice } from '../plan/twiceActions'
import { faceRunStep } from '../plan/wallFace'
import { near, SAME_CORNER, withoutRepeats } from './corners'
import type { PlanEnv } from './env'
import { STAIR_NEXT } from './hints'
import { planRoofing } from './roofing'
import { isDragHint } from '../pointer/dragHint'

export type Placing = ReturnType<typeof planPlacing>

export function planPlacing(env: PlanEnv) {
  const {
    areaDefault, byFace, furnitureDefaults, group, level, openingDefaults, plan, retainingThickness, roofMode, selection, stairDefaults, survey, terrain, tool, touch,
    viewOnly, wallStyle,
  } = env.now
  const { floorNext, shift } = env.hand
  const { areaPts, chain, setAreaPts, setChain, stairStart, updateDraft } = env.draft
  const { faces, walls } = env.scene
  const { faceSide, furnTol, nearestWall, snapHere, stairAngle } = env.aim
  const { chainStart, faceRun, finishChain, forgetRun, noteRunStep } = env.run
  const { brush, flow, ld, mn, rectRoom, sections, site, sk } = env.tools
  const { commit, select, notify } = usePlan.getState()
  const { roofAt } = env.tools.picking
  const { closeRoof, roofThisBuilding } = planRoofing(env)

  const placeWallPoint = (p: Vec2) => {
    if (chain.length === 0) {
      faceRun.current = { ids: [] }
      forgetRun()
      setChain([p])
      return
    }
    const last = chain[chain.length - 1]
    // The second click of the double-click that finishes a run lands on the corner just put down: nothing to draw, nothing to say (draw-15).
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < SAME_CORNER) return
    const first = chain[0]
    const closes = chain.length > 1 && Math.hypot(p[0] - first[0], p[1] - first[1]) < 0.002
    let end: Vec2 = closes ? first : p
    chainStart.current ??= { plan: usePlan.getState().plan!, level }
    const now = usePlan.getState().plan!
    // Drawn by a face: the run's walls so far take the new corner, and the new wall goes in, as one step.
    const pts = [...chain, end]
    const step = byFace ? faceRunStep(now, level, faceRun.current, pts, closes, faceSide(pts), wallStyle) : null
    if (step ? !step.added : wallAlreadyThere(now, level, last, end, wallStyle.kind)) {
      // Nothing is added, and the run carries on from here.
      notify('There’s already a wall there, so no new one was drawn.')
    } else {
      // A wall wholly inside the house is an inside wall, whatever outside type the tool is set to.
      const style = step ? step.style : wallStyleAt(now, level, last, end, wallStyle)
      if (step) {
        commit(() => step.plan)
        faceRun.current = step.run
      } else {
        const to = end
        commit(pl => drawWall(pl, level, last, to, style))
        // An end that stopped just short of a wall was joined to it: the run carries on from where the wall now ends.
        const made = usePlan.getState().plan!.walls.at(-1)
        if (!closes && made && !now.walls.some(w => w.id === made.id) && Math.hypot(made.b[0] - to[0], made.b[1] - to[1]) < 0.5) end = made.b
      }
      // A wall that closed round a space made its room in the same step (src/plan/autoRooms.ts): say so.
      const room = roomsMadeNote(now, usePlan.getState().plan!)
      notify(style === wallStyle ? room : `Inside the house, so it’s an internal wall (${Math.round(style.thickness * 1000)} mm). Its Kind can be changed.${room ? ` ${room}` : ''}`)
      sayIfPlacedTwice(now)
    }
    // Walls that close round a space make a room: its floor type, or a retaining wall, is asked
    // about when the run ends (finishChain).
    if (closes) finishChain()
    else {
      const corners = [...chain, end]
      noteRunStep(now, corners)
      updateDraft(() => ({ chain: corners, typed: '' }))
    }
  }

  /**
   * The Retaining wall tool, as the Wall tool does: click its start, then each corner; double-click
   * or Esc ends the run. The first piece opens its panel, which asks once (which side, how high) for
   * the whole run; each piece after it carries on from the last, holding back the same side.
   */
  const placeRetainingPoint = (p: Vec2) => {
    // While the wall just drawn asks for its earth side by a click, that click answers it and starts nothing.
    if (waitingForSide()) return
    if (chain.length === 0) {
      forgetRun()
      setChain([p])
      return
    }
    const a = chain[chain.length - 1]
    if (Math.hypot(p[0] - a[0], p[1] - a[1]) < 0.05) return
    const before = usePlan.getState().plan!
    const w = newRetainingWall(plan, level, a, p, retainingThickness, survey.origin, terrain.grid)
    if (chain.length < 2 || !extendRun(w, survey.origin, terrain.grid)) placeRetainingWall(w)
    // An end that stopped just short of another wall's end was joined to it: the run carries on from the corner.
    const made = usePlan.getState().plan?.walls.find(x => x.id === w.id)
    const at = made && Math.hypot(made.b[0] - p[0], made.b[1] - p[1]) < 0.6 ? made.b : p
    const corners = [...chain, at]
    noteRunStep(before, corners)
    updateDraft(() => ({ chain: corners, typed: '' }))
    notify(null)
  }

  /** The second click of the double-click that closes an outline, on the corner its first click put down. */
  const onLastCorner = (p: Vec2) => {
    const last = areaPts.at(-1)
    return !!last && Math.hypot(p[0] - last[0], p[1] - last[1]) < SAME_CORNER
  }

  const AREA_NAMES = { slab: 'Concrete slab', driveway: 'Driveway', deck: 'Deck', garden: 'Garden' } as const
  /**
   * An area from its corners: it goes with the site, or the level whose walls it touches, and its
   * top starts from the natural ground under it, or a step below the floor it touches (src/plan/areaLevel.ts).
   */
  const closeArea = (drawn: Vec2[]) => {
    const pts = withoutRepeats(drawn)
    if (pts.length >= 3) {
      const ccw = signedArea(pts) < 0 ? [...pts].reverse() : pts
      const kind = areaDefault
      const place = newAreaFields(plan, kind, ccw, level, survey.origin, terrain.grid)
      commit(pl => addArea(pl, level, ccw, AREA_NAMES[kind], kind, place))
      const created = usePlan.getState().plan!.areas.at(-1)
      if (created) select({ type: 'area', id: created.id })
      if (place.said) notify(place.said)
    }
    setAreaPts([])
  }

  /** A click on the plan at a point (or the press and the release of a drag that draws), with snapping held off or not. */
  const clickAt = (world: Vec2, free: boolean, shiftKey: boolean) => {
    shift.current = shiftKey
    if (isDragHint(usePlan.getState().notice)) notify(null)
    if (flow.click(world)) return
    if (sections.click(world, free, shiftKey)) return
    if (brush.click(world)) return
    if (site.active) {
      site.click(world, free)
      return
    }
    site.deselect()
    if (mn.click(world, free)) return
    if (sk.click(world, free)) return
    if (ld.click(world, free)) return
    if (rectRoom.click(world, free)) return
    if (tool === 'select' && floorNext.current) {
      // A click on the floor of what's already picked: the next thing under it (the room, a slab, the roof).
      select(floorNext.current)
      return
    }
    if (tool === 'wall') {
      const s = snapHere(world, { anchor: chain.at(-1) ?? null, points: chain.slice(0, 1), free })
      placeWallPoint(s.p)
    } else if (tool === 'retaining') {
      const s = snapHere(world, { anchor: chain.at(-1) ?? null, points: chain.slice(0, 1), free })
      placeRetainingPoint(s.p)
    } else if (tool === 'area') {
      const s = snapHere(world, { anchor: areaPts.at(-1) ?? null, points: areaPts, free })
      if (areaPts.length >= 3 && near(s.p, areaPts[0])) closeArea(areaPts)
      else if (!onLastCorner(s.p)) setAreaPts([...areaPts, s.p])
    } else if (tool === 'roof' && roofMode === 'building') {
      // Roof one building: a click inside the walls roofs them, and nothing else.
      // A roof drawn by hand is picked; one Roof one building made is made again (and picked if nothing changed).
      const existing = roofAt(world)
      if (existing && !madeByRoofTool(plan, existing)) {
        select({ type: 'roof', id: existing.id })
        notify('This part already has a roof, so it is selected. Change it in its settings.')
        return
      }
      // Every level of the building: each roofed where no other level is built over it, at its own
      // ceiling, the walls of levels whose ceilings line up under one roof.
      roofThisBuilding(world)
    } else if (tool === 'roof') {
      // Draw a roof outline: every click is a corner.
      const s = snapHere(world, { anchor: areaPts.at(-1) ?? null, points: areaPts, free })
      if (areaPts.length >= 3 && near(s.p, areaPts[0])) closeRoof(areaPts)
      else if (!onLastCorner(s.p)) setAreaPts([...areaPts, s.p])
    } else if (tool === 'stair') {
      const s = snapHere(world, { free })
      if (!stairStart) {
        updateDraft(() => ({ stairStart: s.p }))
        // The start shows at once, and what to do next (the preview follows the pointer once it moves).
        notify(STAIR_NEXT)
        return
      }
      const angle = stairAngle(stairStart, world, free)
      if (angle === null) return
      const st = newStair(plan, level, stairStart, angle, stairDefaults)
      const before = usePlan.getState().plan!
      commit(p => addStair(p, st))
      select({ type: 'stair', id: st.id })
      updateDraft(() => ({ stairStart: null }))
      notify(null)
      // Placed on top of another: said, not refused (src/plan/drawnTwice.ts).
      sayIfPlacedTwice(before)
    } else if (isOpeningTool(tool)) {
      const h = nearestWall(world)
      if (!h) {
        notify('Click on a wall to place it.')
        return
      }
      const before = usePlan.getState().plan!
      commit(p => addOpening(p, h.wall, tool, h.offset, openingDefaults[tool]))
      const created = usePlan.getState().plan!.openings.at(-1)
      if (created && created.wall === h.wall.id) select({ type: 'opening', id: created.id })
      notify(null)
      sayIfPlacedTwice(before)
    } else if (tool === 'furniture') {
      const f = newFurniture(furnitureDefaults.kind, level, world, furnitureDefaults.rotation)
      if (!f) return
      const fit = fitFurniture(f, world, walls, { tol: furnTol, free })
      const placed = { ...f, at: fit.at, rotation: fit.rotation }
      commit(p => addFurniture(p, placed))
      select({ type: 'furniture', id: placed.id })
      notify(null)
    } else if (tool === 'room') {
      const probe = { id: 'probe', level, name: '', at: world }
      const shape = roomShape(probe, faces)
      if (!shape) {
        notify("That spot isn't enclosed by walls yet. Close the walls around it first, or use Area for outdoor spaces.")
        return
      }
      const existing = plan.rooms.find(r => r.level === level && pointInPolygon(r.at[0], r.at[1], shape.centre))
      // The type picked on the Room tool's card names the room; with none it's "Room 3" until one is picked.
      const type = usePlan.getState().roomTypeDefault
      if (existing) {
        // Rooms make themselves when walls close (src/plan/autoRooms.ts), so the Room tool mostly names
        // them: one nobody has named yet takes the card's type, and what is typed next is its name.
        if (type && stillToName(existing)) commit(p => setRoomType(p, existing.id, type))
        select({ type: 'room', id: existing.id })
        // Only a room still to be named takes the cursor; a named one keeps the keyboard for shortcuts.
        askNameIfUnnamed(usePlan.getState().plan!.rooms.find(r => r.id === existing.id), !!touch?.phone)
        notify(null)
        return
      }
      commit(p => (type ? addRoom(p, level, world, suggestedRoomName(p, type), type) : addRoom(p, level, world, nextRoomName(p))))
      const created = usePlan.getState().plan!.rooms.at(-1)
      if (created) select({ type: 'room', id: created.id })
      // What is typed next names one still called "Room 3"; one the card's type named keeps the keyboard.
      askNameIfUnnamed(created, !!touch?.phone)
      notify(null)
      // A new room asks its level's floor type once, or offers a retaining wall where it cuts or fills.
      if (created) roomMade(created.id)
    }
  }

  const onDoubleClick = () => {
    if (site.active) {
      site.dblclick()
      return
    }
    if (mn.dblclick() || sk.dblclick() || ld.dblclick()) return
    // A double-click on a room goes to its name.
    if (tool === 'select' && selection?.type === 'room' && !group && !viewOnly) askName(selection.id)
    if (tool === 'wall' || tool === 'retaining') finishChain()
    if (tool === 'area') closeArea(areaPts)
    if (tool === 'roof') closeRoof(areaPts)
  }
  return { placeWallPoint, placeRetainingPoint, closeArea, closeRoof, clickAt, onDoubleClick }
}
