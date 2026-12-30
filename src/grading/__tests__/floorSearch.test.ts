// "Find a floor that passes the checks" (journey-11): what it says passes is what Review › Checks
// says once the floor is there.

import { describe, expect, it } from 'vitest'
import { checksFor } from '../../checks/checksOf'
import { setHouseFloor } from '../../plan/floorLevel'
import type { Plan } from '../../plan/model'
import { sunFacts, winterDay } from '../../sun/facts'
import { floorsToTry, tryFloors, type FloorFound } from '../floorSearch'
import { boxHouse, driveFor, earthOf, survey, terrain } from './boxOnSample'

const date = winterDay()
const fails = { trees: [], dem: false, planning: null }
const find = (plan: Plan): FloorFound => {
  const tries = tryFloors({ plan, fails, date }, survey, terrain, earthOf(plan))
  for (;;) {
    const r = tries.next()
    if (r.done) return r.value
  }
}
/** The checks that fail as Review › Checks counts them. */
const failing = (plan: Plan) => {
  const earth = earthOf(plan)
  const sun = sunFacts({ plan, boundary: survey.boundary, origin: survey.origin, ground: earth.result.grid, date })
  return checksFor({ plan, survey, terrain, earth, sun, ...fails }).results.filter(r => r.status === 'fail').map(r => r.title)
}
const house = (x: number, ffl?: number): Plan => ({ ...boxHouse(x, 8, { door: 6.5, ffl }), areas: [driveFor(6.5, 8)] })

describe('a floor that passes the checks', () => {
  it('tries about 40 round levels, a metre each way', () => {
    const at = floorsToTry(45.283)
    expect(at[0]).toBe(44.3)
    expect(at[at.length - 1]).toBe(46.25)
    expect(at).toHaveLength(40)
  })

  it('finds one, with the cut and fill the plan has once the floor is there', () => {
    const plan = house(6.5, 45.65)
    expect(failing(plan).length).toBeGreaterThan(0)
    const f = find(plan)
    expect(f.fine).toBe(false)
    expect(f.best!.rl).toBeGreaterThanOrEqual(45.3)
    expect(f.best!.rl).toBeLessThanOrEqual(45.5)
    const moved = setHouseFloor(plan, f.best!.rl)
    expect(failing(moved)).toEqual([])
    const r = earthOf(moved).result
    expect([f.best!.cut, f.best!.fill]).toEqual([r.cut, r.fill])
  }, 60000)

  it('says so where none passes, and what still fails at the closest', () => {
    const plan = house(5)
    const f = find(plan)
    expect(f.best).toBeNull()
    expect(f.fine).toBe(false)
    expect(f.closest!.fails).toEqual(failing(setHouseFloor(plan, f.closest!.rl)))
    expect(f.closest!.fails.length).toBeGreaterThan(0)
  }, 60000)

  it('leaves a floor that passes where it is', () => {
    expect(find(house(6.5, 45.35))).toMatchObject({ fine: true, best: null, closest: null, other: [] })
  }, 60000)

  it('keeps apart a check no floor level can change', () => {
    const f = find(house(0.6))
    expect(f.other).toEqual(['Side setbacks'])
    expect(f.best).toBeNull()
    expect(f.closest!.fails).toContain('Earthworks clear of the boundary')
  }, 60000)
})
