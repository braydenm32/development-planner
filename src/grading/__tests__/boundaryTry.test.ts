// A wall suggested to keep earth off the boundary is tried before it says it does: on the made-up
// sample block its slope used to run out round the wall's end, the check failed just as before,
// and nothing more was suggested.

import { describe, expect, it } from 'vitest'
import { checksFor } from '../../checks/checksOf'
import { pathLength } from '../../lib/geom'
import type { Plan } from '../../plan/model'
import { moveHouse } from '../../plan/moveHouse'
import { withAllSuggestions } from '../actions'
import { boundaryLeft, measureAll, withAddHeights } from '../addHeights'
import type { WallSuggestion } from '../suggest'
import { planWallSuggestions } from '../walls'
import { boxHouse, earthOf, survey, terrain } from './boxOnSample'

const suggester = { offers: true, offerAt: 1 }
const ctx = { trees: [], suggester }

/** The boundary check's row for a plan. */
const row = (plan: Plan) => checksFor({ plan, survey, terrain, earth: earthOf(plan) }).results.find(r => r.id === 'hc-works-boundary')!

/** The walls on offer as they are found, and as the list shows them once tried. */
function offered(plan: Plan, failing = false) {
  const earth = earthOf(plan)
  const found = planWallSuggestions(plan, survey, earth, [], suggester)
  measureAll(plan, found, survey, earth, { ...ctx, failing })
  return { found, shown: withAddHeights(found, earth), left: boundaryLeft(found, earth) }
}
const boundary = (l: WallSuggestion[]) => l.find(s => s.rule === 'boundary' || s.rule === 'clearance')!
const added = (plan: Plan, list: WallSuggestion[]) => withAllSuggestions(plan, list, survey.origin).plan

describe('the walls suggested for a boundary', () => {
  it('run on past their ends until the boundary check passes', () => {
    for (const [x, by] of [[2, 1.5], [2.5, 1], [3, 1], [4, 0.5]]) {
      const plan = boxHouse(x, 10)
      const { found, shown } = offered(plan)
      expect(row(added(plan, found)).status, `${x} m in, as found`).toBe('fail')
      expect(row(added(plan, shown)).status, `${x} m in, as suggested`).toBe('pass')
      expect(pathLength(boundary(shown).path) - pathLength(boundary(found).path)).toBeCloseTo(2 * by, 1)
      expect(boundary(shown).why).toBe(`Cut slope (batter) reaches the west boundary: a ${boundary(shown).height.toFixed(2)} m wall here, run ${by} m past each end, keeps it inside`)
    }
  })

  it('stay as they are where they clear it already', () => {
    const plan = boxHouse(5, 10)
    const { found, shown } = offered(plan)
    expect(boundary(shown).path).toEqual(boundary(found).path)
    expect(boundary(shown).why).toMatch(/wall here keeps it inside$/)
    expect(row(added(plan, shown)).status).toBe('pass')
  })

  it('say so when no length does, and how far to move the house, which then works', () => {
    const plan = boxHouse(1.6, 10)
    const { shown } = offered(plan)
    expect(boundary(shown).why).toMatch(/^Cut slope \(batter\) reaches the west boundary: a \d\.\d\d m wall here isn’t enough: the earthworks still reach it\. Move the house about 0\.5 m east under Design › Ground › Place/)
    // The wall offered is the one as found, so the figure is the one the check then gives.
    expect(boundary(shown).path).toEqual(boundary(offered(plan).found).path)
    expect(row(added(plan, shown)).value).toContain('Closest 0.00 m')
    const moved = moveHouse(plan, { ...plan.placement, e: plan.placement.e + 0.5 }, survey).plan
    expect(row(added(moved, offered(moved).shown)).status).toBe('pass')
  })

  it('leave the words where to go once they’re in and the check still fails', () => {
    const plan = boxHouse(1.6, 10)
    const walled = added(plan, offered(plan).found)
    expect(row(walled)).toMatchObject({ status: 'fail', fixAt: 'walls', note: expect.stringContaining('What would fix it: Design › Ground › Retaining walls') })
    const after = offered(walled, true)
    expect(after.found.some(s => s.rule === 'boundary' || s.rule === 'clearance')).toBe(false)
    expect(after.left).toMatch(/^No wall clears the west boundary: the earthworks still reach it\. Move the house about \d(\.5)? m east/)
  })
})
