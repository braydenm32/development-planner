// Slabs and floors built up from what they are made of (src/costs/buildup/slab.ts): a slab on ground
// worked out by hand on a made-up box, a waffle pod slab and a floor on piers from the same box, a
// framed upper floor, a split level's pours, and every other line left as it was. Made-up houses only.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import type { Plan } from '../../plan/model'
import { designQuantities, type DesignQuantities } from '../../plan/quantities'
import { box, partUpper, splitLevels } from '../../plan/__tests__/fixtures'
import { parseProjectFile } from '../../share/project'
import { tradeOf } from '../buildup'
import { P, piersFor, podsFor } from '../buildup/slab'
import { estimate, type CostLine } from '../estimate'
import { emptyCosts } from '../model'
import { takeoffsFor } from '../takeoff'
import type { SlabTakeoff } from '../takeoff/slab'

const G = 'ground'

/** A 10 x 8 m box of 270 mm outside walls on one level, its floor built as `floor`. */
function house(floor?: 'slab' | 'waffle' | 'piers' | 'suspended'): Plan {
  return {
    version: 1,
    levels: [{ id: G, name: 'Ground floor', elevation: 0, height: 2.7, ...(floor ? { floorType: floor } : {}) }],
    walls: box(G, 'w', 0, 0, 10, 8),
    openings: [],
    rooms: [{ id: 'r', level: G, name: 'Living', at: [5, 4] }],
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
const adds = (l: CostLine) => {
  for (const c of l.parts!) expect(c.amount).toBeCloseTo(c.qty * c.price, 9)
  expect(l.parts!.reduce((t, c) => t + c.amount, 0)).toBeCloseTo(l.estimate, 9)
  expect(l.rate! * l.qty).toBeCloseTo(l.estimate, 9)
}

/** The outside of the box's walls: 10.27 x 8.27 m. */
const A = 10.27 * 8.27
const EDGE = 2 * (10.27 + 8.27)

describe('the slab and floor trade', () => {
  it('builds up slab on ground, waffle pod, piers and the upper floor; the suspended slab stays flat', () => {
    for (const r of ['floor-slab', 'floor-waffle', 'floor-piers', 'floor-upper'] as const) expect(tradeOf(r)?.id).toBe('slab')
    expect(tradeOf('floor-suspended')).toBeNull()
    expect(tradeOf('step-wall')).toBeNull()
    const l = line(estimate(quantities(house('suspended')), emptyCosts()), 'floor-suspended')
    expect(l.parts).toBeUndefined()
    expect(l.estimate).toBeCloseTo(570 * l.qty, 9)
  })

  it('counts the areas the lines already use, and the edge round the outside of the walls', () => {
    const q = quantities(house())
    const t = q.takeoff!.slab as SlabTakeoff
    expect(t.ground.slab!.area).toBeCloseTo(q.ground!.parts[0].area, 9)
    expect(t.ground.slab!.area).toBeCloseTo(A, 6)
    expect(t.ground.slab!.edge).toBeCloseTo(EDGE, 6)
    expect(t.ground.slab!.pours).toBe(1)
    expect(t.under).toBeNull()
    expect(t.upper.area).toBe(0)
  })
})

describe('slab on ground, worked out by hand', () => {
  const q = quantities(house())
  const l = line(estimate(q, emptyCosts()), 'floor-slab')

  it('from the plan’s own numbers and the price list', () => {
    expect(l.qty).toBeCloseTo(A, 6)
    // Internal beams about 6 m apart each way: 2A/6 less a quarter of the edge. Beams 300 wide and
    // 400 deep overall, so 300 mm below a 100 mm slab.
    const inner = (2 * A) / 6 - EDGE / 4
    const concrete = (A * 0.1 + EDGE * 0.3 * 0.3 + inner * 0.3 * 0.3) * 1.05
    const byHand = {
      prep: A * 6,
      sand: A * 0.05 * 1.1 * 90,
      membrane: A * 1.15 * 1.5,
      trenches: (EDGE + inner) * 12,
      formwork: EDGE * 28,
      concrete: concrete * 345,
      mesh: A * 1.15 * 10.83,
      trenchMesh: (EDGE + inner) * 1.1 * 12.57,
      chairs: A * 1.2,
      pump: 1180,
      pumped: concrete * 8.25,
      placing: A * 27,
      fixing: A * 9,
      termite: EDGE * 40,
    }
    const materials = byHand.sand + byHand.membrane + byHand.concrete + byHand.mesh + byHand.trenchMesh + byHand.chairs
    const total = Object.values(byHand).reduce((x, y) => x + y, 0) + materials * 0.05
    expect(l.estimate).toBeCloseTo(total, 6)
    expect(amountOf(l, P.concrete.id)).toBeCloseTo(byHand.concrete, 6)
    expect(amountOf(l, P.pump.id)).toBe(1180)
    expect(l.parts!.map(c => c.priceId)).not.toContain(P.pumpHour.id)
    // Pinned, worked on paper: 84.93 m² inside 37.08 m of edge, 19.04 m of internal beams, 14.22 m³
    // of concrete ($4,906; 0.167 m³ a m² with the waste), one pump visit, $15,839 in all: about
    // $186 a m² on a box this small, $169 without the termite line.
    expect(inner).toBeCloseTo(19.0410, 3)
    expect(concrete).toBeCloseTo(14.2214, 3)
    expect(Math.round(l.estimate)).toBe(15839)
    adds(l)
    expect(l.parts!.at(-1)!.label).toBe('Fixings and sundries, 5% of the materials')
    expect(l.parts!.find(c => c.priceId === P.membrane.id)!.label).toBe('Vapour membrane, 0.2 mm polythene, with 15% for laps')
  })

  it('splits materials and labour from its components, for an owner-builder', () => {
    const o = line(estimate(q, { ...emptyCosts(), who: 'owner' }), 'floor-slab')
    const labour = o.parts!.filter(c => c.kind === 'labour').reduce((x, c) => x + c.amount, 0)
    expect(o.labour).toBeCloseTo(labour, 6)
    expect(o.materials).toBeCloseTo(o.estimate - labour, 6)
  })

  it('a project’s own flat rate keeps the line flat; a changed price moves only what uses it', () => {
    const own = line(estimate(q, { ...emptyCosts(), rates: { 'floor-slab': 200 } }), 'floor-slab')
    expect(own.parts).toBeUndefined()
    expect(own.ownRate).toBe(true)
    expect(own.estimate).toBeCloseTo(200 * own.qty, 9)
    const dearer = line(estimate(q, { ...emptyCosts(), prices: { [P.pump.id]: 1680 } }), 'floor-slab')
    expect(dearer.estimate - l.estimate).toBeCloseTo(500, 6)
  })
})

describe('the other floors on the ground', () => {
  it('a waffle pod slab: pods inside the edge beam, no trenches or internal beams, its own steel fixing, the same pump and termite line', () => {
    const q = quantities(house('waffle'))
    const l = line(estimate(q, emptyCosts()), 'floor-waffle')
    const pods = podsFor(A, EDGE)
    // (84.93 − 37.08 × 0.3) / 1.44 rounds up to 52 pods.
    expect(pods).toBe(52)
    expect(l.parts!.find(c => c.priceId === P.pods.id)!.qty).toBe(Math.ceil(pods * 1.02))
    const concrete = (A * 0.085 + pods * (1.44 - 1.09 ** 2) * 0.3 + EDGE * 0.3 * 0.3) * 1.05
    expect(amountOf(l, P.concrete.id)).toBeCloseTo(concrete * 345, 6)
    // About 0.171 m³ a m² before waste on this small box, where the edge beam is a large share,
    // beside 0.144 for a 385 mm waffle slab in Reozone's rule of thumb (the box's raft: 0.159).
    expect(concrete / 1.05 / A).toBeCloseTo(0.1706, 3)
    expect(amountOf(l, P.waffleFixing.id)).toBeCloseTo(A * 7, 6)
    expect(l.parts!.map(c => c.priceId)).not.toContain(P.trenches.id)
    expect(l.parts!.map(c => c.priceId)).not.toContain(P.steelFixing.id)
    expect(amountOf(l, P.termite.id)).toBeCloseTo(EDGE * 40, 6)
    expect(amountOf(l, P.pump.id)).toBe(1180)
    expect(l.parts!.map(c => c.priceId)).not.toContain(P.sand.id)
    adds(l)
  })

  it('bearers and joists on piers: piers on a 1.8 m grid, bearers, joists, flooring, ant caps and the carpenter', () => {
    const q = quantities(house('piers'))
    const l = line(estimate(q, emptyCosts()), 'floor-piers')
    const piers = piersFor(A, EDGE)
    // 84.93 / 3.24 + 37.08 / 3.6 + 1 rounds up to 38 piers.
    expect(piers).toBe(38)
    expect(amountOf(l, P.piers.id)).toBeCloseTo(piers * 85, 6)
    expect(amountOf(l, P.antCaps.id)).toBeCloseTo(piers * 6, 6)
    expect(amountOf(l, P.bearers.id)).toBeCloseTo((A / 1.8 + EDGE / 4) * 1.1 * 22, 6)
    expect(amountOf(l, P.joists.id)).toBeCloseTo((A / 0.45 + EDGE / 4) * 1.1 * 10, 6)
    expect(amountOf(l, P.flooring.id)).toBeCloseTo(A * 1.1 * 17.85, 6)
    expect(amountOf(l, P.carpenter.id)).toBeCloseTo(A * 55, 6)
    expect(l.parts!.map(c => c.priceId)).not.toContain(P.concrete.id)
    adds(l)
  })
})

describe('upper floors and split levels', () => {
  it('a framed upper floor: joists, flooring, glue, the carpenter and what a second storey adds, round the upper level', () => {
    const q = quantities(partUpper())
    const t = q.takeoff!.slab as SlabTakeoff
    const l = line(estimate(q, emptyCosts()), 'floor-upper')
    // The upper level is 12 x 7 m on its wall centres: 12.27 x 7.27 to the outside.
    expect(t.upper.edge).toBeCloseTo(2 * (12.27 + 7.27), 6)
    expect(amountOf(l, P.upperJoists.id)).toBeCloseTo((l.qty / 0.45) * 1.15 * 22, 6)
    expect(amountOf(l, P.secondStorey.id)).toBeCloseTo(2 * (12.27 + 7.27) * 220, 6)
    expect(l.parts!.map(c => c.priceId)).toEqual([P.upperJoists.id, P.flooring.id, P.glue.id, P.upperCarpenter.id, P.beams.id, P.beamFixing.id, P.secondStorey.id, P.sundries.id])
    adds(l)
  })

  it('a split level with a slab under part of it: what a second storey adds goes round its framed part only', () => {
    // The middle level's slab under its west half only, 4 x 6 m of the 8.27 x 6 m it counts (its
    // south wall is the lower level's): the rest of it is framed, and so is the top level.
    const p = splitLevels()
    const half = { ...p.areas[0], pts: [[0, 6], [4, 6], [4, 12], [0, 12]] as [number, number][] }
    const q = quantities({ ...p, areas: [half] })
    const t = q.takeoff!.slab as SlabTakeoff
    const mid = 8.27 * 6
    const top = 8.27 * 6.27
    expect(q.upper.parts).toEqual([
      { name: 'Middle level', area: expect.closeTo(mid - 24, 9) },
      { name: 'Top level', area: expect.closeTo(top, 9) },
    ])
    // Each level is 8.27 x 6.27 m round the outside of its walls: the middle one's ring shared down
    // to its framed part, the top one's whole. Not both rings whole (58.16 m).
    const ring = 2 * (8.27 + 6.27)
    expect(t.upper.edge).toBeCloseTo((ring * (mid - 24)) / mid + ring, 9)
    expect(t.upper.edge).toBeCloseTo(44.09, 2)
    const l = line(estimate(q, emptyCosts()), 'floor-upper')
    expect(amountOf(l, P.secondStorey.id)).toBeCloseTo(t.upper.edge * 220, 6)
    adds(l)
  })

  it('beams under the upper floor, worked out by hand: the living room below is too wide for the joists', () => {
    const q = quantities(partUpper())
    const t = q.takeoff!.slab as SlabTakeoff
    const l = line(estimate(q, emptyCosts()), 'floor-upper')
    // The living room under the upper level runs 11.73 m wall face to wall face (12 m less two
    // half 270 mm walls) by 6.81 m (from the 110 mm garage wall at y 3 to the back wall's face at
    // 9.865). 6.81 m is over the joists' 4.8 m, so beams run across it, 6.81 m long, as few as bring
    // 11.73 m into spans under 4.8 m: three spans of 3.91 m, two beams, 13.62 m. The garage isn't
    // under the upper level.
    expect(t.upper.beams).toEqual({ count: 2, length: expect.closeTo(2 * 6.81, 6), spaces: 1 })
    expect(amountOf(l, P.beams.id)).toBeCloseTo(13.62 * 95, 6)
    expect(amountOf(l, P.beamFixing.id)).toBe(600)
    expect(l.parts!.find(c => c.priceId === P.beams.id)!.label).toBe('Beams under the upper floor: 2, across a room below wider than the joists span (4.8 m), wall to wall')
    // Pinned: $1,294 of beam and $600 to fix them, with 5% sundries on the beams, $1,959 more.
    const flat = line(estimate({ ...q, takeoff: { ...q.takeoff, slab: { ...t, upper: { ...t.upper, beams: { count: 0, length: 0, spaces: 0 } } } } }, emptyCosts()), 'floor-upper')
    expect(Math.round(l.estimate - flat.estimate)).toBe(Math.round(13.62 * 95 * 1.05 + 600))
    expect(Math.round(l.estimate - flat.estimate)).toBe(1959)
  })

  it('no beams, and no beam line, where every room below is narrow enough for the joists', () => {
    const plan = partUpper()
    // Two walls across the living room make three rooms about 3.8 m wide.
    const narrow = { ...plan, walls: [...plan.walls, ...[4, 8].map((x, i) => ({ id: `g_split${i}`, level: 'level_ground', a: [x, 3] as [number, number], b: [x, 10] as [number, number], thickness: 0.11, kind: 'internal' as const }))] }
    const q = quantities(narrow)
    expect((q.takeoff!.slab as SlabTakeoff).upper.beams).toEqual({ count: 0, length: 0, spaces: 0 })
    const ids = line(estimate(q, emptyCosts()), 'floor-upper').parts!.map(c => c.priceId)
    expect(ids).not.toContain(P.beams.id)
    expect(ids).not.toContain(P.beamFixing.id)
  })

  it('a split level’s pads are poured on one pump visit, an hour more for each other level', () => {
    const q = quantities(splitLevels())
    const t = q.takeoff!.slab as SlabTakeoff
    expect(t.under!.pours).toBe(1)
    expect(t.under!.area).toBeCloseTo(q.slabUnder.area, 9)
    const e = estimate(q, emptyCosts())
    // The visit is counted on the slab on ground; the slab under the split level adds an hour.
    expect(amountOf(line(e, 'floor-slab'), P.pump.id)).toBe(1180)
    expect(amountOf(line(e, 'floor-slab-under'), P.pump.id)).toBe(0)
    expect(amountOf(line(e, 'floor-slab-under'), P.pumpHour.id)).toBe(248)
    adds(line(e, 'floor-slab-under'))
    // The middle level given a slab of its own: one line, two pours.
    const plan = splitLevels()
    const both = { ...plan, levels: plan.levels.map(l => (l.id === 'level_mid' ? { ...l, floorType: 'slab' as const } : l)), areas: [] }
    const b = quantities(both)
    expect((b.takeoff!.slab as SlabTakeoff).ground.slab!.pours).toBe(2)
    const two = line(estimate(b, emptyCosts()), 'floor-slab')
    expect(amountOf(two, P.pump.id)).toBe(1180)
    expect(amountOf(two, P.pumpHour.id)).toBe(248)
  })
})

describe('nothing else moves', () => {
  const others = (e: ReturnType<typeof estimate>) =>
    e.lines.filter(l => !l.id.startsWith('floor-') && !['margin', 'contingency', 'da-fee', 'lsl', 'contribution'].includes(l.id)).map(({ id, qty, rate, estimate, amount, materials, labour }) => ({ id, qty, rate, estimate, amount, materials, labour }))

  it('on the example house and the made-up ones, for each floor type and builder', () => {
    const example = parseProjectFile(exampleProjectText())
    for (const plan of [example.plan, house(), house('waffle'), house('piers'), house('suspended'), partUpper(), splitLevels()]) {
      const flat = designQuantities(plan, null, [])
      const q = { ...flat, takeoff: takeoffsFor(plan, flat) }
      // The same quantities with every other trade's take-off, this one's left out: its lines flat.
      const without = { ...q, takeoff: { ...q.takeoff, slab: null } }
      for (const who of ['builder', 'owner'] as const) {
        const data = { ...emptyCosts(), who }
        const a = estimate(without, data)
        const b = estimate(q, data)
        expect(others(b)).toEqual(others(a))
        expect(a.lines.some(l => l.id.startsWith('floor-') && l.parts)).toBe(false)
        // The suspended slab and the step wall stay as they were.
        for (const id of ['floor-suspended', 'step-wall']) expect(b.lines.find(l => l.id === id)).toEqual(a.lines.find(l => l.id === id))
      }
    }
  })
})
