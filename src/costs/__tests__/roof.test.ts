// The roof, built up from what it is made of (src/costs/buildup/roof.ts): its edges measured on the
// slope for a hip roof, a gable roof, an L-shaped roof and a lean-to worked out by hand, a line worked
// out by hand on a made-up house, and every other line left exactly as it was. Made-up houses only.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import type { Plan, Roof } from '../../plan/model'
import { designQuantities, type DesignQuantities } from '../../plan/quantities'
import { box } from '../../plan/__tests__/fixtures'
import { roofGeometry } from '../../plan/roof'
import { parseProjectFile } from '../../share/project'
import { tradeOf } from '../buildup'
import { P } from '../buildup/roof'
import { estimate, type CostLine } from '../estimate'
import { emptyCosts, type CostsData } from '../model'
import { takeoffsFor } from '../takeoff'
import { roofEdges, type RoofTakeoff } from '../takeoff/roof'

const G = 'ground'
const deg = (d: number) => (d * Math.PI) / 180

const roof = (o: Partial<Roof> & Pick<Roof, 'pts' | 'type'>): Roof => ({ id: 'r', level: G, pitch: 22.5, overhang: 0.5, gables: o.pts.map(() => false), lowEdge: 0, ...o })
const rect = (w: number, d: number): Roof['pts'] => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d],
]
const edgesOf = (r: Roof) => roofEdges(r, roofGeometry(r))

/** A 10 x 8 m box of outside walls, 2.7 m high, with a roof on it. */
function house(r: Roof): Plan {
  return {
    version: 1,
    levels: [{ id: G, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: box(G, 'w', 0, 0, 10, 8),
    openings: [],
    rooms: [{ id: 'room', level: G, name: 'Living', at: [5, 4] }],
    areas: [],
    roofs: [r],
    stairs: [],
    furniture: [],
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
  }
}

function quantities(plan: Plan): DesignQuantities {
  const q = designQuantities(plan, null, [])
  return { ...q, takeoff: takeoffsFor(plan, q) }
}

const line = (e: ReturnType<typeof estimate>, id: string) => e.lines.find(l => l.id === id)!
const roofing = (choice: string): CostsData => ({ ...emptyCosts(), choices: { ...emptyCosts().choices, roof: choice } })
const amountOf = (l: CostLine, priceId: string) => l.parts!.filter(c => c.priceId === priceId).reduce((t, c) => t + c.amount, 0)

describe('the roof’s edges, measured on the slope', () => {
  const pitch = 22.5
  const tan = Math.tan(deg(pitch))

  it('a hip roof on a 10 x 8 m box, worked by hand', () => {
    // With a 0.5 m overhang the roof is 11 x 9 m: hips rise from each corner 4.5 m in each way to a
    // 2 m ridge, so each hip is 4.5√2 m across the plan and climbs 4.5 tan(pitch).
    const e = edgesOf(roof({ pts: rect(10, 8), type: 'hip', pitch }))
    const hip = Math.hypot(4.5 * Math.SQRT2, 4.5 * tan)
    expect(e.eaves).toBeCloseTo(2 * (11 + 9), 9)
    expect(e.ridges).toBeCloseTo(2, 9)
    expect(e.hips).toBeCloseTo(4 * hip, 9)
    expect(hip).toBeCloseTo(6.6313, 4)
    expect(e.valleys).toBe(0)
    expect(e.barges).toBe(0)
    expect(e.flashings).toBe(0)
  })

  it('a gable roof on the same box, its short ends gabled', () => {
    // Ridge the roof's full 11 m; four rakes, each 4.5 m across the plan at the pitch; eaves along the long sides.
    const e = edgesOf(roof({ pts: rect(10, 8), type: 'gable', pitch, gables: [false, true, false, true] }))
    expect(e.ridges).toBeCloseTo(11, 9)
    expect(e.barges).toBeCloseTo((4 * 4.5) / Math.cos(deg(pitch)), 9)
    expect(e.eaves).toBeCloseTo(2 * 11, 9)
    expect(e.hips + e.valleys + e.flashings).toBe(0)
  })

  it('an L-shaped hip roof has a valley, and its creases are the ones the plan draws', () => {
    // Two 4 m wings (5 m with the overhang) meet at a right angle: the valley runs from the inside
    // corner 2.5 m each way to where the ridges meet.
    const r = roof({
      pts: [
        [0, 0],
        [10, 0],
        [10, 4],
        [4, 4],
        [4, 10],
        [0, 10],
      ],
      type: 'hip',
      pitch,
    })
    const g = roofGeometry(r)
    const e = roofEdges(r, g)
    expect(e.valleys).toBeCloseTo(Math.hypot(2.5 * Math.SQRT2, 2.5 * tan), 9)
    // Seen from above, the ridges, hips and valleys are just the lines the roof plan draws.
    const drawn = g.lines.reduce((t, [a, b]) => t + Math.hypot(b[0] - a[0], b[1] - a[1]), 0)
    const flat = e.ridges + (e.hips + e.valleys) * Math.cos(Math.atan(tan / Math.SQRT2))
    expect(flat).toBeCloseTo(drawn, 6)
    // An L's outline runs as far as the 11 x 11 m square round it.
    expect(e.eaves).toBeCloseTo(2 * (11 + 11), 9)
  })

  it('a lean-to against a storey: gutter on the low side, flashed where it meets the wall, barges up the sides', () => {
    const r = roof({ pts: rect(6, 3), type: 'skillion', pitch: 10, lowEdge: 0, sides: ['eaves', 'eaves', 'wall', 'eaves'] })
    const e = edgesOf(r)
    // 0.5 m past each end and the low side, none at the wall: 7 m long, 3.5 m up the fall.
    expect(e.eaves).toBeCloseTo(7, 9)
    expect(e.flashings).toBeCloseTo(7, 9)
    expect(e.barges).toBeCloseTo((2 * 3.5) / Math.cos(deg(10)), 9)
    expect(e.ridges + e.hips + e.valleys).toBe(0)
  })

  it('a flat roof with no fall drains all round', () => {
    const e = edgesOf(roof({ pts: rect(6, 4), type: 'flat', overhang: 0.3 }))
    expect(e.eaves).toBeCloseTo(2 * (6.6 + 4.6), 9)
    expect(e.barges + e.ridges + e.hips + e.valleys + e.flashings).toBe(0)
  })

  it('a Dutch gable: hips to the gablets, a barge up each gablet and a flashing at its foot', () => {
    const e = edgesOf(roof({ pts: rect(10, 8), type: 'dutch', pitch, gables: [false, true, false, true] }))
    expect(e.eaves).toBeCloseTo(40, 9)
    expect(e.hips).toBeGreaterThan(0)
    expect(e.barges).toBeGreaterThan(0)
    expect(e.flashings).toBeGreaterThan(0)
    expect(e.valleys).toBe(0)
  })
})

describe('the roof, built up', () => {
  const plan = house(roof({ pts: rect(10, 8), type: 'hip', pitch: 22.5 }))
  const q = quantities(plan)
  const t = q.takeoff!.roof as RoofTakeoff

  it('counts what the roofing line counts, so its quantity is as before', () => {
    const flat = estimate(designQuantities(plan, null, []), emptyCosts())
    const built = estimate(q, emptyCosts())
    expect(line(built, 'roof').qty).toBe(line(flat, 'roof').qty)
    expect(t.area).toBe(q.roofs.area)
    expect(tradeOf('roof-terracotta')?.id).toBe('roof')
    // 40 m of eaves takes four downpipes, each 2.7 m from the eaves to the floor.
    expect(t.downpipes).toBe(4)
    expect(t.downpipeLength).toBeCloseTo(4 * 2.7, 9)
  })

  it('Colorbond on a hip roof, worked out by hand from the plan’s own numbers and the price list', () => {
    const l = line(estimate(q, emptyCosts()), 'roof')
    const a = q.roofs.area
    const capped = 2 + 4 * Math.hypot(4.5 * Math.SQRT2, 4.5 * Math.tan(deg(22.5)))
    const byHand = {
      sheets: a * 1.1 * 25,
      battens: (a / 0.9) * 1.05 * 3.9,
      blanket: a * 1.1 * 10,
      screws: a * 2,
      capping: capped * 1.1 * 18,
      gutters: 40 * 1.05 * 24,
      downpipes: 10.8 * 15,
    }
    const labour = { roofer: a * 50, gutters: 40 * 30, downpipes: 10.8 * 45 }
    const materials = Object.values(byHand).reduce((x, y) => x + y, 0)
    const total = materials + Object.values(labour).reduce((x, y) => x + y, 0) + materials * 0.05
    expect(l.estimate).toBeCloseTo(total, 6)
    expect(amountOf(l, P.ridgeCapping.id)).toBeCloseTo(byHand.capping, 6)
    // Pinned, worked on paper: 107.2 m² of roof (11 x 9 m at 22.5°), 26.5 m of hips and a 2 m ridge,
    // 40 m of gutter and four downpipes come to $13,938, about $130 a m².
    expect(a).toBe(107.2)
    expect(Math.round(l.estimate)).toBe(13938)
    expect(l.rate! * l.qty).toBeCloseTo(l.estimate, 9)
    for (const c of l.parts!) expect(c.amount).toBeCloseTo(c.qty * c.price, 9)
    expect(l.parts!.reduce((x, c) => x + c.amount, 0)).toBeCloseTo(l.estimate, 9)
    // No valleys, barges or walls: nothing in them.
    expect(l.parts!.map(c => c.priceId)).not.toContain(P.valleyGutter.id)
    expect(l.parts!.map(c => c.priceId)).not.toContain(P.flashing.id)
    expect(l.parts!.find(c => c.priceId === P.sheets.id)!.label).toContain('with 10% waste')
    expect(l.parts!.at(-1)!.label).toBe('Fixings and sundries, 5% of the materials')
  })

  it('tiles: counted by the m², on battens at a tile’s spacing, with sarking, capping tiles bedded and pointed', () => {
    for (const [choice, tile, each, price] of [
      ['concrete-tile', P.concreteTiles.id, 11, 2.5],
      ['terracotta', P.terracottaTiles.id, 13, 5],
    ] as const) {
      const l = line(estimate(q, roofing(choice)), 'roof')
      const ids = l.parts!.map(c => c.priceId)
      expect(ids).toEqual(expect.arrayContaining([tile, P.sarking.id, P.tiler.id, P.pointing.id, P.battens.id, P.gutters.id]))
      expect(ids).not.toContain(P.sheets.id)
      expect(amountOf(l, tile)).toBeCloseTo(q.roofs.area * each * 1.05 * price, 6)
      expect(amountOf(l, P.battens.id)).toBeCloseTo((q.roofs.area / 0.33) * 1.05 * 3.9, 6)
      expect(amountOf(l, P.pointing.id)).toBeCloseTo((t.ridges + t.hips + t.barges) * 35, 6)
    }
  })

  it('splits materials and labour from its components, for an owner-builder', () => {
    const l = line(estimate(q, { ...emptyCosts(), who: 'owner' }), 'roof')
    const labour = l.parts!.filter(c => c.kind === 'labour').reduce((x, c) => x + c.amount, 0)
    expect(l.labour).toBeCloseTo(labour, 6)
    expect(l.materials).toBeCloseTo(l.estimate - labour, 6)
  })

  it('a flat rate the project changed keeps the line flat; a quote replaces it', () => {
    const own = line(estimate(q, { ...emptyCosts(), rates: { 'roof-colorbond': 100 } }), 'roof')
    expect(own.parts).toBeUndefined()
    expect(own.ownRate).toBe(true)
    expect(own.estimate).toBeCloseTo(100 * own.qty, 9)
    const quoted = line(estimate(q, { ...emptyCosts(), quotes: { roof: { amount: 15000, from: 'A roofer', date: '2026-12-01' } } }), 'roof')
    expect(quoted.amount).toBe(15000)
  })

  it('a price changed for the project moves only what uses it', () => {
    const before = line(estimate(q, emptyCosts()), 'roof')
    const after = line(estimate(q, { ...emptyCosts(), prices: { [P.roofer.id]: 60 } }), 'roof')
    expect(after.estimate - before.estimate).toBeCloseTo(q.roofs.area * 10, 6)
  })
})

describe('nothing else moves', () => {
  const others = (e: ReturnType<typeof estimate>) =>
    e.lines.filter(l => l.id !== 'roof' && !['margin', 'contingency', 'da-fee', 'lsl', 'contribution'].includes(l.id)).map(({ id, qty, rate, estimate, amount, materials, labour }) => ({ id, qty, rate, estimate, amount, materials, labour }))

  it('on the example house and a box, for every roof choice and builder', () => {
    const example = parseProjectFile(exampleProjectText())
    for (const plan of [example.plan, house(roof({ pts: rect(10, 8), type: 'gable', gables: [false, true, false, true] }))]) {
      const flat = designQuantities(plan, null, [])
      const q = { ...flat, takeoff: { roof: takeoffsFor(plan, flat).roof } }
      for (const choice of ['colorbond', 'concrete-tile', 'terracotta'])
        for (const who of ['builder', 'owner'] as const) {
          const data = { ...roofing(choice), who }
          const b = estimate(q, data)
          expect(others(b)).toEqual(others(estimate(flat, data)))
          expect(line(b, 'roof').parts).toBeDefined()
        }
    }
  })

  it('a plan with no roof has nothing to count', () => {
    const plan = { ...house(roof({ pts: rect(10, 8), type: 'hip' })), roofs: [] }
    expect(takeoffsFor(plan, designQuantities(plan, null, [])).roof).toBeNull()
  })
})
