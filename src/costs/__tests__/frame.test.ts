// Wall frames and roof trusses built up from what they are made of (src/costs/buildup/frame.ts):
// a made-up house worked out by hand, steel at steel prices, walls drawn as masonry with no frame,
// a storey with no roof of its own, old choices winning, and every other line left as it was.
// Made-up houses only.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import type { Plan, Roof } from '../../plan/model'
import { designQuantities, type DesignQuantities } from '../../plan/quantities'
import { box } from '../../plan/__tests__/fixtures'
import { parseProjectFile } from '../../share/project'
import { P } from '../buildup/frame'
import { estimate, type CostLine } from '../estimate'
import { emptyCosts, type CostsData } from '../model'
import { takeoffsFor } from '../takeoff'
import { frameTakeoff, type FrameTakeoff } from '../takeoff/frame'

const G = 'ground'
const U = 'upper'

const hip = (id: string, level: string, x0: number, y0: number, x1: number, y1: number): Roof => ({
  id,
  level,
  pts: [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ],
  type: 'hip',
  pitch: 22.5,
  overhang: 0.6,
  gables: [false, false, false, false],
  lowEdge: 0,
})

/**
 * A 10 x 8 m box (wall centrelines) of 270 mm outside walls, 2.7 m high, with one inside wall
 * across it, a 1.8 m window, a 0.92 m door, a 2.7 m sliding door and a 4.8 m garage door, under a
 * hip roof with a 600 mm overhang on the walls' outside face. `south` sets the south wall's thickness.
 */
function house(south = 0.27): Plan {
  const walls = box(G, 'w', 0, 0, 10, 8).map(w => ({ ...w, thickness: w.id === 'w_0' ? south : 0.27 }))
  const o = (id: string, wall: string, kind: 'window' | 'door' | 'garage', width: number, height: number, sill = 0) => ({ id, wall, kind, offset: 4, width, height, sill, flipHinge: false, flipSwing: false })
  return {
    version: 1,
    levels: [{ id: G, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: [...walls, { id: 'in', level: G, a: [5, 0], b: [5, 8], thickness: 0.09, kind: 'internal' }],
    openings: [o('win', 'w_0', 'window', 1.8, 1.2, 0.9), o('door', 'w_2', 'door', 0.92, 2.04), o('slide', 'w_1', 'door', 2.7, 2.1), o('garage', 'w_3', 'garage', 4.8, 2.1)],
    rooms: [
      { id: 'r1', level: G, name: 'Living', at: [2.5, 4] },
      { id: 'r2', level: G, name: 'Garage', at: [7.5, 4] },
    ],
    areas: [],
    roofs: [hip('roof', G, -0.135, -0.135, 10.135, 8.135)],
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
const choose = (c: Partial<CostsData['choices']>): CostsData => ({ ...emptyCosts(), choices: { ...emptyCosts().choices, ...c } })
const amountOf = (l: CostLine, priceId: string) => l.parts!.filter(c => c.priceId === priceId).reduce((t, c) => t + c.amount, 0)

describe('wall frames and roof trusses, built up', () => {
  const plan = house()
  const q = quantities(plan)
  const t = q.takeoff!.frame as FrameTakeoff

  it('counts the walls drawn, the roof on plan, its eaves and the openings by width', () => {
    // Outside walls 36 m of centreline, the inside wall 8 m, both 2.7 m high.
    expect(t.walls.outside).toBeCloseTo(36 * 2.7, 9)
    expect(t.walls.inside).toBeCloseTo(8 * 2.7, 9)
    expect(t.walls.masonry).toBe(0)
    // The roof covers 10.27 x 8.27 m on plan; its eaves run round 11.47 x 9.47 m.
    expect(t.roof).toEqual({ count: 1, plan: expect.closeTo(10.27 * 8.27, 9) })
    expect(t.eaves.length).toBeCloseTo(2 * (11.47 + 9.47), 6)
    expect(t.eaves.area).toBeCloseTo(11.47 * 9.47 - 10.27 * 8.27, 6)
    // 0.92 m, 1.8 m and 2.7 m: one in each band; the garage door takes a beam 5.1 m long.
    expect(t.lintels).toEqual({ bands: [1, 1, 1], beams: { count: 1, length: expect.closeTo(5.1, 9) } })
  })

  it('timber, worked out by hand from the plan’s own numbers and the price list', () => {
    const l = line(estimate(q, emptyCosts()), 'frame')
    const walls = 36 * 2.7 + 8 * 2.7
    const roof = 10.27 * 8.27
    const eaves = 2 * (11.47 + 9.47)
    const lining = 11.47 * 9.47 - roof
    const materials = walls * 48 + walls * 1.05 * 6 + (45 + 110 + 190) + 5.1 * 130 + roof * 42 + roof * 1.1 * 5 + eaves * 1.05 * 22 + lining * 1.1 * 14
    const labour = walls * 28 + walls * 4 + 250 + roof * 24 + roof * 6 + eaves * 18 + lining * 45
    expect(l.estimate).toBeCloseTo(materials * 1.06 + labour, 6)
    expect(amountOf(l, P.wallFrames.id)).toBeCloseTo(walls * 48, 6)
    expect(amountOf(l, P.trusses.id)).toBeCloseTo(roof * 42, 6)
    // Pinned, worked on paper: 118.8 m² of wall frame and 84.93 m² of roof on plan come to $22,014.
    expect(Math.round(l.estimate)).toBe(22014)
    // The line's quantity stays the floor area; its rate is the build-up over it.
    expect(l.qty).toBeCloseTo(q.floorArea, 9)
    expect(l.rate! * l.qty).toBeCloseTo(l.estimate, 9)
    for (const c of l.parts!) expect(c.amount).toBeCloseTo(c.qty * c.price, 9)
    expect(l.parts!.reduce((x, c) => x + c.amount, 0)).toBeCloseTo(l.estimate, 9)
    expect(l.parts!.at(-1)!.label).toBe('Fixings and sundries, 6% of the materials')
    expect(l.parts!.find(c => c.priceId === P.battens.id)!.label).toBe('Ceiling battens under the roof, steel furring channel, with 10% waste')
  })

  it('steel: the same take-off at steel prices', () => {
    const timber = line(estimate(q, emptyCosts()), 'frame')
    const steel = line(estimate(q, choose({ frame: 'steel' })), 'frame')
    const ids = steel.parts!.map(c => c.priceId)
    expect(ids).toEqual(expect.arrayContaining([P.steelWallFrames.id, P.steelTrusses.id]))
    expect(ids).not.toContain(P.wallFrames.id)
    expect(ids).not.toContain(P.trusses.id)
    const walls = 44 * 2.7
    const roof = 10.27 * 8.27
    expect(steel.estimate - timber.estimate).toBeCloseTo((walls * (60 - 48) + roof * (52 - 42)) * 1.06, 6)
  })

  it('an owner-builder’s split comes from the components', () => {
    const l = line(estimate(q, { ...emptyCosts(), who: 'owner' }), 'frame')
    const labour = l.parts!.filter(c => c.kind === 'labour').reduce((x, c) => x + c.amount, 0)
    expect(l.labour).toBeCloseTo(labour, 6)
  })

  it('outside walls drawn as masonry have no frame and no lintel; double brick picked frames only the inside walls', () => {
    const mt = quantities(house(0.3)).takeoff!.frame as FrameTakeoff
    expect(mt.walls.masonry).toBeCloseTo(10 * 2.7, 9)
    expect(mt.walls.outside).toBeCloseTo(26 * 2.7, 9)
    // The window was in the masonry wall: the cladding carries its lintel.
    expect(mt.lintels.bands).toEqual([1, 0, 1])
    const l = line(estimate(q, choose({ walls: 'double-brick' })), 'frame')
    expect(amountOf(l, P.wallFrames.id)).toBeCloseTo(8 * 2.7 * 48, 6)
    expect(l.parts!.map(c => c.priceId)).not.toEqual(expect.arrayContaining([P.lintelSmall.id]))
    expect(amountOf(l, P.beam.id)).toBe(0)
  })

  it('a storey on top: walls on both levels, trusses only for the roof that covers it, not the floor', () => {
    const p = house()
    p.levels.push({ id: U, name: 'First floor', elevation: 3, height: 2.4 })
    p.walls.push(...box(U, 'u', 0, 0, 10, 8))
    p.roofs = [hip('roof', U, -0.135, -0.135, 10.135, 8.135)]
    const two = quantities(p).takeoff!.frame as FrameTakeoff
    expect(two.walls.outside).toBeCloseTo(36 * 2.7 + 36 * 2.4, 9)
    expect(two.roof.plan).toBeCloseTo(t.roof.plan, 9)
  })

  it('nothing to count: no take-off', () => {
    expect(frameTakeoff({ ...house(), walls: [], roofs: [], openings: [] }, designQuantities({ ...house(), walls: [], roofs: [], openings: [] }, null, []))).toBeNull()
  })
})

describe('old choices win', () => {
  const q = quantities(house())

  it('a project’s own frame rate keeps the line flat; a quote replaces it', () => {
    const own = line(estimate(q, { ...emptyCosts(), rates: { 'frame-timber': 300 } }), 'frame')
    expect(own.parts).toBeUndefined()
    expect(own.ownRate).toBe(true)
    expect(own.estimate).toBeCloseTo(300 * own.qty, 9)
    const quoted = line(estimate(q, { ...emptyCosts(), quotes: { frame: { amount: 40000, from: 'A carpenter', date: '2026-12-01' } } }), 'frame')
    expect(quoted.amount).toBe(40000)
    expect(quoted.parts).toBeDefined()
  })

  it('a price changed for the project moves only what uses it', () => {
    const before = line(estimate(q, emptyCosts()), 'frame')
    const after = line(estimate(q, { ...emptyCosts(), prices: { [P.standing.id]: 30 } }), 'frame')
    expect(after.estimate - before.estimate).toBeCloseTo(44 * 2.7 * 2, 6)
  })
})

describe('nothing else moves', () => {
  const others = (e: ReturnType<typeof estimate>) =>
    e.lines.filter(l => l.id !== 'frame' && !['margin', 'contingency', 'da-fee', 'lsl', 'contribution'].includes(l.id)).map(({ id, qty, rate, estimate, amount, materials, labour }) => ({ id, qty, rate, estimate, amount, materials, labour }))

  it('on the example house and the made-up ones, for both frames, every walls choice and builder', () => {
    const example = parseProjectFile(exampleProjectText())
    for (const plan of [example.plan, house(), house(0.3)]) {
      const flat = designQuantities(plan, null, [])
      const q = { ...flat, takeoff: { frame: frameTakeoff(plan, flat) } }
      for (const frame of ['timber', 'steel'])
        for (const walls of ['brick', 'weatherboard', 'fibre-cement', 'double-brick'])
          for (const who of ['builder', 'owner'] as const) {
            const data = { ...choose({ frame, walls }), who }
            expect(others(estimate(q, data))).toEqual(others(estimate(flat, data)))
            expect(line(estimate(q, data), 'frame').parts).toBeDefined()
          }
    }
  })
})
