// Which doors and windows the estimate counts as in an outside wall, on a made-up house that has
// everything that used to confuse it: a courtyard its walls close in, a split level standing against
// half of one wall, and an upper floor over part of the ground floor. An opening is outside where
// one side of it is out in the open on its own level, whatever the other storeys do. It isn't
// anyone's house.

import { describe, expect, it } from 'vitest'
import type { Opening, Plan, Wall } from '../model'
import { designQuantities, openingArea } from '../quantities'
import { box } from './fixtures'

const G = 'ground'
const S = 'split'
const U = 'upper'

const wall = (id: string, level: string, a: [number, number], b: [number, number], thickness: number): Wall => ({ id, level, a, b, thickness, kind: thickness >= 0.2 ? 'external' : 'internal' })

const opening = (id: string, wallId: string, kind: Opening['kind'], offset: number, width: number, height: number, sill = 0, style?: Opening['style']): Opening => ({
  id,
  wall: wallId,
  kind,
  offset,
  width,
  height,
  sill,
  flipHinge: false,
  flipSwing: false,
  ...(style ? { style } : {}),
})

/**
 * Ground floor: a 12 x 10 m box (x 0..12, y 0..10). A courtyard (x 4..8, y 3..6) is closed in by
 * outside walls and joined to the house's by two short stud walls, with a lawn drawn in it.
 * Split level: half a level up, beside the ground floor's north wall along its west half (x 0..6,
 * y 10..16). Upper floor: over the back half of the ground floor (y 5..10).
 */
function house(): Plan {
  // box() numbers its walls 0 south, 1 east, 2 north (east to west), 3 west.
  return {
    version: 1,
    levels: [
      { id: G, name: 'Ground floor', elevation: 0, height: 2.7 },
      { id: S, name: 'Split level', elevation: 1.2, height: 2.7 },
      { id: U, name: 'Upper floor', elevation: 3.0, height: 2.7 },
    ],
    walls: [
      ...box(G, 'g', 0, 0, 12, 10),
      ...box(G, 'yard', 4, 3, 8, 6),
      wall('link_s', G, [4, 3], [4, 0], 0.11),
      wall('link_n', G, [8, 6], [8, 10], 0.11),
      ...box(S, 's', 0, 10, 6, 16),
      ...box(U, 'u', 0, 5, 12, 10),
    ],
    openings: [
      // Ground floor
      opening('front', 'g_0', 'door', 2, 0.92, 2.04),
      opening('under_upper', 'g_1', 'door', 8, 0.82, 2.04),
      opening('north_slider', 'g_2', 'door', 3, 2.4, 2.1, 0, 'sliding'),
      opening('to_split', 'g_2', 'door', 9, 0.82, 2.04),
      opening('yard_slider', 'yard_0', 'door', 2, 2.4, 2.1, 0, 'sliding'),
      opening('yard_door', 'yard_1', 'door', 1.5, 0.82, 2.04),
      opening('hall', 'link_s', 'door', 1.5, 0.82, 2.04),
      // Split level: its south wall is the ground floor's north wall's west half.
      opening('split_back', 's_0', 'door', 3, 0.82, 2.04),
      opening('split_window', 's_2', 'window', 3, 1.2, 1.2, 0.9),
      // Upper floor: its north wall stands over the split level's, which rises to 3.9 m.
      opening('up_east', 'u_2', 'window', 3, 1.8, 1.2, 0.9),
      opening('up_clerestory', 'u_2', 'window', 9, 1.2, 1.2, 1.0),
    ],
    rooms: [
      { id: 'living', level: G, name: 'Living', at: [2, 5] },
      { id: 'kitchen', level: G, name: 'Kitchen', at: [10, 3] },
      { id: 'rumpus', level: S, name: 'Rumpus', at: [3, 13] },
      { id: 'bed', level: U, name: 'Bedroom', at: [6, 7.5] },
    ],
    areas: [{ id: 'lawn', level: G, name: 'Courtyard', kind: 'garden', pts: [[4.3, 3.3], [7.7, 3.3], [7.7, 5.7], [4.3, 5.7]] }],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
  }
}

describe('doors and windows in outside walls', () => {
  const q = designQuantities(house(), null, [])

  it('prices a glass slider in an outside wall as one, even where a split level stands against the rest of that wall', () => {
    // The ground floor's north wall is against the split level for its west half only: the slider
    // in its east half opens to the yard.
    expect(q.stackers!.ids).toContain('north_slider')
  })

  it('counts a door into a courtyard the walls close in as an outside door', () => {
    expect(q.stackers!.ids).toContain('yard_slider')
    expect(q.externalDoors.ids).toContain('yard_door')
  })

  it('leaves an upper floor overhead out of it', () => {
    expect(q.externalDoors.ids).toContain('under_upper')
    expect(q.externalDoors.ids).toContain('front')
  })

  it('counts a door between the ground floor and the split level as an internal door, from either side', () => {
    expect(q.internalDoors.ids).toContain('to_split')
    expect(q.internalDoors.ids).toContain('split_back')
    expect(q.internalDoors.ids).toContain('hall')
  })

  it('has exactly those as outside doors and sliders', () => {
    expect([...q.externalDoors.ids].sort()).toEqual(['front', 'under_upper', 'yard_door'])
    expect([...q.stackers!.ids].sort()).toEqual(['north_slider', 'yard_slider'])
    expect([...q.internalDoors.ids].sort()).toEqual(['hall', 'split_back', 'to_split'])
  })

  it('takes the openings in the house’s outside walls off the walls’ area, windows above a split level’s ceiling among them', () => {
    const p = house()
    const area = (id: string) => {
      const o = p.openings.find(x => x.id === id)!
      return openingArea(o, p.levels.find(l => l.id === p.walls.find(w => w.id === o.wall)!.level)!.height)
    }
    // The courtyard's walls are outside walls too (it is outside the house), so its doors come off
    // their area. The upper floor's clerestory sits above the split level's 3.9 m ceiling (its sill
    // at 4.0 m): outside.
    const out = ['front', 'under_upper', 'north_slider', 'yard_slider', 'yard_door', 'split_window', 'up_east', 'up_clerestory']
    expect(q.walls.openings).toBeCloseTo(
      out.reduce((t, id) => t + area(id), 0),
      9,
    )
  })

  it('counts a window in a wall against a split level as inside while it sits below that level’s ceiling', () => {
    const p = house()
    const low = { ...p.openings.find(o => o.id === 'up_clerestory')!, sill: 0.5 }
    const q2 = designQuantities({ ...p, openings: p.openings.map(o => (o.id === low.id ? low : o)) }, null, [])
    expect(q.walls.openings - q2.walls.openings).toBeCloseTo(1.44, 9)
  })
})
