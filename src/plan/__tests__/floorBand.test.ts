// The band of outside wall between a storey's ceiling and the floor above it (the upper floor's
// structure, 300 mm as the levels are drawn here) is cladding too, where the upper storey's face is
// flush with the one below or overhangs it: the facade runs on through. Where the upper face stands
// back over the storey below, that storey's roof is in front of it. Never under the lowest floor, nor
// against a level beside another (a split level). Checked by hand on made-up boxes. They aren't
// anyone's house.

import { describe, expect, it } from 'vitest'
import type { Level, Plan, Wall } from '../model'
import { designQuantities } from '../quantities'
import { box, partUpper } from './fixtures'

const rect = (level: string, id: string, x0: number, y0: number, x1: number, y1: number, thickness = 0.3): Wall[] => box(level, id, x0, y0, x1, y1).map(w => ({ ...w, thickness }))

const plan = (levels: Level[], walls: Wall[]): Plan => ({
  version: 1,
  levels,
  walls,
  openings: [],
  rooms: [],
  areas: [],
  roofs: [],
  stairs: [],
  furniture: [],
  placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
})

const GROUND: Level = { id: 'ground', name: 'Ground floor', elevation: 0, height: 2.7 }
const FIRST: Level = { id: 'first', name: 'First floor', elevation: 3.0, height: 2.55 }

describe('the band between storeys', () => {
  it('is on a two-storey box’s walls all round: the facade from the ground floor to the upper ceiling', () => {
    // 10 × 10 m on centreline, 300 mm walls: 10.3 m a side outside.
    const q = designQuantities(plan([GROUND, FIRST], [...rect('ground', 'g', 0, 0, 10, 10), ...rect('first', 'f', 0, 0, 10, 10)]), null, [])
    expect(q.walls.perimeter).toBeCloseTo(2 * 41.2, 6)
    // 41.2 × 2.7 + 41.2 × 2.55 was all it had; the 0.3 m between 2.7 m and 3.0 m is in it now.
    expect(q.walls.gross).toBeCloseTo(41.2 * 5.55, 6)
    expect(q.walls.masonry!.gross).toBeCloseTo(41.2 * 5.55, 6)
  })

  it('isn’t on an upper face that stands back over the storey below', () => {
    // partUpper: the upper level is over the back of the ground floor, its south face 3 m back over
    // the garage; its east, north and west faces are flush with the ground floor's (270 mm walls).
    const q = designQuantities(partUpper(), null, [])
    const ground = 2 * (12.27 + 10.27) * 2.7
    const upper = 2 * (12.27 + 7.27) * 2.55
    expect(q.walls.gross).toBeCloseTo(ground + upper + (7.27 + 12.27 + 7.27) * 0.3, 6)
  })

  it('is on an upper face that overhangs the storey below, down to the ceiling of that storey, never a split level’s', () => {
    // The first floor runs 2 m out past the ground floor's north face. A pavilion off to one side,
    // half a level up, is beside both: its ceiling (4.2 m) is not what the overhang's band goes down to,
    // and it has none of its own.
    const split: Level = { id: 'split', name: 'Pavilion', elevation: 1.5, height: 2.7 }
    const p = plan([GROUND, { ...FIRST, height: 2.7 }, split], [...rect('ground', 'g', 0, 0, 10, 10), ...rect('first', 'f', 0, 0, 10, 12), ...rect('split', 's', 20, 0, 26, 6)])
    const q = designQuantities(p, null, [])
    const ground = 41.2 * 2.7
    const first = 2 * (10.3 + 12.3) * (2.7 + 0.3)
    const pavilion = 4 * 6.3 * 2.7
    expect(q.walls.gross).toBeCloseTo(ground + first + pavilion, 6)
  })
})
