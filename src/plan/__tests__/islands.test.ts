// A group of walls standing free inside a room (a WC pod in the middle of the living area) is part
// of the house, not more of it: the floor area, gross floor area, the room round it, the slab, the
// floor finishes and the outside walls all come out as they would without its walls, bar the pod's
// own room. Checked by hand on a made-up 10 × 10 m box. It isn't anyone's house.

import { describe, expect, it } from 'vitest'
import { buildingFootprint, buildingOutline, islandFaces, planarFaces, roomShape } from '../geometry'
import { grossFloorArea, levelSummaries } from '../keyNumbers'
import { normalizePlan, type Plan, type Room, type Wall } from '../model'
import { designQuantities } from '../quantities'

const L = 'level_ground'
const wall = (id: string, a: [number, number], b: [number, number], thickness: number): Wall => ({ id, level: L, a, b, thickness, kind: thickness >= 0.2 ? 'external' : 'internal' })
const square = (id: string, x0: number, x1: number, thickness: number): Wall[] => [
  wall(`${id}_s`, [x0, x0], [x1, x0], thickness),
  wall(`${id}_e`, [x1, x0], [x1, x1], thickness),
  wall(`${id}_n`, [x1, x1], [x0, x1], thickness),
  wall(`${id}_w`, [x0, x1], [x0, x0], thickness),
]

/** A 10 × 10 m centreline box of 200 mm walls, with a 2 × 2 m pod of 100 mm walls standing free in the middle. */
function house(pod = true, patch: Partial<Plan> = {}): Plan {
  return normalizePlan({
    version: 1,
    levels: [{ id: L, name: 'Ground floor', elevation: 0, height: 2.7, floorType: 'slab' }],
    walls: [...square('h', 0, 10, 0.2), ...(pod ? square('pod', 4, 6, 0.1) : [])],
    openings: [],
    rooms: [{ id: 'living', level: L, name: 'Living', at: [2, 2] }, ...(pod ? [{ id: 'wc', level: L, name: 'WC', at: [5, 5] } satisfies Room] : [])],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 0, n: 0, rotation: 0, ffl: 10 },
    ...patch,
  })
}

// Outside 10.2 × 10.2; inside 9.8 × 9.8; the pod 2.1 × 2.1 outside its walls and 1.9 × 1.9 inside.
const OUTSIDE = 10.2 * 10.2
const INSIDE = 9.8 * 9.8
const POD = 2.1 * 2.1
const WC = 1.9 * 1.9

describe('a group of walls standing free inside a room', () => {
  it('is found as an island in the room round it, and only then', () => {
    const faces = planarFaces(house().walls)
    const islands = [...islandFaces(faces)]
    expect(islands).toHaveLength(1)
    const [pod, around] = islands[0]
    expect(pod.walls.every(w => w.startsWith('pod_'))).toBe(true)
    expect(around.walls.every(w => w.startsWith('h_'))).toBe(true)
    expect(islandFaces(planarFaces(house(false).walls)).size).toBe(0)
    // Two houses side by side: neither stands in the other.
    const apart = [...square('a', 0, 4, 0.2), ...square('b', 6, 10, 0.2).map(w => ({ ...w, a: [w.a[0], w.a[1] - 6] as [number, number], b: [w.b[0], w.b[1] - 6] as [number, number] }))]
    expect(islandFaces(planarFaces(apart)).size).toBe(0)
  })

  it('isn’t part of the house’s outline', () => {
    const o = buildingOutline(planarFaces(house().walls))
    expect(o.outlines).toHaveLength(1)
    expect(o.area).toBeCloseTo(OUTSIDE, 9)
  })

  it('takes its outline out of the room round it, and has its own room inside its walls', () => {
    const p = house()
    const faces = planarFaces(p.walls)
    expect(roomShape(p.rooms[0], faces)!.area).toBeCloseTo(INSIDE - POD, 9)
    expect(roomShape(p.rooms[1], faces)!.area).toBeCloseTo(WC, 9)
    const s = levelSummaries(p)[0]
    expect(s.rooms.map(r => r.area)).toEqual([expect.closeTo(INSIDE - POD, 9), expect.closeTo(WC, 9)])
  })

  it('leaves the floor area and gross floor area as the house’s without it, the same as the footprint', () => {
    const p = house()
    const s = levelSummaries(p)[0]
    expect(s.gross.area).toBeCloseTo(OUTSIDE, 9)
    expect(s.gross.area).toBeCloseTo(buildingFootprint(p), 9)
    expect(s.inside).toBeCloseTo(INSIDE, 9)
    expect(grossFloorArea(p).gfa).toBeCloseTo(INSIDE, 9)
    expect(grossFloorArea(p).outside).toBeCloseTo(grossFloorArea(house(false)).outside, 9)
  })

  it('prices the slab and the outside walls as the house without it, and floors the two rooms once', () => {
    const q = designQuantities(house(), null, [])
    expect(q.floorArea).toBeCloseTo(OUTSIDE, 9)
    expect(q.ground!.area).toBeCloseTo(OUTSIDE, 9)
    expect(q.walls.perimeter).toBeCloseTo(4 * 10.2, 6)
    expect(q.walls.gross).toBeCloseTo(4 * 10.2 * 2.7, 6)
    expect([...q.walls.ids].sort()).toEqual(['h_e', 'h_n', 'h_s', 'h_w'])
    expect(q.finishes.area).toBeCloseTo(INSIDE - POD + WC, 9)
    expect(q.unroomed!.count).toBe(0)
  })

  it('takes it out of a space with no room yet, and out of a room on piers in a slab floor', () => {
    const bare = designQuantities(house(true, { rooms: [{ id: 'wc', level: L, name: 'WC', at: [5, 5] }] }), null, [])
    expect(bare.unroomed).toMatchObject({ count: 1, area: expect.closeTo(INSIDE - POD, 9) })
    const piers = designQuantities(house(true, { rooms: [{ id: 'living', level: L, name: 'Living', at: [2, 2], foundation: 'piers' }, { id: 'wc', level: L, name: 'WC', at: [5, 5] }] }), null, [])
    // The living room to the outside of its walls, less the pod; the pod stays the level's slab.
    expect(piers.ground!.parts).toEqual([
      { type: 'slab', area: expect.closeTo(POD, 9) },
      { type: 'piers', area: expect.closeTo(OUTSIDE - POD, 9) },
    ])
  })
})
