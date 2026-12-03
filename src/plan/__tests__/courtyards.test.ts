// A courtyard the house's walls close in is outside the house: it is off the floor area, the gross
// floor area, the slab and the floor finishes, and its walls are outside walls. A closed space with
// no room is a courtyard only when an outdoor area in it says so (a lawn or garden bed, or an area
// named a courtyard), so a slab drawn as an older split level's floor stays floor. Checked by hand
// on a made-up house. It isn't anyone's house.

import { describe, expect, it } from 'vitest'
import { grossFloorArea, levelSummaries } from '../keyNumbers'
import { normalizePlan, type Area, type Plan, type Room, type Wall } from '../model'
import { designQuantities } from '../quantities'
import { box } from './fixtures'

const G = 'ground'
const wall = (id: string, a: [number, number], b: [number, number], thickness: number): Wall => ({ id, level: G, a, b, thickness, kind: thickness >= 0.2 ? 'external' : 'internal' })
const LAWN: Area = { id: 'lawn', level: G, name: 'Lawn', kind: 'garden', pts: [[4.3, 3.3], [7.7, 3.3], [7.7, 5.7], [4.3, 5.7]] }
const ROOMS: Room[] = [
  { id: 'living', level: G, name: 'Living', at: [2, 5] },
  { id: 'kitchen', level: G, name: 'Kitchen', at: [10, 3] },
]

/**
 * A 12 × 10 m box of 270 mm walls (x 0..12, y 0..10) with a 4 × 3 m space (x 4..8, y 3..6) closed in
 * by 270 mm walls and joined to the box's by two stud walls, as in outsideOpenings.test.ts: a living
 * room round one side of it and a kitchen round the other. A slider and a door open into it.
 */
function house(patch: Partial<Plan> = {}): Plan {
  return normalizePlan({
    version: 1,
    levels: [{ id: G, name: 'Ground floor', elevation: 0, height: 2.7, floorType: 'slab' }],
    walls: [...box(G, 'g', 0, 0, 12, 10), ...box(G, 'yard', 4, 3, 8, 6), wall('link_s', [4, 3], [4, 0], 0.11), wall('link_n', [8, 6], [8, 10], 0.11)],
    openings: [
      { id: 'yard_slider', wall: 'yard_0', kind: 'door', offset: 2, width: 2.4, height: 2.1, sill: 0, flipHinge: false, flipSwing: false, style: 'sliding' },
      { id: 'yard_door', wall: 'yard_1', kind: 'door', offset: 1.5, width: 0.82, height: 2.04, sill: 0, flipHinge: false, flipSwing: false },
    ],
    rooms: ROOMS,
    areas: [LAWN],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
    ...patch,
  })
}

// The box: 12.27 × 10.27 outside its walls, 11.73 × 9.73 inside. The courtyard: 3.73 × 2.73 to the
// courtyard side of its walls, 4.27 × 3.27 to the house side.
const OUTSIDE = 12.27 * 10.27
const INSIDE = 11.73 * 9.73
const YARD = 3.73 * 2.73
const YARD_WALLS = 4.27 * 3.27
const PERIMETER = 2 * (12.27 + 10.27)
const YARD_PERIMETER = 2 * (3.73 + 2.73)

describe('a courtyard the walls close in', () => {
  it('is off the floor area to the courtyard side of its walls, and off the gross floor area to the house side', () => {
    const s = levelSummaries(house())[0]
    expect(s.courtyards).toHaveLength(1)
    expect(s.gross.area).toBeCloseTo(OUTSIDE - YARD, 9)
    expect(s.inside).toBeCloseTo(INSIDE - YARD_WALLS, 9)
    expect(grossFloorArea(house()).gfa).toBeCloseTo(INSIDE - YARD_WALLS, 9)
  })

  it('is off the slab and isn’t a space to floor, while its lawn is still a garden', () => {
    const q = designQuantities(house(), null, [])
    expect(q.floorArea).toBeCloseTo(OUTSIDE - YARD, 9)
    expect(q.ground!.area).toBeCloseTo(OUTSIDE - YARD, 9)
    expect(q.ground!.parts).toEqual([{ type: 'slab', area: expect.closeTo(OUTSIDE - YARD, 9) }])
    expect(q.unroomed).toMatchObject({ count: 0, area: 0 })
    expect(q.outdoor.garden).toMatchObject({ count: 1, area: expect.closeTo(3.4 * 2.4, 9) })
  })

  it('has outside walls round it, its doors off their area', () => {
    const q = designQuantities(house(), null, [])
    expect(q.walls.perimeter).toBeCloseTo(PERIMETER + YARD_PERIMETER, 6)
    expect(q.walls.gross).toBeCloseTo((PERIMETER + YARD_PERIMETER) * 2.7, 6)
    expect([...q.walls.ids].sort()).toEqual(['g_0', 'g_1', 'g_2', 'g_3', 'yard_0', 'yard_1', 'yard_2', 'yard_3'])
    expect(q.walls.openings).toBeCloseTo(2.4 * 2.1 + 0.82 * 2.04, 9)
    expect(q.externalDoors.ids).toEqual(['yard_door'])
    expect(q.stackers!.ids).toEqual(['yard_slider'])
  })

  it('can be a room named a courtyard, with no floor finish', () => {
    const named = house({ areas: [], rooms: [...ROOMS, { id: 'yard', level: G, name: 'Courtyard', at: [6, 4.5] }] })
    const s = levelSummaries(named)[0]
    expect(s.gross.area).toBeCloseTo(OUTSIDE - YARD, 9)
    expect(s.rooms.find(r => r.room.id === 'yard')!.courtyard).toBe(true)
    const q = designQuantities(named, null, [])
    expect(q.finishes.ids.sort()).toEqual(['kitchen', 'living'])
    expect(q.walls.ids).toContain('yard_0')
    // Typed as a room of another kind, its name doesn't make it one.
    const typed = house({ areas: [], rooms: [...ROOMS, { id: 'yard', level: G, name: 'Courtyard bedroom', type: 'bedroom', at: [6, 4.5] }] })
    expect(levelSummaries(typed)[0].gross.area).toBeCloseTo(OUTSIDE, 9)
    expect(designQuantities(typed, null, []).finishes.ids).toContain('yard')
  })

  it('against an outside wall, comes off the gross floor area only as far as that wall’s inside face', () => {
    // The same 4 × 3 m space, now against the south wall (x 4..8, y 0..3), with one room round it.
    const walls = [...box(G, 'g', 0, 0, 12, 10), wall('cy_w', [4, 0], [4, 3], 0.27), wall('cy_n', [4, 3], [8, 3], 0.27), wall('cy_e', [8, 3], [8, 0], 0.27)]
    const p = house({ walls, openings: [], rooms: [ROOMS[0]], areas: [{ ...LAWN, pts: [[4.3, 0.3], [7.7, 0.3], [7.7, 2.7], [4.3, 2.7]] }] })
    const s = levelSummaries(p)[0]
    expect(s.gross.area).toBeCloseTo(OUTSIDE - YARD, 9)
    // To the house side of its own three walls, and to the south wall's inside face: 4.27 × 3.0.
    expect(s.inside).toBeCloseTo(INSIDE - 4.27 * 3.0, 9)
    // The south wall is outside on both faces along it.
    expect(designQuantities(p, null, []).walls.perimeter).toBeCloseTo(PERIMETER + YARD_PERIMETER, 6)
  })

  it('can be marked by an area named a courtyard, a slab or a deck', () => {
    for (const kind of ['slab', 'deck'] as const) {
      const s = levelSummaries(house({ areas: [{ ...LAWN, kind, name: 'Rear courtyard' }] }))[0]
      expect(s.gross.area, kind).toBeCloseTo(OUTSIDE - YARD, 9)
    }
  })
})

describe('a closed space with no room that isn’t a courtyard', () => {
  const unchanged = (p: Plan) => {
    const s = levelSummaries(p)[0]
    expect(s.courtyards).toEqual([])
    expect(s.gross.area).toBeCloseTo(OUTSIDE, 9)
    expect(s.inside).toBeCloseTo(INSIDE, 9)
    const q = designQuantities(p, null, [])
    expect(q.unroomed).toMatchObject({ count: 1, area: expect.closeTo(YARD, 9) })
    expect(q.walls.perimeter).toBeCloseTo(PERIMETER, 6)
  }

  it('stays floor with nothing drawn in it', () => unchanged(house({ areas: [] })))

  it('stays floor with a plain slab or deck in it (an older split level’s floor was drawn so)', () => {
    unchanged(house({ areas: [{ ...LAWN, kind: undefined, name: 'Slab' }] }))
    unchanged(house({ areas: [{ ...LAWN, kind: 'deck', name: 'Deck' }] }))
  })

  it('stays floor with a driveway in it, whatever its name', () => unchanged(house({ areas: [{ ...LAWN, kind: 'driveway', name: 'Courtyard drive' }] })))

  it('stays floor where a room is drawn in it, lawn or not', () => {
    const p = house({ rooms: [...ROOMS, { id: 'sun', level: G, name: 'Sunroom', at: [6, 4.5] }] })
    expect(levelSummaries(p)[0].gross.area).toBeCloseTo(OUTSIDE, 9)
  })

  it('stays floor where a slab named a courtyard is a split level’s floor, until the floors move', () => {
    // A split level half a level up, built framed, its outline over the space: a slab at its floor is that floor.
    const split = { id: 'split', name: 'Split level', elevation: 1.2, height: 2.7 }
    const slab: Area = { ...LAWN, kind: undefined, name: 'Courtyard', rl: 51.2 }
    const p = house({ levels: [...house().levels, split], walls: [...house().walls, ...box('split', 's', 3, 2, 9, 7)], areas: [slab] })
    const q = designQuantities(p, null, [])
    expect(q.slabUnder.ids).toEqual(['lawn'])
    expect(levelSummaries(p)[0].courtyards).toEqual([])
    expect(levelSummaries(p)[0].gross.area).toBeCloseTo(OUTSIDE, 9)
    // Its own RL stays where it is when the floors go up 1 m: no longer the split level's floor, so the space is a courtyard.
    const up = { ...p, placement: { ...p.placement, ffl: 51 } }
    expect(designQuantities(up, null, []).slabUnder.ids).toEqual([])
    expect(levelSummaries(up)[0].gross.area).toBeCloseTo(OUTSIDE - YARD, 9)
  })
})
