// Bathrooms, toilets and laundries built up from their fit-out (src/costs/buildup/wetrooms.ts): a
// bathroom worked out by hand on a made-up plan, the components adding up, fixtures drawn in place of
// the default set, the finish level, the floor finishes line leaving out the floors tiled here, and
// every other line as it was.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import type { Furniture, Plan, Room } from '../../plan/model'
import { designQuantities, type DesignQuantities } from '../../plan/quantities'
import { box } from '../../plan/__tests__/fixtures'
import { parseProjectFile } from '../../share/project'
import { assumedNote, P, tiledFloors } from '../buildup/wetrooms'
import { estimate, type CostLine } from '../estimate'
import { emptyCosts, type CostsData } from '../model'
import { takeoffsFor } from '../takeoff'
import { wetroomsTakeoff, type WetroomsTakeoff } from '../takeoff/wetrooms'

const G = 'ground'

/**
 * Four made-up rooms on one level, each in its own box of 270 mm walls 2.7 m high: a bathroom
 * 3 × 2.5 m on the walls' centres (2.73 × 2.23 m inside), a laundry, a toilet and a living room.
 */
function rooms(furniture: Furniture[] = [], extra: Room[] = []): Plan {
  return {
    version: 1,
    levels: [{ id: G, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: [...box(G, 'b', 0, 0, 3, 2.5), ...box(G, 'l', 5, 0, 7.5, 2.5), ...box(G, 't', 10, 0, 11.2, 2), ...box(G, 'v', 0, 5, 6, 10)],
    openings: [],
    rooms: [
      { id: 'bath', level: G, name: 'Bathroom', at: [1.5, 1.25], type: 'bathroom' },
      { id: 'ldry', level: G, name: 'Laundry', at: [6.25, 1.25], type: 'laundry' },
      { id: 'wc', level: G, name: 'Toilet', at: [10.6, 1], type: 'toilet' },
      { id: 'live', level: G, name: 'Living', at: [3, 7.5], type: 'living' },
      ...extra,
    ],
    areas: [],
    roofs: [],
    stairs: [],
    furniture,
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
  }
}

const piece = (id: string, kind: string, at: [number, number], width: number, depth: number, opts?: Furniture['opts']): Furniture => ({ id, level: G, kind, at, rotation: 0, width, depth, height: 1, ...(opts ? { opts } : {}) })

function quantities(plan: Plan): DesignQuantities {
  const q = designQuantities(plan, null, [])
  return { ...q, takeoff: takeoffsFor(plan, q) }
}

const line = (e: ReturnType<typeof estimate>, id: string) => e.lines.find(l => l.id === id)!
const finish = (f: string): CostsData => ({ ...emptyCosts(), choices: { ...emptyCosts().choices, finish: f } })
const qtyOf = (l: CostLine, priceId: string) => l.parts!.filter(c => c.priceId === priceId).reduce((t, c) => t + c.qty, 0)

describe('the wet rooms take-off', () => {
  it('counts each room as the wet room lines do, with the wall round it and what is drawn in it', () => {
    const plan = rooms([piece('s', 'shower', [0.8, 0.8], 0.9, 0.9, { screen: 'none' }), piece('v', 'vanity-double', [2, 1.8], 1.5, 0.46), piece('far', 'toilet', [3, 7], 0.4, 0.7)])
    const q = designQuantities(plan, null, [])
    const t = wetroomsTakeoff(plan, q)!
    expect(t.rooms.map(r => [r.id, r.kind])).toEqual([
      ['bath', 'bathroom'],
      ['ldry', 'laundry'],
      ['wc', 'toilet'],
    ])
    const bath = t.rooms[0]
    expect(bath.area).toBeCloseTo(2.73 * 2.23, 9)
    expect(bath.area).toBeCloseTo(q.wet.bathroom.area, 9)
    expect(bath.perimeter).toBeCloseTo(2 * (2.73 + 2.23), 9)
    expect(bath.drawn).toBe(true)
    expect(bath.fixtures.showers).toEqual([{ width: 0.9, depth: 0.9, screen: 'none' }])
    expect(bath.fixtures.doubleVanities).toBe(1)
    // The toilet drawn in the living room is no wet room's.
    expect(t.rooms.every(r => r.fixtures.toilets === 0)).toBe(true)
    expect(t.rooms[1].drawn).toBe(false)
    expect(t.rooms.every(r => r.finished)).toBe(true)
  })

  it('is null with no bathroom, toilet or laundry', () => {
    const plan = { ...rooms(), rooms: rooms().rooms.filter(r => r.id === 'live') }
    expect(wetroomsTakeoff(plan, designQuantities(plan, null, []))).toBeNull()
  })
})

describe('a bathroom, built up', () => {
  const q = quantities(rooms())

  it('worked out by hand from the plan’s own numbers and the price list, the default set assumed', () => {
    const l = line(estimate(q, emptyCosts()), 'bathroom')
    // Inside the walls: 2.73 × 2.23 m, 9.92 m round. A 900 × 900 corner shower: 1.8 m of wall.
    const floor = 2.73 * 2.23
    const round = 9.92
    const waterproofed = floor + round * 0.15 + 1.8 * 1.8
    const walls = round * 2.1
    const materials =
      waterproofed * 1.1 * 15 + // membrane, 10% waste
      floor * 1.1 * 70 + // floor tiles, 10% waste
      floor * 25 + // screed, adhesive and grout
      walls * 1.1 * 57 + // wall tiles to 2.1 m, 10% waste
      walls * 8 + // adhesive and grout
      (700 + 250 + 350 + 1500 + 1100 + 180 + 550 + 250 + 350) // bath and mixer, shower mixer, screen, vanity and mixer, toilet, mirror, rails
    const labour = waterproofed * 48 + floor * 69 + walls * 69 + 450 + 150 // waterproofing, laying, the bath hob, fixing
    const total = materials * 1.05 + labour
    expect(total).toBeCloseTo(10853.9994, 3)
    expect(l.estimate).toBeCloseTo(total, 6)
    expect(l.qty).toBe(1)
    expect(l.from).toBe('Bathroom, 6.09 m²; a bath, a shower, a vanity and a toilet assumed: draw them to count them')
  })

  it('its components are qty × price, add up to the line, and rate × qty is the estimate', () => {
    for (const id of ['bathroom', 'laundry', 'toilet']) {
      const l = line(estimate(q, emptyCosts()), id)
      expect(l.parts!.length, id).toBeGreaterThan(3)
      for (const c of l.parts!) expect(c.amount).toBeCloseTo(c.qty * c.price, 9)
      expect(l.parts!.reduce((t, c) => t + c.amount, 0)).toBeCloseTo(l.estimate, 9)
      expect(l.rate! * l.qty).toBeCloseTo(l.estimate, 9)
      expect(l.parts!.at(-1)!.priceId).toBe(P.sundries.id)
      const mat = l.parts!.filter(c => c.kind === 'materials').reduce((t, c) => t + c.amount, 0)
      expect(l.materials).toBeCloseTo(mat, 6)
    }
  })

  it('a toilet room and a laundry: a tile skirting, no wall tiling, a laundry’s splashback and waterproofed floor', () => {
    const e = estimate(q, emptyCosts())
    const wc = line(e, 'toilet')
    const round = 2 * (0.93 + 1.73)
    expect(qtyOf(wc, P.skirtingLaying.id)).toBeCloseTo(round, 9)
    expect(qtyOf(wc, P.wallTiles.id)).toBeCloseTo(round * 0.1 * 1.1, 9)
    expect(qtyOf(wc, P.membrane.id)).toBe(0)
    expect(qtyOf(wc, P.toilet.id)).toBe(1)
    const ldry = line(e, 'laundry')
    expect(qtyOf(ldry, P.tubBench.id)).toBe(1)
    expect(qtyOf(ldry, P.wallLaying.id)).toBeCloseTo(1.2 * 0.6, 9)
    expect(qtyOf(ldry, P.membrane.id)).toBeGreaterThan(0)
    expect(ldry.from).toBe('Laundry, 4.97 m²; a laundry bench with its tub assumed: draw one to count it')
  })

  it('prices the fixtures drawn instead of the default set', () => {
    const drawn = quantities(rooms([piece('s', 'shower-1200', [0.8, 0.8], 1.2, 0.9), piece('v', 'vanity-double', [2, 1.8], 1.5, 0.46), piece('fb', 'bath-freestanding', [1.5, 1.2], 1.6, 0.8), piece('t', 'tub', [6, 1], 0.6, 0.5)]))
    const e = estimate(drawn, emptyCosts())
    const l = line(e, 'bathroom')
    expect(qtyOf(l, P.toilet.id)).toBe(0)
    expect(qtyOf(l, P.bath.id)).toBe(0)
    expect(qtyOf(l, P.freestandingBath.id)).toBe(1)
    expect(qtyOf(l, P.floorMixer.id)).toBe(1)
    expect(qtyOf(l, P.frontScreen.id)).toBe(1)
    expect(qtyOf(l, P.cornerScreen.id)).toBe(0)
    expect(qtyOf(l, P.doubleVanity.id)).toBe(1)
    expect(qtyOf(l, P.basinMixer.id)).toBe(2)
    // A shower in a recess: its back and both sides waterproofed to 1.8 m.
    expect(qtyOf(l, P.waterproofing.id)).toBeCloseTo(2.73 * 2.23 + 9.92 * 0.15 + (1.2 + 2 * 0.9) * 1.8, 9)
    expect(l.from).toBe('Bathroom, 6.09 m²')
    const ldry = line(e, 'laundry')
    expect(qtyOf(ldry, P.tub.id)).toBe(1)
    expect(qtyOf(ldry, P.tubBench.id)).toBe(0)
    expect(qtyOf(ldry, P.wallLaying.id)).toBeCloseTo(0.6 * 0.6, 9)
  })

  it('follows the finish level: fixture and tile prices scale, and the walls are tiled higher or lower', () => {
    const at = (f: string) => line(estimate(q, finish(f)), 'bathroom')
    const basic = at('basic')
    const mid = at('mid')
    const high = at('high')
    expect(basic.estimate).toBeLessThan(mid.estimate)
    expect(high.estimate).toBeGreaterThan(mid.estimate)
    expect(basic.parts!.find(c => c.priceId === P.toilet.id)!.price).toBeCloseTo(550 * 0.75, 9)
    expect(high.parts!.find(c => c.priceId === P.floorTiles.id)!.price).toBeCloseTo(70 * 1.75, 9)
    // Labour doesn't scale.
    expect(high.parts!.find(c => c.priceId === P.floorLaying.id)!.price).toBe(69)
    // Basic: 1.2 m round the room and the shower's 1.8 m of wall on to 2.1 m; high: to the ceiling.
    expect(qtyOf(basic, P.wallLaying.id)).toBeCloseTo(9.92 * 1.2 + 1.8 * 0.9, 9)
    expect(qtyOf(high, P.wallLaying.id)).toBeCloseTo(9.92 * 2.7, 9)
  })
})

describe('floor finishes leave out the floors tiled here', () => {
  it('takes the wet rooms out of its quantity and says so; the living room stays', () => {
    const plan = rooms()
    const flat = designQuantities(plan, null, [])
    const before = line(estimate(flat, emptyCosts()), 'floor-finishes')
    const after = line(estimate(quantities(plan), emptyCosts()), 'floor-finishes')
    const wet = 2.73 * 2.23 + 2.23 * 2.23 + 0.93 * 1.73
    expect(before.qty).toBeCloseTo(wet + 5.73 * 4.73, 9)
    expect(after.qty).toBeCloseTo(5.73 * 4.73, 9)
    expect(after.from).toBe('Rooms, except a garage and the 3 wet rooms tiled on their own line')
    expect(after.target!.ids).toEqual(['live'])
  })

  it('keeps a room whose line is priced flat at a rate the project changed', () => {
    const q = quantities(rooms())
    const data = { ...emptyCosts(), rates: { bathroom: 20000 } }
    const e = estimate(q, data)
    expect(line(e, 'bathroom').ownRate).toBe(true)
    expect(line(e, 'bathroom').from).toBe('Bathroom, 6.09 m²')
    expect(tiledFloors(q.takeoff!.wetrooms as WetroomsTakeoff, data).ids).toEqual(['ldry', 'wc'])
    expect(line(e, 'floor-finishes').qty).toBeCloseTo(5.73 * 4.73 + 2.73 * 2.23, 9)
  })
})

describe('nothing else moves', () => {
  const others = (e: ReturnType<typeof estimate>) =>
    e.lines
      .filter(l => !['bathroom', 'toilet', 'laundry', 'floor-finishes', 'margin', 'contingency', 'da-fee', 'lsl', 'contribution'].includes(l.id))
      .map(({ id, qty, rate, estimate, amount, materials, labour, from }) => ({ id, qty, rate, estimate, amount, materials, labour, from }))

  it('on the example house and the made-up rooms, at every finish and for both builders', () => {
    const example = parseProjectFile(exampleProjectText())
    for (const plan of [example.plan, rooms()]) {
      const flat = designQuantities(plan, null, [])
      const q = { ...flat, takeoff: { wetrooms: takeoffsFor(plan, flat).wetrooms } }
      for (const f of ['basic', 'mid', 'high'])
        for (const who of ['builder', 'owner'] as const) {
          const data = { ...finish(f), who }
          const a = estimate(flat, data)
          const b = estimate(q, data)
          expect(others(b)).toEqual(others(a))
          expect(line(b, 'bathroom').parts).toBeDefined()
        }
    }
  })

  it('a quote still replaces the line', () => {
    const q = quantities(rooms())
    const l = line(estimate(q, { ...emptyCosts(), quotes: { bathroom: { amount: 18000, from: 'A tiler', date: '2026-12-01' } } }), 'bathroom')
    expect(l.amount).toBe(18000)
    expect(l.parts).toBeDefined()
  })
})

describe('the line says what it assumed', () => {
  const room = (id: string, name: string, drawn: boolean) => ({ ...wetroomsTakeoff(rooms(), designQuantities(rooms(), null, []))!.rooms[0], id, name, drawn })
  it('in each room, in some of them, or not at all', () => {
    expect(assumedNote({ rooms: [room('a', 'Bathroom', false), room('b', 'Ensuite', false)] }, 'bathroom')).toBe('a bath, a shower, a vanity and a toilet assumed in each: draw them to count them')
    expect(assumedNote({ rooms: [room('a', 'Bathroom', true), room('b', 'Ensuite', false)] }, 'bathroom')).toBe('a bath, a shower, a vanity and a toilet assumed in Ensuite: draw them to count them')
    expect(assumedNote({ rooms: [room('a', 'Bathroom', true)] }, 'bathroom')).toBe('')
    expect(assumedNote(null, 'bathroom')).toBe('')
    expect(assumedNote({ rooms: [room('a', 'Bathroom', false)] }, 'kitchen')).toBe('')
  })
})
