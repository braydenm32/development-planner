// What isn't garden (review-02): a pool, an alfresco roof, a tank, hard paths and outdoor steps come
// off the landscaped area and count as hard surface, once where they overlap and only on the block;
// a pergola, gravel and stepping stones stay garden. The made-up sample block and house.

import { describe, expect, it } from 'vitest'
import { runChecks } from '../../checks/rules'
import { measureSample, PLACEMENT, site } from '../../checks/__tests__/sample'
import { hardSurface } from '../../drainage/clauses'
import type { LandPiece, Paving } from '../../landscape/model'
import { newFurniture } from '../furniture'
import { toSite, type Furniture, type Plan } from '../model'
import type { Vec2 } from '../../lib/geom'

const s = site()
const item = (kind: string, at: Vec2, width: number, depth: number): Furniture => ({ ...newFurniture(kind, 'level_ground', at, 0)!, width, depth })
/** A point beside the house, as the Yard tools keep it: in eastings and northings. */
const en = (x: number, y: number) => toSite([x, y], PLACEMENT, [0, 0])
const path = (pts: Vec2[], paving: Paving, width = 1): LandPiece => ({ id: `p_${paving}`, kind: 'path', pts, width, paving })
const steps: LandPiece = { id: 'st', kind: 'steps', pts: [en(12, 8), en(14, 8)], width: 1.5, material: 'concrete' }

const hard = (change: Partial<Plan>) => measureSample({ checks: {}, plan: p => ({ ...p, ...change }) }, s).hardArea
const surface = (change: Partial<Plan>) => {
  let plan!: Plan
  measureSample({ checks: {}, plan: p => (plan = { ...p, ...change }) }, s)
  return hardSurface(plan, s.survey)
}
const before = hard({})
const wetBefore = surface({})

describe('what is not garden', () => {
  it('leaves out a pool, an alfresco roof, tanks, hard paths and steps, on the check and as hard surface', () => {
    const cases: [string, Partial<Plan>, number][] = [
      ['pool', { furniture: [item('pool', [14, 3], 4, 3)] }, 12],
      ['alfresco', { furniture: [item('alfresco', [14, 3], 4, 3)] }, 12],
      // Its ends are rounded.
      ['slimline tank', { furniture: [item('tank-slimline', [14, 3], 2.4, 0.8)] }, 1.899],
      ['concrete path', { landscape: [path([en(12, 1), en(12, 7)], 'concrete')] }, 6],
      ['paver path', { landscape: [path([en(12, 1), en(12, 7)], 'pavers')] }, 6],
      ['steps', { landscape: [steps] }, 3],
    ]
    for (const [name, change, area] of cases) {
      expect(hard(change) - before, name).toBeCloseTo(area, 3)
      expect(surface(change) - wetBefore, name).toBeCloseTo(area, 3)
    }
    // A round tank is its circle, not the square round it.
    const round = hard({ furniture: [item('tank', [14, 3], 2, 2)] }) - before
    expect(round).toBeGreaterThan(3)
    expect(round).toBeLessThan(Math.PI)
  })

  it('keeps a pergola, gravel and stepping stones as garden', () => {
    for (const change of [{ furniture: [item('pergola', [14, 3], 4, 3)] }, { landscape: [path([en(12, 1), en(12, 7)], 'gravel')] }, { landscape: [path([en(12, 1), en(12, 7)], 'stepping')] }]) {
      expect(hard(change)).toBeCloseTo(before, 6)
      expect(surface(change)).toBeCloseTo(wetBefore, 6)
    }
  })

  it('counts overlaps once, a bend to its corner, and only what is on the block', () => {
    expect(hard({ furniture: [item('pool', [14, 3], 4, 3), item('alfresco', [14, 3], 4, 3)] }) - before).toBeCloseTo(12, 3)
    // Under the house already.
    expect(hard({ furniture: [item('tank-slimline', [5, 7], 2.4, 0.8)] })).toBeCloseTo(before, 6)
    // 6 m up and 4 m across, 1 m wide: its length by its width, as its card says.
    expect(hard({ landscape: [path([en(12, 1), en(12, 7), en(16, 7)], 'concrete')] }) - before).toBeCloseTo(10, 3)
    // Well off the block.
    expect(hard({ landscape: [path([en(200, 1), en(200, 7)], 'concrete')] })).toBeCloseTo(before, 3)
  })

  it('takes them off the landscaped area on both routes, and says how a pool is read', () => {
    const at = (change: Partial<Plan>, route: 'cdc' | 'da') => runChecks(measureSample({ checks: {}, plan: p => ({ ...p, ...change }) }, s), route, 'wollongong').find(r => r.id === (route === 'cdc' ? 'hc-landscaped' : 'da-landscaped'))!
    for (const route of ['cdc', 'da'] as const) {
      const m2 = (r: { value?: string }) => Number(/About ([\d.]+) m²/.exec(r.value!)![1])
      expect(m2(at({}, route)) - m2(at({ furniture: [item('pool', [14, 3], 4, 3)] }, route))).toBeCloseTo(12, 1)
      expect(at({}, route).note).toMatch(/pools, alfresco roofs, tanks, concrete or paver paths and outdoor steps.*Pergolas, gravel and stepping stones count as garden/)
    }
    expect(at({}, 'cdc').note).toMatch(/leaving a pool out is the app’s own reading: ask your certifier/)
    expect(at({}, 'da').note).not.toMatch(/certifier/)
  })
})
