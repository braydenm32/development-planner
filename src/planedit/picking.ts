// What is under a point of the plan, and which of it a click picks.

import { useLandscapeLayer } from '../landscape/useLandscapeLayer'
import { pointInPolygon, type Vec2 } from '../lib/geom'
import { TOUCH_PICK_PX } from '../phone/gestures'
import { furnitureContains } from '../plan/furniture'
import { closestOnSegment, roomShape } from '../plan/geometry'
import { wallLength, type Area, type Furniture, type Opening, type Roof, type Room, type SketchItem, type Stair, type Wall } from '../plan/model'
import { doorSwingAt } from '../plan/openingHit'
import { roofAtPoint } from '../plan/roofPick'
import { stairContains } from '../plan/stairs'
import { usePlan, type Selection } from '../plan/store'
import { pickFromStack, wallStackAt } from '../plan/wallStack'
import type { PlanHandles } from './handles'
import type { PlanScene } from './usePlanScene'
import type { PlanState } from './usePlanState'
import type { PlanScreen } from './useViewport'
import { useSketchLayer } from '../sketch/useSketchLayer'
import { edgeNear } from '../start/streetQuestion'

export type Hit =
  | { type: 'opening'; item: Opening }
  | { type: 'room'; item: Room }
  | { type: 'furniture'; item: Furniture }
  | { type: 'stair'; item: Stair }
  | { type: 'wall'; item: Wall; stack: Wall[] }
  | { type: 'area'; item: Area }
  | { type: 'roof'; item: Roof }
  | { type: 'sketch'; item: SketchItem }

export type Picking = ReturnType<typeof planPicking>

export function planPicking(
  { now, scene, screen, handles }: { now: PlanState; scene: PlanScene; screen: PlanScreen; handles: PlanHandles },
  sk: ReturnType<typeof useSketchLayer>,
  ld: ReturnType<typeof useLandscapeLayer>,
) {
  const { group, isSel, level, plan, selection, touch } = now
  const { faces, furniture, polys, roofs, selFurniture, siteLayer, stairs, underlay, walls } = scene
  const { S, v } = screen
  const { turnHandle } = handles
  const openingHit = (p: Vec2): Opening | null => {
    for (const o of plan.openings) {
      const w = walls.find(x => x.id === o.wall)
      if (!w) continue
      const c = closestOnSegment(p, w.a, w.b)
      const s = c.t * wallLength(w)
      if (c.dist < w.thickness / 2 + 4 / v.k && Math.abs(s - o.offset) < o.width / 2) return o
    }
    return null
  }

  /**
   * What a click at a point picks, in order: a door or window, a room's name, furniture, a
   * stair, a wall, an area, a roof. `insideRooms` also picks a room by a tap anywhere in it,
   * as a finger on a phone expects. Where walls sit on one another it picks the selected one,
   * else the top one, with the whole stack so a second click can step to the next.
   */
  const pickAt = (world: Vec2, sx: number, sy: number, insideRooms = false, sketch = true): Hit | null => {
    const op = openingHit(world)
    if (op) return { type: 'opening', item: op }
    const room = plan.rooms.find(r => r.level === level && Math.abs(S(r.at)[0] - sx) < 40 && Math.abs(S(r.at)[1] - sy) < 16)
    if (room) return { type: 'room', item: room }
    const piece = [...furniture].reverse().find(f => furnitureContains(f, world))
    if (piece) return { type: 'furniture', item: piece }
    const stair = [...stairs].reverse().find(st => stairContains(st, world))
    if (stair) return { type: 'stair', item: stair }
    const stack = wallStackAt(walls, w => {
      const poly = polys.get(w.id)
      return (poly && pointInPolygon(world[0], world[1], poly)) || closestOnSegment(world, w.a, w.b).dist < w.thickness / 2 + (touch?.phone ? TOUCH_PICK_PX : 3) / v.k
    })
    const wall = pickFromStack(stack, selection?.type === 'wall' ? selection.id : undefined)
    if (wall) return { type: 'wall', item: wall, stack }
    // Sketch lines and kept measurements: on their line, before the area or roof they're drawn over.
    const sketchItem = sketch ? sk.hit(world) : null
    if (sketchItem) return { type: 'sketch', item: sketchItem }
    // A door's leaf and swing arc, out past its wall (an outward door's lie over bare ground): src/plan/openingHit.ts.
    const swing = doorSwingAt(plan.openings, walls, world, 4 / v.k)
    if (swing) return { type: 'opening', item: swing }
    const area = plan.areas.find(a => pointInPolygon(world[0], world[1], a.pts))
    if (area) return { type: 'area', item: area }
    if (insideRooms) {
      const shape = roomShape({ id: 'probe', level, name: '', at: world }, faces)
      const inRoom = shape && plan.rooms.find(r => r.level === level && pointInPolygon(r.at[0], r.at[1], shape.centre))
      if (inRoom) return { type: 'room', item: inRoom }
    }
    // Roofs: anywhere inside one (the rest come first, above), or on its edge.
    const roof = roofAtPoint(roofs, world, 6 / v.k)
    if (roof) return { type: 'roof', item: roof }
    return null
  }

  /** A retaining wall drawn on another level, under a point: the site layer. */
  const siteItemAt = (world: Vec2): { level: string; sel: Selection } | null => {
    const w = siteLayer.walls.find(x => {
      const poly = siteLayer.polys.get(x.id)
      return (poly && pointInPolygon(world[0], world[1], poly)) || closestOnSegment(world, x.a, x.b).dist < x.thickness / 2 + 3 / v.k
    })
    return w ? { level: w.level, sel: { type: 'wall', id: w.id } } : null
  }

  /** Go to the site item under a point on its own level, and pick it there. */
  const pickOtherLevelSite = (world: Vec2): boolean => {
    const hit = siteItemAt(world)
    if (!hit) return false
    const st = usePlan.getState()
    st.setActiveLevel(hit.level)
    st.select(hit.sel)
    return true
  }

  /** The side of the block under a point on the screen (by its boundary index), for the street question. */
  const streetEdgeAt = (sx: number, sy: number): number | null =>
    edgeNear(
      underlay.boundary.map(p => S(p) as [number, number]),
      sx,
      sy,
      touch?.phone ? 22 : 10,
    )

  /** Whether a press is on what's selected now, or one of its handles: the only things a press can move outside Design and Earthworks. */
  const grabsSelection = (world: Vec2, sx: number, sy: number): boolean => {
    if (!selection) return false
    const at = (p: Vec2, r = 9) => Math.hypot(S(p)[0] - sx, S(p)[1] - sy) < r
    if (!group && selection.type === 'wall') {
      const w = walls.find(x => x.id === selection.id)
      if (w && (at(w.a) || at(w.b))) return true
    }
    if (!group && selection.type === 'area' && plan.areas.find(x => x.id === selection.id)?.pts.some(p => at(p))) return true
    if (!group && selection.type === 'roof' && plan.roofs.find(x => x.id === selection.id)?.pts.some(p => at(p, 11))) return true
    if (selFurniture && at(turnHandle(selFurniture))) return true
    if (sk.onHandle(sx, sy)) return true
    if (ld.onHandle(sx, sy)) return true
    const hit = pickAt(world, sx, sy)
    return !!hit && isSel(hit.type, hit.item.id)
  }

  /** The roof under a point on this level: the top one whose outline holds it, or whose edge it's on. */
  const roofAt = (world: Vec2): Roof | undefined => roofAtPoint(roofs, world, 6 / v.k)
  return { pickAt, pickOtherLevelSite, streetEdgeAt, grabsSelection, roofAt }
}
