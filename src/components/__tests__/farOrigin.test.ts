// A coordinate typed wrong can put the house kilometres from its block. The box refuses that, and a
// project already saved that way still opens: every grid stretched between the two is kept to a size
// that can be made (the sun's frame, the ring round the house, the drive's check against the house).

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { Survey } from '../../lib/survey'
import { driveEndPoints } from '../../plan/driveway'
import { nearRings } from '../../plan/groundOverlay'
import { emptyPlan, fromSite, type Area, type Plan } from '../../plan/model'
import { moveHouse } from '../../plan/moveHouse'
import { addWall } from '../../plan/ops'
import { workOutSunFacts } from '../../sun/facts'
import { MAX_CELLS, Raster } from '../../sun/raster'
import { originCheck } from '../PlanSections'

const origin: Vec2 = [5000, 8000]
const boundary: Vec2[] = [
  [0, 0],
  [20, 0],
  [20, 40],
  [0, 40],
]
const L = 'level_ground'

function house(e: number, n: number): Plan {
  let plan = emptyPlan({ e, n, rotation: 0, ffl: 50.3 })
  const c: Vec2[] = [[0, 0], [10, 0], [10, 8], [0, 8]]
  for (let i = 0; i < 4; i++) plan = addWall(plan, L, c[i], c[(i + 1) % 4], { kind: 'external', thickness: 0.2 })
  return plan
}
const facts = (plan: Plan) => workOutSunFacts({ plan, boundary, origin, ground: { sample: () => 50 }, date: { year: 2026, month: 6, day: 21 } })

describe('a house typed kilometres from its block', () => {
  it('still has its sun worked out, all of its shadow off the block', () => {
    for (const [e, n] of [[6_180_000, 8016], [5005, -999_999_999], [500_360, 6_180_000], [1e15, 1e15]]) {
      const over = facts(house(e, n)).over
      expect(over).toHaveLength(13)
      expect(over.every(o => Number.isFinite(o.area))).toBe(true)
    }
    // All of it is off the block: the house's own 80 m2 and what it throws.
    expect(facts(house(6_180_000, 8016)).over[0].area).toBeGreaterThan(80)
  })

  it('never makes a grid past the cap, whatever its shape', () => {
    for (const [w, h] of [[1e9, 1e9], [1e9, 1], [1, 1e12], [1e300, 5]]) {
      const r = Raster.around(0, 0, w, h, 0.1)
      expect(r.v.length).toBeLessThan(MAX_CELLS * 1.6)
      expect(r.x0 + r.nx * r.cell).toBeGreaterThanOrEqual(w)
      expect(r.y0 + r.ny * r.cell).toBeGreaterThanOrEqual(h)
    }
    expect(Raster.around(0, 0, Infinity, 5, 0.1).v.length).toBe(1)
    // A house and block's own grid keeps the cell asked for.
    expect(Raster.around(0, 0, 200, 150, 0.1).cell).toBe(0.1)
  })

  it('has its ring drawn round the house and the far things without a grid the size of the gap', () => {
    const [ring] = nearRings({ filled: [[[0, 0], [10, 0], [10, 8], [0, 8]]], lines: [[[-6_175_000, 0], [-6_174_990, 0]]] }, [2])
    expect(Array.isArray(ring)).toBe(true)
  })

  it('moves with its driveway checked quickly', () => {
    const plan = house(5005, 8016)
    const drive: Area = { id: 'drive', level: L, name: 'Driveway', kind: 'driveway', pts: ([[6, 0], [9, 0], [9, 16], [6, 16]] as Vec2[]).map(p => fromSite(p, plan.placement, origin)) }
    const p = { ...plan, areas: [drive] }
    expect(driveEndPoints(p, drive, origin, boundary)).not.toBeNull()
    const t = performance.now()
    const m = moveHouse(p, { ...p.placement, e: 6_180_000 }, { origin, boundary })
    expect(performance.now() - t).toBeLessThan(5000)
    expect(m.plan.placement.e).toBe(6_180_000)
  })
})

describe('the boxes for the plan origin', () => {
  const survey = { origin, boundary } as Survey
  it('refuse a coordinate over 1 km from the block, and say where the block is', () => {
    const e = originCheck(survey, 0)
    expect(e(5003.6)).toBeNull()
    expect(e(4500)).toBeNull()
    expect(e(6_180_000)).toBe('Over 1 km from the block, which is between 5000.00 and 5020.00')
    expect(originCheck(survey, 1)(305_000)).toMatch(/between 8000\.00 and 8040\.00/)
  })
})
