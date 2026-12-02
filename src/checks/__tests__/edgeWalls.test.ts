// Retaining walls run round the edges of a pad (as older plans' "Retain the edges" added them, one
// wall per side) are one wall to the checks: they touch end to end, so the Housing Code's spacing
// between walls doesn't apply between their far sides, and the ground under the walls' own bodies
// isn't fill outside the house. On the made-up sample block with the made-up garage floor.

import { describe, expect, it } from 'vitest'
import { normalizePlan, type Plan, type Wall } from '../../plan/model'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { addEdgeWalls, houseEdgeWalls } from '../../plan/__tests__/edgeWallsFixture'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { measure } from '../measure'
import { runChecks, wallChains } from '../rules'
import { PLACEMENT, site } from './sample'

const rw = (id: string, a: [number, number], b: [number, number]): Wall => ({ id, level: 'level_ground', a, b, thickness: 0.2, kind: 'retaining' })

describe('walls that touch are one wall', () => {
  it('chains walls end to end and round corners, and keeps apart ones that only come close', () => {
    const ring = [rw('s', [0, 0], [10, 0]), rw('e', [10, 0], [10, 1.2]), rw('n', [10, 1.2], [0, 1.2]), rw('w', [0, 1.2], [0, 0])]
    const apart = rw('far', [0, 3], [10, 3])
    const near = rw('near', [0, 2], [10, 2])
    const c = wallChains([...ring, apart, near])
    expect(new Set(c.slice(0, 4)).size).toBe(1)
    expect(c[4]).not.toBe(c[0])
    expect(c[5]).not.toBe(c[0])
    expect(c[5]).not.toBe(c[4])
  })

  it('so a ring of walls round the house passes the spacing check, and the walls’ own ground isn’t fill outside the house', () => {
    const s = site()
    const base = normalizePlan({ ...garageFloor(), areas: [], name: 'Sample house', placement: PLACEMENT, checks: { pathway: 'cdc', battleAxe: false } })
    const plan: Plan = addEdgeWalls(base, houseEdgeWalls(base))
    const run = (p: Plan) => {
      const earth = earthFrom(s.terrain.grid, s.survey.boundary, earthInputs(p, s.survey))
      return runChecks(measure({ plan: p, survey: s.survey, terrain: s.terrain, earth }), 'cdc', null)
    }
    const rows = run(plan)
    expect(rows.find(r => r.id === 'hc-retaining-gap')?.status).toBe('pass')
    const fill = rows.find(r => r.id === 'hc-fill')!
    // With the batters held at the house's edge, no yard is filled: only the house's own pad is.
    expect(Number.parseFloat(fill.value ?? '9')).toBeLessThan(0.05)
    // A separate wall 1.2 m out from the ring still fails it.
    const xs = plan.walls.flatMap(w => [w.a[0], w.b[0]])
    const ys = plan.walls.flatMap(w => [w.a[1], w.b[1]])
    const out = Math.max(...xs) + 1.2
    const far = run({ ...plan, walls: [...plan.walls, rw('extra', [out, Math.min(...ys)], [out, Math.max(...ys)])] })
    expect(far.find(r => r.id === 'hc-retaining-gap')?.status).toBe('fail')
  })

  it('says what would bring the fill outside the house under 1 m, and that a wall there wouldn’t (NU-06)', () => {
    const s = site()
    const base = normalizePlan({ ...garageFloor(), areas: [], name: 'Sample house', placement: { ...PLACEMENT, ffl: PLACEMENT.ffl + 1.5 }, checks: { pathway: 'cdc', battleAxe: false } })
    const earth = earthFrom(s.terrain.grid, s.survey.boundary, earthInputs(base, s.survey))
    const fill = runChecks(measure({ plan: base, survey: s.survey, terrain: s.terrain, earth }), 'cdc', null).find(r => r.id === 'hc-fill')!
    expect(fill.status).toBe('fail')
    expect(fill.note).toMatch(/What would fix it: lower the floor by about \d\.\d\d m \(Design › Ground › Place\), put that part of the house on piers, or move the house uphill\. A retaining wall there doesn’t/)
  })
})
