// The landscaping in the estimate: a line for each kind at its own rate, its cut and fill on lines
// of their own, and its spare earth on the trucks with the rest. A design without any prices as it
// always did.

import { describe, expect, it } from 'vitest'
import { estimate } from '../../costs/estimate'
import { emptyCosts } from '../../costs/model'
import { rateInfo, type RateId } from '../../costs/rates'
import { BULKING } from '../../plan/builderDefaults'
import type { DesignQuantities } from '../../plan/quantities'
import type { LandQuantities } from '../calc'

const R = (id: RateId) => rateInfo(id).rate
const none = () => ({ count: 0, area: 0, ids: [] as string[] })
const named = () => ({ ...none(), names: [] as string[] })

function quantities(earth: DesignQuantities['earth']): DesignQuantities {
  return {
    floorArea: 100,
    ground: { level: 'g', name: 'Ground floor', area: 100, parts: [{ type: 'slab', area: 100 }] },
    upper: { area: 0, names: [] },
    slabUnder: { ...none(), names: [], areas: [] },
    finishes: none(),
    wet: { kitchen: named(), bathroom: named(), laundry: named(), toilet: named() },
    walls: { perimeter: 40, gross: 108, openings: 0, net: 108, ids: [] },
    windows: none(),
    externalDoors: none(),
    internalDoors: none(),
    garageDoors: { ...none(), sizes: [] },
    stairs: none(),
    roofs: { ...none(), first: null },
    outdoor: { slab: named(), driveway: named(), deck: named(), garden: named() },
    earth,
    retaining: { sleeper: { ...none(), length: 0, maxHeight: 0 }, block: { ...none(), length: 0, maxHeight: 0 } },
  }
}

const land = (o: Partial<LandQuantities> = {}): LandQuantities => ({
  paths: { pavers: { area: 12, count: 1, ids: ['p1'] } },
  steps: { concrete: { metres: 7.2, risers: 6, count: 1, ids: ['s1'] } },
  beds: { sleeper: { face: 4.8, count: 1, ids: ['b1'] } },
  soil: 3.2,
  fences: { colorbond: { length: 20, count: 1, ids: ['f1'] }, pool: { length: 8, count: 1, ids: ['f2'] } },
  cut: 4,
  fill: 1,
  ids: ['p1', 's1', 'b1', 'f1', 'f2'],
  ...o,
})

const line = (e: ReturnType<typeof estimate>, id: string) => e.lines.find(l => l.id === id)

describe('landscaping in the estimate', () => {
  it('prices each kind at its own rate', () => {
    const e = estimate({ ...quantities({ cut: 50, fill: 30, net: 20 }), landscape: land() }, emptyCosts())
    expect(line(e, 'path-pavers')?.estimate).toBeCloseTo(12 * R('path-pavers'))
    expect(line(e, 'steps-concrete')?.estimate).toBeCloseTo(7.2 * R('steps-concrete'))
    expect(line(e, 'steps-concrete')?.from).toBe('6 steps in 1 flight, each step’s width added up')
    expect(line(e, 'bed-sleeper')?.estimate).toBeCloseTo(4.8 * R('bed-sleeper'))
    expect(line(e, 'garden-soil')?.qty).toBeCloseTo(3.2)
    expect(line(e, 'fence-colorbond')?.estimate).toBeCloseTo(20 * R('fence-colorbond'))
    expect(line(e, 'fence-pool')?.unit).toBe('m')
    for (const id of ['path-pavers', 'steps-concrete', 'bed-sleeper', 'garden-soil', 'fence-colorbond', 'fence-pool']) expect(line(e, id)?.group, id).toBe('outside')
  })

  it('digs and fills on lines of its own, and its spare earth goes on the trucks', () => {
    const e = estimate({ ...quantities({ cut: 50, fill: 30, net: 20 }), landscape: land() }, emptyCosts())
    expect(line(e, 'land-cut')?.qty).toBeCloseTo(4)
    expect(line(e, 'land-cut')?.rateId).toBe('cut')
    expect(line(e, 'land-fill')?.qty).toBeCloseTo(1)
    expect(line(e, 'cut')?.qty).toBe(50)
    // 20 m³ spare from the house and 3 m³ from the landscaping, bulked up once dug.
    expect(line(e, 'spoil')?.qty).toBeCloseTo(23 * BULKING)
  })

  it('fill the landscaping needs that the site can’t give is brought in', () => {
    const e = estimate({ ...quantities({ cut: 30, fill: 30, net: 0 }), landscape: land({ cut: 0.5, fill: 6 }) }, emptyCosts())
    expect(line(e, 'import')?.qty).toBeCloseTo(5.5)
    expect(line(e, 'fill')?.qty).toBeCloseTo(24.5)
    // Placed from the site or brought in, all of the fill is placed: 24.5 + 6 + 5.5 = 30 + 6.
    expect(line(e, 'land-fill')?.qty).toBeCloseTo(6)
    expect(line(e, 'spoil')).toBeUndefined()
  })

  it('works with nothing else levelled', () => {
    const e = estimate({ ...quantities(null), landscape: land({ cut: 2, fill: 0 }) }, emptyCosts())
    expect(line(e, 'land-cut')?.qty).toBeCloseTo(2)
    expect(line(e, 'spoil')?.qty).toBeCloseTo(2 * BULKING)
  })

  it('a design without landscaping prices as before', () => {
    const before = estimate(quantities({ cut: 50, fill: 30, net: 20 }), emptyCosts())
    const after = estimate({ ...quantities({ cut: 50, fill: 30, net: 20 }), landscape: null }, emptyCosts())
    expect(after.lines.map(l => [l.id, l.amount])).toEqual(before.lines.map(l => [l.id, l.amount]))
    expect(before.lines.some(l => /^(land-|path-|steps-|bed-|fence-|garden-soil)/.test(l.id))).toBe(false)
  })
})
