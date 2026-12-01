// The winter sun, kept: an edit that leaves the house's shape, the living areas' windows, the
// block, the day and the place as they are gets the answer it had, and that answer is the one
// working it out afresh gives. A made-up box house in Sydney on 21 June, with a wall across it.

import { beforeEach, describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { Opening, Plan, Wall } from '../../plan/model'
import { forgetSunFacts, sunFacts, workOutSunFacts, type SiteInput } from '../facts'
import type { Ground } from '../shadow'

const L0 = 'level_ground'
const wall = (id: string, a: Vec2, b: Vec2, kind: Wall['kind'] = 'external'): Wall => ({ id, level: L0, a, b, thickness: 0.2, kind })
const opening = (id: string, wallId: string, kind: Opening['kind'], offset: number): Opening => ({
  id,
  wall: wallId,
  kind,
  offset,
  width: kind === 'window' ? 2 : 0.82,
  height: kind === 'window' ? 1.2 : 2.04,
  sill: kind === 'window' ? 0.9 : 0,
  flipHinge: false,
  flipSwing: false,
})

/** A 10 × 8 m box with a wall across it at 7 m: a living room to the west, a bedroom to the east. */
const house: Plan = {
  version: 1,
  levels: [{ id: L0, name: 'Ground floor', elevation: 0, height: 2.7 }],
  walls: [wall('s', [0, 0], [10, 0]), wall('e', [10, 0], [10, 8]), wall('n', [10, 8], [0, 8]), wall('w', [0, 8], [0, 0]), wall('i', [7, 0], [7, 8], 'internal')],
  openings: [opening('win-n', 'n', 'window', 6), opening('win-w', 'w', 'window', 4)],
  rooms: [
    { id: 'liv', level: L0, name: 'Living', at: [3, 4] },
    { id: 'bed', level: L0, name: 'Bed 1', at: [8.5, 4] },
  ],
  areas: [],
  roofs: [],
  stairs: [],
  furniture: [],
  placement: { e: 0, n: 0, rotation: 0, ffl: 50.3 },
}

/** Ground falling gently to the north, so the shadows land on a slope. */
const slope: Ground = { sample: (_x, y) => 50 - y * 0.05 }
const BLOCK: Vec2[] = [
  [-6, -6],
  [16, -6],
  [16, 12],
  [-6, 12],
]
const input = (plan: Plan, patch: Partial<SiteInput> = {}): SiteInput => ({ plan, boundary: BLOCK, origin: [0, 0], ground: slope, date: { year: 2026, month: 6, day: 21 }, ...patch })

describe('the winter sun, kept between edits', () => {
  beforeEach(() => forgetSunFacts())

  it('is the answer worked out afresh', () => {
    const got = sunFacts(input(house))
    expect(got).toEqual(workOutSunFacts(input(house)))
    expect(got.empty).toBe(false)
    expect(got.over.some(o => o.area > 0)).toBe(true)
    expect(got.rooms.map(r => r.name)).toEqual(['Living'])
    expect(got.rooms[0].windows).toHaveLength(2)
  })

  it('is used again for a door, furniture, a note, a name or the project’s name', () => {
    const first = sunFacts(input(house))
    const edits: Plan[] = [
      { ...house, openings: [...house.openings, opening('door', 'i', 'door', 4)] },
      { ...house, furniture: [{ id: 'sofa', level: L0, kind: 'sofa-3', at: [3, 3], rotation: 0, width: 2.2, depth: 0.9, height: 0.8 }] },
      { ...house, notes: [{ id: 'n1', level: L0, at: [2, 2], text: 'Bookshelf' }] },
      { ...house, rooms: house.rooms.map(r => (r.id === 'bed' ? { ...r, name: 'Guest' } : r)) },
      { ...house, name: 'Box house' },
    ]
    for (const plan of edits) {
      const got = sunFacts(input(plan))
      expect(got.over).toBe(first.over)
      expect(got.rooms).toBe(first.rooms)
      expect(got).toEqual(workOutSunFacts(input(plan)))
    }
  })

  it('renaming the living room keeps its hours and takes its new name', () => {
    const first = sunFacts(input(house))
    const plan = { ...house, rooms: house.rooms.map(r => (r.id === 'liv' ? { ...r, name: 'Family room' } : r)) }
    const got = sunFacts(input(plan))
    expect(got.over).toBe(first.over)
    expect(got.rooms[0].name).toBe('Family room')
    expect(got).toEqual(workOutSunFacts(input(plan)))
  })

  it('is worked out again when the house, a living room’s window, the block, the day, the place or the ground changes', () => {
    const first = sunFacts(input(house))
    const changes: SiteInput[] = [
      input({ ...house, placement: { ...house.placement, ffl: 50.8 } }),
      input({ ...house, walls: house.walls.map(w => (w.id === 'i' ? { ...w, a: [6, 0] as Vec2, b: [6, 8] as Vec2 } : w)) }),
      input({ ...house, openings: [...house.openings, opening('win-s', 's', 'window', 3)] }),
      input({ ...house, openings: house.openings.map(o => (o.id === 'win-w' ? { ...o, width: 1.5 } : o)) }),
      input({ ...house, rooms: house.rooms.map(r => (r.id === 'bed' ? { ...r, living: true } : r)) }),
      input(house, { boundary: BLOCK.map(([x, y]) => [x, y - 2] as Vec2) }),
      input(house, { date: { year: 2026, month: 7, day: 21 } }),
      input({ ...house, location: { lat: -28.6, lon: 153.6, trueNorth: 10 } }),
      input(house, { ground: { sample: (_x, y) => 50 - y * 0.05 } }),
    ]
    for (const s of changes) {
      const got = sunFacts(s)
      expect(got.over).not.toBe(first.over)
      expect(got).toEqual(workOutSunFacts(s))
    }
  })
})
