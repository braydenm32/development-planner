// Putting a piece in a room from Design › Interior: it goes to the room that suits it (a bed to a
// bedroom with no bed yet), on any level; a piece that stands against a wall goes flush to one,
// clear of doors and of the furniture already there; anything else goes in the middle, clear of
// what is there. And a catalogue name that gives a size gives the size the piece is placed at.
// A made-up house of separate boxes.

import { describe, expect, it } from 'vitest'
import { pointInPolygon, type Vec2 } from '../../lib/geom'
import { CATALOG, backDir, furnitureCorners } from '../furniture'
import { roomFor, roomSuits, spotInRoom } from '../furnitureSpot'
import { planarFaces, roomShape } from '../geometry'
import type { Plan } from '../model'
import { addFurnitureIn } from '../planLists'
import { box } from './fixtures'

const G = 'level_ground'
const U = 'level_up'

/** Two bedrooms (4 × 3.5 m) with a door in each one's south wall, a living room, and a bedroom upstairs. */
function house(): Plan {
  return {
    version: 1,
    levels: [
      { id: G, name: 'Ground floor', elevation: 0, height: 2.7 },
      { id: U, name: 'Upper floor', elevation: 3, height: 2.7 },
    ],
    walls: [...box(G, 'b1', 0, 0, 4, 3.5), ...box(G, 'b2', 6, 0, 10, 3.5), ...box(G, 'lv', 0, 6, 6, 11), ...box(U, 'b3', 0, 0, 4, 3.5)],
    openings: [
      { id: 'd1', wall: 'b1_0', kind: 'door', offset: 1, width: 0.82, height: 2.04, sill: 0, flipHinge: false, flipSwing: false },
      { id: 'd2', wall: 'b2_0', kind: 'door', offset: 1, width: 0.82, height: 2.04, sill: 0, flipHinge: false, flipSwing: false },
    ],
    rooms: [
      { id: 'lv', level: G, name: 'Living', at: [3, 8.5], type: 'living' },
      { id: 'b1', level: G, name: 'Bed 1', at: [2, 1.75], type: 'bedroom' },
      { id: 'b2', level: G, name: 'Bed 2', at: [8, 1.75] },
      { id: 'b3', level: U, name: 'Guest', at: [2, 1.75] },
    ],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
  }
}

const inner = (plan: Plan, id: string) => {
  const r = plan.rooms.find(x => x.id === id)!
  return roomShape(r, planarFaces(plan.walls.filter(w => w.level === r.level)))!.inner
}
const inside = (pts: Vec2[], poly: Vec2[]) => pts.every(p => pointInPolygon(p[0], p[1], poly) || poly.some((q, i) => onSeg(p, q, poly[(i + 1) % poly.length])))
const onSeg = (p: Vec2, a: Vec2, b: Vec2) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) < 1e-6 && Math.min(a[0], b[0]) - 1e-6 <= p[0] && p[0] <= Math.max(a[0], b[0]) + 1e-6 && Math.min(a[1], b[1]) - 1e-6 <= p[1] && p[1] <= Math.max(a[1], b[1]) + 1e-6

describe('the room a piece goes into', () => {
  it('suits the piece, by type or by name', () => {
    expect(roomSuits({ name: 'Bed 2' }, 'bedroom')).toBe(true)
    expect(roomSuits({ name: 'Living', type: 'living' }, 'bedroom')).toBe(false)
    expect(roomSuits({ name: 'Kitchen and living', type: 'open' }, 'dining')).toBe(true)
  })

  it('is a bedroom with no bed yet for a bed, then the living room for a sofa, from any level', () => {
    let plan = house()
    expect(roomFor(plan, 'bed-queen', G)?.id).toBe('b1')
    plan = addFurnitureIn(plan, 'b1', 'bed-queen').plan
    expect(roomFor(plan, 'bed-queen', G)?.id).toBe('b2')
    plan = addFurnitureIn(plan, 'b2', 'bed-double').plan
    // Both bedrooms downstairs have a bed: the one upstairs is next.
    expect(roomFor(plan, 'bed-single', G)?.id).toBe('b3')
    expect(roomFor(plan, 'sofa-3', G)?.id).toBe('lv')
    // Nothing suits a piece of "anything else": the first room on the level drawn on.
    expect(roomFor(plan, 'box', U)?.level).toBe(U)
  })
})

describe('where it goes in the room', () => {
  it('puts a bed’s head flush to the longest wall, inside the room and clear of the door', () => {
    const plan = addFurnitureIn(house(), 'b1', 'bed-queen').plan
    const bed = plan.furniture[0]
    const room = inner(plan, 'b1')
    const foot = furnitureCorners(bed)
    expect(inside(foot, room)).toBe(true)
    // Its back is against a wall face: its back edge lies on the room's outline.
    const b = backDir(bed.rotation)
    const back: Vec2 = [bed.at[0] + (b[0] * bed.depth) / 2, bed.at[1] + (b[1] * bed.depth) / 2]
    expect(room.some((q, i) => onSeg(back, q, room[(i + 1) % room.length]))).toBe(true)
    // Along one of the 4 m walls (the room is 4 × 3.5 m to the walls' middles).
    expect(Math.abs(b[1])).toBeCloseTo(1, 6)
    // Not in the doorway in the south wall (its middle 1 m along, 820 wide).
    expect(foot.every(p => p[1] > 0.9 || p[0] > 1.41 + 1e-6 || p[0] < 0.59 - 1e-6)).toBe(true)
  })

  it('puts a second piece clear of the first, not on top of it', () => {
    let plan = addFurnitureIn(house(), 'lv', 'dining-6').plan
    plan = addFurnitureIn(plan, 'lv', 'dining-4').plan
    const [a, b] = plan.furniture.map(furnitureCorners)
    const xs = (p: Vec2[]) => p.map(q => q[0])
    const ys = (p: Vec2[]) => p.map(q => q[1])
    const apart = Math.max(...xs(a)) <= Math.min(...xs(b)) + 1e-6 || Math.max(...xs(b)) <= Math.min(...xs(a)) + 1e-6 || Math.max(...ys(a)) <= Math.min(...ys(b)) + 1e-6 || Math.max(...ys(b)) <= Math.min(...ys(a)) + 1e-6
    expect(apart).toBe(true)
    for (const f of plan.furniture) expect(inside(furnitureCorners(f), inner(plan, 'lv'))).toBe(true)
  })

  it('goes in the middle of a room not closed in by walls, as before', () => {
    const plan = house()
    const open = { ...plan, rooms: [...plan.rooms, { id: 'x', level: G, name: 'Deck', at: [20, 20] as Vec2 }] }
    expect(spotInRoom(open, open.rooms.at(-1)!, { id: 'f', level: G, kind: 'bed-queen', at: [20, 20], rotation: 0, width: 1.53, depth: 2.03, height: 1 })).toBeNull()
    expect(addFurnitureIn(open, 'x', 'bed-queen').plan.furniture[0].at).toEqual([20, 20])
  })
})

describe('the catalogue’s sizes', () => {
  it('names the size a piece is placed at, where its name gives one (a dining table’s includes its chairs)', () => {
    let named = 0
    for (const c of CATALOG) {
      const m = /\((\d+) × (\d+)\)/.exec(c.name)
      if (!m) continue
      named++
      expect([Math.round(c.size[0] * 1000), Math.round(c.size[1] * 1000)], c.name).toEqual([Number(m[1]), Number(m[2])])
    }
    expect(named).toBeGreaterThanOrEqual(3)
    expect(CATALOG.find(c => c.key === 'dining-6')!.name).toBe('Dining table for 6, with chairs (1800 × 1700)')
  })
})
