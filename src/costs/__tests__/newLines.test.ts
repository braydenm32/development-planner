// The lines added and changed in the December 2026 review of the estimate, worked by hand on
// made-up houses: stairs priced by the height they climb (each at least 0.75 m), the step between
// split levels built on the ground, balustrades on high decks, design and drafting, and trees
// marked for removal. And a project that had changed the old per-stair rate, carried over.

import { describe, expect, it } from 'vitest'
import { Heightfield } from '../../lib/terrain'
import type { Area, Plan, Wall } from '../../plan/model'
import { designQuantities, type DesignQuantities } from '../../plan/quantities'
import { box, splitLevels } from '../../plan/__tests__/fixtures'
import { estimate, NO_SITE_WORKS, siteWorksOf, type CostLine, type Estimate } from '../estimate'
import { emptyCosts, normalizeCosts } from '../model'
import { NOT_COUNTED } from '../rates'

const line = (e: Estimate, id: string): CostLine => {
  const l = e.lines.find(x => x.id === id)
  if (!l) throw new Error(`no line ${id}`)
  return l
}
const has = (e: Estimate, id: string) => e.lines.some(l => l.id === id)

describe('stairs, by the height they climb', () => {
  const withStairs = (rises: number[]): Plan => {
    const p = splitLevels()
    return { ...p, stairs: rises.map((rise, i) => ({ ...p.stairs[0], id: `s${i}`, rise })) }
  }

  it('are $4,000 a metre climbed: the split level’s 1.2 m stair is $4,800, and a 3 m flight still $12,000', () => {
    const e = estimate(designQuantities(splitLevels(), null, []), emptyCosts())
    // 1.2 m × $4,000 = $4,800.
    expect(line(e, 'stairs')).toMatchObject({ rateId: 'stairs-rise', unit: 'm', qty: 1.2, rate: 4000, estimate: 4800, amount: 4800, label: 'Stair', from: '1 stair, climbing 1.20 m' })
    const full = estimate(designQuantities(withStairs([3]), null, []), emptyCosts())
    expect(line(full, 'stairs').amount).toBe(12000)
  })

  it('count each stair as at least 0.75 m, and say so', () => {
    // 0.5 m counts as 0.75 m: $3,000, the least a stair costs.
    const one = estimate(designQuantities(withStairs([0.5]), null, []), emptyCosts())
    expect(line(one, 'stairs')).toMatchObject({ qty: 0.75, amount: 3000, from: '1 stair, climbing 0.50 m; counted as 0.75 m, the least a stair is priced at' })
    // 2.8 m and 0.4 m: 2.8 + 0.75 = 3.55 m, $14,200.
    const two = estimate(designQuantities(withStairs([2.8, 0.4]), null, []), emptyCosts())
    const l = line(two, 'stairs')
    expect(l.qty).toBeCloseTo(3.55, 9)
    expect(l.amount).toBeCloseTo(14200, 6)
    expect(l.qty * l.rate!).toBeCloseTo(l.amount, 6)
    expect(l.from).toBe('2 stairs, climbing 3.20 m; one under 0.75 m counted as 0.75 m, the least a stair is priced at')
  })

  it('price a stair with no rise to read as its level’s height, and older quantities as full flights', () => {
    const q = designQuantities(withStairs([Number.NaN]), null, [])
    // The lower level is 2.7 m high.
    expect(q.stairs.rises).toEqual([2.7])
    const old: DesignQuantities = { ...q, stairs: { count: 2, area: 0, ids: ['a', 'b'] } }
    expect(line(estimate(old, emptyCosts()), 'stairs').qty).toBe(6)
  })

  it('keep a quote already on the stairs line', () => {
    const quotes = { stairs: { amount: 31000, from: 'A stair maker', date: '2026-12-01' } }
    const l = line(estimate(designQuantities(splitLevels(), null, []), { ...emptyCosts(), quotes }), 'stairs')
    expect(l.amount).toBe(31000)
    expect(l.estimate).toBe(4800)
  })
})

describe('a project that had changed the old per-stair rate', () => {
  it('has it carried over per metre climbed, a third of it to the nearest $50', () => {
    // $15,000 a stair: $5,000 a metre. $13,000: 4,333.33, so $4,350.
    expect(normalizeCosts({ version: 1, rates: { stairs: 15000 } }).rates).toEqual({ 'stairs-rise': 5000 })
    expect(normalizeCosts({ version: 1, rates: { stairs: 13000, cut: 60 } }).rates).toEqual({ cut: 60, 'stairs-rise': 4350 })
    // One saved since keeps its own rate per metre, and is read again the same.
    const now = normalizeCosts({ version: 1, rates: { 'stairs-rise': 4200 } })
    expect(now.rates).toEqual({ 'stairs-rise': 4200 })
    expect(normalizeCosts(JSON.parse(JSON.stringify(now)))).toEqual(now)
    // Priced: the split level's 1.2 m stair at $5,000 a metre is $6,000, not $18,000.
    const e = estimate(designQuantities(splitLevels(), null, []), normalizeCosts({ version: 1, rates: { stairs: 15000 } }))
    expect(line(e, 'stairs').amount).toBe(6000)
  })
})

describe('the step between split levels', () => {
  // The made-up split level: the middle level (a slab poured on the ground) stands 1.2 m above the
  // lower one beside it, their outlines sharing the middle one's 8.27 m south side (8 m between
  // centrelines plus a 270 mm wall). The top level is framed, over the lower one.
  const face = 8.27 * 1.2

  it('prices the shared length times the step, once for the pair, as a block retaining wall', () => {
    const q = designQuantities(splitLevels(), null, [])
    expect(q.stepWalls!.count).toBe(1)
    expect(q.stepWalls!.length).toBeCloseTo(8.27, 1)
    expect(q.stepWalls!.face).toBeCloseTo(face, 1)
    expect(q.stepWalls!.ids).toEqual(['mid_0'])
    const e = estimate(q, emptyCosts())
    const l = line(e, 'step-wall')
    expect(l).toMatchObject({ group: 'floor', rateId: 'step-wall', unit: 'm² face', rate: 650, target: { kind: 'walls', ids: ['mid_0'] }, at: 'design/floors' })
    expect(l.amount).toBeCloseTo(q.stepWalls!.face * 650, 6)
    expect(l.from).toBe('Between the Lower level and Middle level, 8.3 m long, 1.20 m step')
  })

  it('counts a level given a slab of its own the same way', () => {
    const p = splitLevels()
    const typed: Plan = { ...p, areas: [], levels: p.levels.map(l => (l.id === 'level_mid' ? { ...l, floorType: 'slab' } : l)) }
    expect(designQuantities(typed, null, []).stepWalls!.face).toBeCloseTo(face, 1)
  })

  it('leaves out a framed level, a step under 0.2 m, and a step a retaining wall is drawn along', () => {
    const p = splitLevels()
    // No slab under the middle level: it's framed, and the wall under it is part of its frame.
    expect(designQuantities({ ...p, areas: [] }, null, []).stepWalls).toBeNull()
    // 150 mm apart.
    const low = { ...p, levels: p.levels.map(l => (l.id === 'level_mid' ? { ...l, elevation: 0.15 } : l)) }
    expect(designQuantities(low, null, []).stepWalls).toBeNull()
    expect(has(estimate(designQuantities(low, null, []), emptyCosts()), 'step-wall')).toBe(false)
    // A block retaining wall drawn along the whole step: priced as that wall, not twice.
    const rw: Wall = { id: 'rw', level: 'level_low', a: [-0.3, 6], b: [8.3, 6], thickness: 0.2, kind: 'retaining' }
    expect(designQuantities({ ...p, walls: [...p.walls, rw] }, null, []).stepWalls).toBeNull()
    // Along half of it: the rest is still priced.
    const half: Wall = { ...rw, b: [4, 6] }
    const left = designQuantities({ ...p, walls: [...p.walls, half] }, null, []).stepWalls!
    expect(left.length).toBeGreaterThan(3)
    expect(left.length).toBeLessThan(4.5)
  })

  it('needs a slab on the ground on at least one side: none between two pier floors, one between piers and a slab', () => {
    const p = splitLevels()
    const typed = (low: 'piers' | 'slab', mid: 'piers' | 'slab'): Plan => ({
      ...p,
      areas: [],
      levels: p.levels.map(l => (l.id === 'level_low' ? { ...l, floorType: low } : l.id === 'level_mid' ? { ...l, floorType: mid } : l)),
    })
    // Under piers the ground is left natural: nothing holds either floor up.
    expect(designQuantities(typed('piers', 'piers'), null, []).stepWalls).toBeNull()
    expect(has(estimate(designQuantities(typed('piers', 'piers'), null, []), emptyCosts()), 'step-wall')).toBe(false)
    // The higher level a slab, the lower on piers, and the other way round: 8.27 m × 1.2 m either way.
    expect(designQuantities(typed('piers', 'slab'), null, []).stepWalls!.face).toBeCloseTo(face, 1)
    expect(designQuantities(typed('slab', 'piers'), null, []).stepWalls!.face).toBeCloseTo(face, 1)
  })

  it('isn’t there on a house all on one level', () => {
    expect(designQuantities(oneLevel([]), null, []).stepWalls).toBeNull()
  })
})

/** A made-up 10 × 8 m house on one slab, with decks; flat ground at RL 80 round it, the floor at 80.3. */
function oneLevel(areas: Area[]): Plan {
  return {
    version: 1,
    levels: [{ id: 'g', name: 'Ground floor', elevation: 0, height: 2.7, floorType: 'slab' }],
    walls: box('g', 'h', 0, 0, 10, 8),
    openings: [],
    rooms: [{ id: 'r', level: 'g', name: 'Living', at: [5, 4] }],
    areas,
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 80.3 },
  }
}
const flat = { grid: new Heightfield(-100, -100, 5, 81, 81, new Float32Array(81 * 81).fill(80)), origin: [0, 0] as [number, number] }
const deck = (id: string, pts: [number, number][], rl: number): Area => ({ id, level: 'g', name: id === 'd1' ? 'Back deck' : 'Side deck', pts, kind: 'deck', rl })

describe('balustrades on decks', () => {
  it('run along the edges more than 1 m above the finished ground, not those against the house', () => {
    // Out in the yard, 2 m up: all of its 4 × 3 m edge, 14 m.
    const yard = deck('d1', [[14, 0], [18, 0], [18, 3], [14, 3]], 82)
    // Against the house's east side (its outline is 135 mm past the wall's centreline), 1.5 m up:
    // the three edges away from the house, 3 + 4 + 3 = 10 m.
    const side = deck('d2', [[10.135, 1], [13.135, 1], [13.135, 5], [10.135, 5]], 81.5)
    const q = designQuantities(oneLevel([yard, side]), null, [], null, flat)
    expect(q.balustrades!.count).toBe(2)
    expect(q.balustrades!.length).toBeCloseTo(24, 6)
    expect(q.balustrades!.names).toEqual(['Back deck', 'Side deck'])
    const e = estimate(q, emptyCosts())
    expect(line(e, 'balustrade')).toMatchObject({ group: 'outside', rateId: 'balustrade', unit: 'm', rate: 450, label: 'Balustrades on the decks', target: { kind: 'areas', ids: ['d1', 'd2'] } })
    expect(line(e, 'balustrade').amount).toBeCloseTo(24 * 450, 6)
  })

  it('aren’t needed on a deck 1 m or less above the ground, or counted with no ground to measure against', () => {
    const low = deck('d1', [[14, 0], [18, 0], [18, 3], [14, 3]], 80.9)
    const q = designQuantities(oneLevel([low]), null, [], null, flat)
    expect(q.balustrades!.count).toBe(0)
    expect(has(estimate(q, emptyCosts()), 'balustrade')).toBe(false)
    const high = deck('d1', [[14, 0], [18, 0], [18, 3], [14, 3]], 82)
    expect(designQuantities(oneLevel([high]), null, []).balustrades).toBeNull()
  })

  it('leave balconies and voids among what isn’t counted yet', () => {
    expect(NOT_COUNTED.join(', ')).toContain('balconies')
    expect(NOT_COUNTED.join(', ')).not.toContain('decks')
  })
})

describe('design and drafting', () => {
  it('is an allowance of $20,000 in the fees, with no builder’s margin on it', () => {
    const q = designQuantities(oneLevel([]), null, [])
    const e = estimate(q, emptyCosts())
    expect(line(e, 'design')).toMatchObject({ group: 'fees', amount: 20000, qty: 1, unit: 'item' })
    // Taking it out takes $20,000 off the subtotal, and nothing off the margin (fees have none).
    const without = estimate(q, { ...emptyCosts(), quotes: { design: { amount: 0, from: 'Drawn myself', date: '2026-12-02' } } })
    expect(e.subtotal - without.subtotal).toBeCloseTo(20000, 6)
    expect(e.margin.amount).toBeCloseTo(without.margin.amount, 6)
  })
})

describe('trees marked for removal', () => {
  const features = [
    { id: 't1', type: 'tree', remove: true },
    { id: 't2', type: 'tree', remove: false },
    { id: 't3', type: 'tree', remove: true },
    { id: 'b1', type: 'building', remove: true },
    { id: 't4', type: 'tree' },
  ]

  it('are counted from the site features: trees only, and only those marked', () => {
    expect(siteWorksOf(features)).toEqual({ trees: { count: 2, ids: ['t1', 't3'] } })
    expect(siteWorksOf([])).toBe(NO_SITE_WORKS)
  })

  it('cost $2,500 each in site works, and aren’t a line with none marked', () => {
    const q = designQuantities(oneLevel([]), null, [])
    const e = estimate(q, emptyCosts(), undefined, siteWorksOf(features))
    expect(line(e, 'tree-removal')).toMatchObject({ group: 'site', qty: 2, rate: 2500, amount: 5000, label: 'Trees removed', from: '2 trees marked for removal in Site › Existing features', at: 'site/features' })
    expect(has(estimate(q, emptyCosts()), 'tree-removal')).toBe(false)
    // One more line to quote.
    expect(e.quotable).toBe(estimate(q, emptyCosts()).quotable + 1)
  })
})
