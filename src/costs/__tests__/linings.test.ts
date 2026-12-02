// The linings and fix-out lines, built up from what they are made of (src/costs/buildup/linings.ts):
// both worked out by hand on a made-up house, garages and wet rooms, masonry walls left to the
// cladding trade's render, walk-in robes, ceilings under another floor, and every other line left
// exactly as it was. Made-up houses only.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import type { Plan } from '../../plan/model'
import { designQuantities, type DesignQuantities } from '../../plan/quantities'
import { box, garageFloor, splitLevels } from '../../plan/__tests__/fixtures'
import { parseProjectFile } from '../../share/project'
import { tradeOf } from '../buildup'
import { boardAreas, P } from '../buildup/linings'
import { estimate, type CostLine } from '../estimate'
import { emptyCosts, type CostsData } from '../model'
import { takeoffsFor } from '../takeoff'
import { liningsTakeoff, spaceKind, type LiningsTakeoff } from '../takeoff/linings'

const G = 'ground'

/**
 * A 10 x 8 m box of 270 mm outside walls, 2.7 m high, split at x = 6 by a 90 mm inside wall with a
 * 0.82 m door: a living room to the west with a 1.8 x 1.2 m window and the 0.92 m front door, a
 * bedroom to the east.
 */
function house(): Plan {
  return {
    version: 1,
    levels: [{ id: G, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: [...box(G, 'w', 0, 0, 10, 8), { id: 'mid', level: G, a: [6, 0], b: [6, 8], thickness: 0.09, kind: 'internal' }],
    openings: [
      { id: 'win', wall: 'w_0', kind: 'window', offset: 3, width: 1.8, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false },
      { id: 'front', wall: 'w_2', kind: 'door', offset: 5, width: 0.92, height: 2.04, sill: 0, flipHinge: false, flipSwing: false },
      { id: 'bed-door', wall: 'mid', kind: 'door', offset: 4, width: 0.82, height: 2.04, sill: 0, flipHinge: false, flipSwing: false },
    ],
    rooms: [
      { id: 'r1', level: G, name: 'Living', at: [3, 4], type: 'living' },
      { id: 'r2', level: G, name: 'Bedroom', at: [8, 4], type: 'bedroom' },
    ],
    areas: [],
    roofs: [],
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
const amountOf = (l: CostLine, priceId: string) => l.parts!.filter(c => c.priceId === priceId).reduce((t, c) => t + c.amount, 0)
const qtyOf = (l: CostLine, priceId: string) => l.parts!.filter(c => c.priceId === priceId).reduce((t, c) => t + c.qty, 0)
const walls = (choice: string): CostsData => ({ ...emptyCosts(), choices: { ...emptyCosts().choices, walls: choice } })

/** Each component is its quantity times its price, they add up to the line, and rate × quantity is the estimate. */
function addsUp(l: CostLine) {
  expect(l.parts?.length).toBeGreaterThan(0)
  for (const c of l.parts!) expect(c.amount).toBeCloseTo(c.qty * c.price, 9)
  expect(l.parts!.reduce((t, c) => t + c.amount, 0)).toBeCloseTo(l.estimate, 9)
  expect(l.rate! * l.qty).toBeCloseTo(l.estimate, 9)
  expect(l.parts!.at(-1)!.label).toBe('Fixings and sundries, 5% of the materials')
}

describe('the linings trade', () => {
  it('builds up both lines, keeping their quantity: the floor', () => {
    expect(tradeOf('linings')?.id).toBe('linings')
    expect(tradeOf('fix-out')?.id).toBe('linings')
    const plan = house()
    const flat = estimate(designQuantities(plan, null, []), emptyCosts())
    const built = estimate(quantities(plan), emptyCosts())
    for (const id of ['linings', 'fix-out']) {
      expect(line(built, id).qty).toBe(line(flat, id).qty)
      addsUp(line(built, id))
    }
  })

  it('has nothing to count before walls enclose a space', () => {
    const plan: Plan = { ...house(), walls: [], openings: [], rooms: [] }
    expect(liningsTakeoff(plan, designQuantities(plan, null, []))).toBeNull()
  })
})

describe('worked out by hand', () => {
  const plan = house()
  const q = quantities(plan)
  const t = q.takeoff!.linings as LiningsTakeoff
  // The living room's inside faces: 5.82 x 7.73 m (its walls' centres 6 x 8 m, less half of each
  // wall); the bedroom's 3.82 x 7.73 m. Each edge's share of the walls goes by its length along the
  // centres: three of the living room's four (20 of 28 m) are outside walls, three of the bedroom's
  // (16 of 24 m).
  const living = { ceiling: 5.82 * 7.73, round: 2 * (5.82 + 7.73) }
  const bed = { ceiling: 3.82 * 7.73, round: 2 * (3.82 + 7.73) }
  const outside = ((living.round * 20) / 28 + (bed.round * 16) / 24) * 2.7 - 1.8 * 1.2 // the window is over 2 m², so comes off; the doors don't
  const inside = ((living.round * 8) / 28 + (bed.round * 8) / 24) * 2.7

  it('counts the spaces from the plan’s own numbers', () => {
    expect(t.spaces).toBe(2)
    expect(t.dry.ceiling).toBeCloseTo(living.ceiling + bed.ceiling, 6)
    expect(t.insulated).toBeCloseTo(living.ceiling + bed.ceiling, 6)
    expect(t.cornice).toBeCloseTo(living.round + bed.round, 6)
    expect(t.dry.outside).toBeCloseTo(outside, 6)
    expect(t.dry.inside).toBeCloseTo(inside, 6)
    expect(t.wet).toEqual({ outside: 0, inside: 0, ceiling: 0 })
    // Skirting less each doorway on each side; architraves both sides of the inside door, inside the front door, round the window.
    expect(t.skirting).toBeCloseTo(living.round - 0.92 - 0.82 + bed.round - 0.82, 6)
    expect(t.architraves.sets).toBe(4)
    expect(t.architraves.length).toBeCloseTo(2 * (0.82 + 2 * 2.04) + (0.92 + 2 * 2.04) + 2 * (1.8 + 1.2), 6)
    expect(t.doors).toBe(2)
    expect(t.bedrooms).toBe(1)
  })

  it('linings, insulation, cornice and paint', () => {
    const l = line(estimate(q, emptyCosts()), 'linings')
    const board = outside + inside + living.ceiling + bed.ceiling
    const m = {
      board: board * 1.1 * 8.55,
      sundries: board * 2.5,
      cornice: (living.round + bed.round) * 1.1 * 3,
      batts: (living.ceiling + bed.ceiling) * 1.05 * 14,
      paint: ((board * 3) / 14) * 1.05 * 25,
    }
    const labour = {
      hanging: board * 47,
      cornice: (living.round + bed.round) * 14,
      batts: (living.ceiling + bed.ceiling) * 6,
      painting: board * 24,
      doors: 2 * 130,
    }
    const materials = Object.values(m).reduce((a, b) => a + b, 0)
    const total = materials + Object.values(labour).reduce((a, b) => a + b, 0) + materials * 0.05
    expect(l.estimate).toBeCloseTo(total, 6)
    expect(amountOf(l, P.hanging.id)).toBeCloseTo(labour.hanging, 6)
    // Pinned, worked on paper: 207.90 m² of board (74.52 m² of ceiling, 91.68 m² on the outside
    // walls, 41.70 m² on the inside wall's two faces) comes to $21,321, about $251 a m² of the
    // 84.93 m² floor.
    expect(board).toBeCloseTo(207.8972, 3)
    expect(l.qty).toBeCloseTo(10.27 * 8.27, 6)
    expect(Math.round(l.estimate)).toBe(21321)
    expect(l.parts!.find(c => c.priceId === P.board.id)!.label).toBe('Plasterboard, 10 mm, for 208 m² of ceilings and walls, with 10% waste')
  })

  it('fix-out: skirting, architraves, a wardrobe and the linen shelves', () => {
    const l = line(estimate(q, emptyCosts()), 'fix-out')
    const skirting = t.skirting
    const arch = t.architraves.length
    const m = { skirting: skirting * 1.1 * 4.5, arch: arch * 1.1 * 4.5, robe: 1.8 * 1000, linen: 450 }
    const labour = { skirting: skirting * 10, arch: 4 * 45, robe: 1.8 * 250, linen: 150 }
    const materials = Object.values(m).reduce((a, b) => a + b, 0)
    const total = materials + Object.values(labour).reduce((a, b) => a + b, 0) + materials * 0.05
    expect(l.estimate).toBeCloseTo(total, 6)
    // 47.64 m of skirting, 20.8 m of architraves in four sets: $3,975.
    expect(skirting).toBeCloseTo(47.64, 6)
    expect(arch).toBeCloseTo(20.8, 6)
    expect(Math.round(l.estimate)).toBe(3975)
    expect(qtyOf(l, P.robe.id)).toBeCloseTo(1.8, 9)
  })

  it('an owner-builder’s materials and labour come from the components', () => {
    const l = line(estimate(q, { ...emptyCosts(), who: 'owner' }), 'linings')
    const labour = l.parts!.filter(c => c.kind === 'labour').reduce((x, c) => x + c.amount, 0)
    expect(l.labour).toBeCloseTo(labour, 6)
  })

  it('a finish level moves only the finish prices: cornice, trims and joinery', () => {
    const mid = line(estimate(q, emptyCosts()), 'fix-out')
    const high = line(estimate(q, { ...emptyCosts(), choices: { ...emptyCosts().choices, finish: 'high' } }), 'fix-out')
    expect(amountOf(high, P.robe.id)).toBeCloseTo(amountOf(mid, P.robe.id) * 1.75, 6)
    expect(amountOf(high, P.robeFitting.id)).toBeCloseTo(amountOf(mid, P.robeFitting.id), 9)
  })
})

describe('what each space gets', () => {
  it('a garage is lined and painted, with a plain cornice, no insulation and no skirting; a laundry gets wet-area board', () => {
    const plan = garageFloor()
    const q = quantities(plan)
    const t = q.takeoff!.linings as LiningsTakeoff
    expect(t.garage.ceiling).toBeGreaterThan(30)
    expect(t.garageCornice).toBeGreaterThan(20)
    expect(t.wet.ceiling).toBeGreaterThan(0)
    expect(t.insulated).toBeCloseTo(t.dry.ceiling - t.garage.ceiling + t.wet.ceiling, 6)
    const l = line(estimate(q, emptyCosts()), 'linings')
    expect(qtyOf(l, P.garageCornice.id)).toBeCloseTo(t.garageCornice * 1.1, 6)
    // Its 300 mm outside walls are drawn as masonry: rendered inside, so that share of the outside walls gets no board.
    const share = boardAreas(emptyCosts(), t).masonryShare
    expect(share).toBeGreaterThan(0.5)
    expect(qtyOf(l, P.wetBoard.id)).toBeCloseTo((t.wet.outside * (1 - share) + t.wet.inside + t.wet.ceiling) * 1.1, 6)
    // The garage's walls and ceiling are painted; the laundry's walls half, the rest tiled.
    const a = boardAreas(emptyCosts(), t)
    expect(a.painted).toBeCloseTo(t.dry.outside + t.dry.inside + t.dry.ceiling + 0.5 * (t.wet.outside + t.wet.inside) + t.wet.ceiling, 9)
    // Skirting only in the entry and study.
    const kinds = plan.rooms.map(r => spaceKind(r))
    expect(kinds).toEqual(['garage', 'room', 'wet', 'room'])
    addsUp(l)
    addsUp(line(estimate(q, emptyCosts()), 'fix-out'))
  })

  it('walls of masonry: their inside face is rendered by the cladding trade, so gets no board, but is painted', () => {
    const q = quantities(house())
    const t = q.takeoff!.linings as LiningsTakeoff
    const brick = boardAreas(walls('brick'), t)
    const dbl = boardAreas(walls('double-brick'), t)
    expect(dbl.masonryShare).toBeCloseTo(1, 9)
    expect(brick.dry - dbl.dry).toBeCloseTo(t.dry.outside, 9)
    expect(dbl.painted).toBeCloseTo(brick.painted, 9)
    const l = line(estimate(q, walls('double-brick')), 'linings')
    expect(qtyOf(l, P.board.id)).toBeCloseTo((t.dry.inside + t.dry.ceiling) * 1.1, 6)
  })

  it('walls on retaining walls are block, not rendered: under double brick their inside face is still boarded', () => {
    const plan = house()
    // The south wall stands on a 200 mm retaining wall: block with it, on a line of its own.
    const q = quantities({ ...plan, walls: [...plan.walls, { id: 'rw', level: G, a: [0, 0], b: [10, 0], thickness: 0.2, kind: 'retaining', retain: { high: 'left' } }] })
    const t = q.takeoff!.linings as LiningsTakeoff
    const block = q.walls.block!.net
    expect(block).toBeGreaterThan(20)
    // Double brick renders the inside of only the walls on its own line, not the block one.
    const rendered = line(estimate(q, walls('double-brick')), 'cladding').qty
    expect(rendered).toBeCloseTo(q.walls.net - block, 9)
    const dbl = boardAreas(walls('double-brick'), t)
    expect(dbl.masonryShare).toBeCloseTo(rendered / q.walls.net, 9)
    expect(dbl.dry).toBeCloseTo((t.dry.outside * block) / q.walls.net + t.dry.inside + t.dry.ceiling, 9)
    // Brick veneer boards the whole of the outside walls' inside face, as before.
    expect(boardAreas(walls('brick'), t).masonryShare).toBe(0)
  })

  it('a walk-in robe is its bedroom’s wardrobe, not another', () => {
    const plan = house()
    const withRobe: Plan = {
      ...plan,
      walls: [...plan.walls, { id: 'robe', level: G, a: [6, 6], b: [10, 6], thickness: 0.09, kind: 'internal' }],
      rooms: [...plan.rooms, { id: 'r3', level: G, name: 'WIR', at: [8, 7] }],
    }
    const t = quantities(withRobe).takeoff!.linings as LiningsTakeoff
    expect(t.bedrooms).toBe(1)
    expect(t.robes.count).toBe(1)
    const l = line(estimate(quantities(withRobe), emptyCosts()), 'fix-out')
    expect(qtyOf(l, P.robe.id)).toBe(0)
    expect(qtyOf(l, P.walkIn.id)).toBeCloseTo(t.robes.fitted, 9)
    expect(t.robes.fitted).toBeGreaterThan(3.5)
  })

  it('names and types: a bedroom, a robe, a bathroom and a kitchen', () => {
    expect(spaceKind({ name: 'Bed 2' })).toBe('bedroom')
    expect(spaceKind({ name: 'Master robe' })).toBe('robe')
    expect(spaceKind({ name: 'Ensuite' })).toBe('wet')
    expect(spaceKind({ name: 'Kitchen' })).toBe('room')
    expect(spaceKind({ name: 'Anything', type: 'robe' })).toBe('robe')
    expect(spaceKind(null)).toBe('room')
  })

  it('a ceiling with another floor over it gets no insulation', () => {
    const plan = splitLevels()
    const t = quantities(plan).takeoff!.linings as LiningsTakeoff
    expect(t.insulated).toBeGreaterThan(0)
    expect(t.insulated).toBeLessThan(t.dry.ceiling + t.wet.ceiling - t.garage.ceiling - 1)
  })
})

describe('old choices win', () => {
  const q = quantities(house())

  it('a flat rate the project changed keeps the line flat at it', () => {
    const l = line(estimate(q, { ...emptyCosts(), rates: { linings: 150 } }), 'linings')
    expect(l.parts).toBeUndefined()
    expect(l.ownRate).toBe(true)
    expect(line(estimate(q, { ...emptyCosts(), rates: { linings: 150 } }), 'fix-out').parts).toBeDefined()
  })

  it('a price changed for the project moves only what uses it', () => {
    const before = line(estimate(q, emptyCosts()), 'linings')
    const after = line(estimate(q, { ...emptyCosts(), prices: { [P.hanging.id]: 30 } }), 'linings')
    expect(after.estimate - before.estimate).toBeCloseTo(qtyOf(before, P.hanging.id) * (30 - 47), 6)
  })
})

describe('nothing else moves', () => {
  const others = (e: ReturnType<typeof estimate>) =>
    e.lines.filter(l => !['linings', 'fix-out', 'margin', 'contingency', 'da-fee', 'lsl', 'contribution'].includes(l.id)).map(({ id, qty, rate, estimate, amount, materials, labour }) => ({ id, qty, rate, estimate, amount, materials, labour }))

  it('on the example house and the made-up ones, for every walls choice and builder', () => {
    const example = parseProjectFile(exampleProjectText())
    for (const plan of [example.plan, house(), garageFloor(), splitLevels()]) {
      const flat = designQuantities(plan, null, [])
      const all = takeoffsFor(plan, flat)
      const without = { ...flat, takeoff: { ...all, linings: null } }
      const q = { ...flat, takeoff: all }
      for (const choice of ['brick', 'weatherboard', 'double-brick'])
        for (const who of ['builder', 'owner'] as const) {
          const data = { ...walls(choice), who }
          expect(others(estimate(q, data))).toEqual(others(estimate(without, data)))
          expect(line(estimate(q, data), 'linings').parts).toBeDefined()
        }
    }
  })
})
