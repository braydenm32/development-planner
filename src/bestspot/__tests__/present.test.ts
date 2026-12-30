// Best spot beside the place the house is in now, and figures that are the plan's own once the
// house is there: on the made-up example, the search used to send a house with nothing to fix to a
// spot that scored less, promise figures the plan didn't have, and say three checks failed
// everywhere.

import { describe, expect, it } from 'vitest'
import { checksFor } from '../../checks/checksOf'
import { exampleProjectText } from '../../example/exampleProject'
import { buildTerrain } from '../../lib/terrain'
import { fitSpotMove, findFitSpots } from '../../fitplan/spots'
import { floorRL, normalizePlan, type Plan } from '../../plan/model'
import { moveHouse } from '../../plan/moveHouse'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { sunFacts, winterDay } from '../../sun/facts'
import { hereLine } from '../here'
import { beats, findBestSpots } from '../search'
import { spotPlan, spotSetup, type SpotScore } from '../score'

const file = JSON.parse(exampleProjectText())
const { survey } = readSite(file.survey)
const terrain = buildTerrain(survey)
const example = (): Plan => normalizePlan(structuredClone(file.plan))

/** The cut, the fill and the checks to fix a plan shows: the strip's and Review › Checks' own. */
const shown = (plan: Plan) => {
  const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
  const sun = sunFacts({ plan, boundary: survey.boundary, origin: survey.origin, ground: earth.result.grid, date: winterDay() })
  return { cut: earth.result.cut, fill: earth.result.fill, fails: checksFor({ plan, survey, terrain, earth, sun, trees: [] }).counts.fail }
}
const said = (s: SpotScore) => ({ cut: s.cut, fill: s.fill, fails: s.fails })

describe('Best spot on the example', () => {
  it('scores where it is now, and every figure is the one the plan has with the house there', async () => {
    const plan = example()
    const setup = spotSetup({ plan, survey, natural: terrain.grid, terrain })!
    const r = (await findBestSpots(setup, { step: 2, timeLimit: 1e9 }))!
    expect(r.here!.floor).toBe(floorRL(plan))
    expect(r.here!.placement).toEqual(plan.placement)
    expect(said(r.here!)).toEqual(shown(plan))
    expect(r.here!.fails).toBe(0)
    expect(r.top.length).toBeGreaterThan(0)
    for (const s of r.top) expect(said(s)).toEqual(shown(moveHouse(plan, spotPlan(plan, s).placement, survey).plan))
    // Nothing on the example beats it, and the list says so.
    expect(r.top.some(s => beats(s, r.here!))).toBe(false)
    expect(hereLine({ spot: r.here! }, r.top.map(spot => ({ spot, name: 'x' })), plan.placement)).toEqual({ label: 'Where it is now', score: Math.round(r.here!.total), note: 'nowhere tried beats where it is now' })
  }, 120000)

  it('doesn’t count the driveway checks in the quick score, where they always fail', async () => {
    const setup = spotSetup({ plan: example(), survey, natural: terrain.grid, terrain })!
    // Without the whole plan to work the finalists out on, the quick score is what's left.
    const r = (await findBestSpots({ ...setup, full: undefined }, { step: 3 }))!
    expect(r.here!.fails).toBe(0)
  }, 120000)

  it('Fit a builder’s plan gives the same honest figures, either way round', async () => {
    const plan = example()
    const r = (await findFitSpots({ plan, survey, terrain }, { step: 4, timeLimit: 1e9 }))!
    expect(r.here).toMatchObject({ flipped: false, spot: { fails: 0 } })
    expect(said(r.here!.spot)).toEqual(shown(plan))
    for (const s of r.top) expect(said(s.spot)).toEqual(shown(fitSpotMove(plan, s, survey).plan))
  }, 120000)
})

describe('the line over the list', () => {
  const spot = (total: number, e: number, misfit?: SpotScore['misfit']) => ({ total, placement: { e, n: 0, rotation: 0, ffl: 50 }, ...(misfit ? { misfit } : {}) }) as SpotScore
  const spots = [{ spot: spot(50.4, 5), name: 'Best spot 1' }]
  const at = (e: number) => ({ e, n: 0, rotation: 0, ffl: 50 })

  it('says nothing more when a spot beats it', () => {
    expect(hereLine({ spot: spot(40, 0) }, spots, at(0))).toEqual({ label: 'Where it is now', score: 40, note: null })
  })
  it('takes scores that read the same as no better', () => {
    expect(hereLine({ spot: spot(49.6, 0) }, spots, at(0)).note).toBe('nowhere tried beats where it is now')
  })
  it('follows the house onto a spot, and says where it was once it’s somewhere else', () => {
    expect(hereLine({ spot: spot(40, 0) }, spots, at(5))).toEqual({ label: 'Where it is now', score: 50, note: 'Best spot 1' })
    expect(hereLine({ spot: spot(40, 0) }, spots, at(9)).label).toBe('Where it was when you searched')
    // A mirrored house isn't where the drawn one was.
    expect(hereLine({ spot: spot(40, 0), flipped: true }, spots, at(0)).label).toBe('Where it was when you searched')
  })
  it('says a place outside the lot or in a setback doesn’t count, whatever it scores', () => {
    expect(hereLine({ spot: spot(80, 0, 'setback') }, spots, at(0)).note).toMatch(/inside a setback/)
    expect(beats(spot(10, 5), spot(80, 0, 'outside'))).toBe(true)
  })
})
