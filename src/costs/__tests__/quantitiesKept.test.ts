// The design's quantities, kept for the last plan and earthworks asked about: the strip, Costs and
// the Ground panel share one answer, and it is the one working them out afresh gives. The example
// project.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { impliedTotals, impliedWalls } from '../../grading/implied'
import { landQuantities } from '../../landscape/calc'
import { landFactsOf } from '../../landscape/facts'
import { designQuantities } from '../../plan/quantities'
import { retainingProfiles } from '../../plan/retaining'
import type { Plan } from '../../plan/model'
import { earthFrom, earthInputs, type Earth } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { takeoffsFor } from '../takeoff'
import { quantitiesFor } from '../useEstimate'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const earthOf = (p: Plan) => earthFrom(terrain.grid, survey.boundary, earthInputs(p, survey))

/** Worked out afresh, each piece as the panels work it out. */
function afresh(plan: Plan, earth: Earth) {
  const grid = earth.result.grid
  const land = plan.landscape?.length ? landFactsOf({ landscape: plan.landscape }, survey, grid) : []
  const q = { ...designQuantities(plan, earth.platforms.length ? earth.result : null, retainingProfiles(structuredClone(plan), survey.origin, grid), impliedTotals(impliedWalls(survey, earth)), { grid, origin: survey.origin }), landscape: landQuantities(land) }
  return { ...q, takeoff: takeoffsFor(plan, q) }
}

describe('the design’s quantities, kept', () => {
  it('are one answer for the same plan and earthworks, the same as afresh', () => {
    const plan = opened.plan
    const earth = earthOf(plan)
    const first = quantitiesFor(plan, survey, terrain, earth)
    expect(quantitiesFor(plan, survey, terrain, earth)).toBe(first)
    expect(first).toEqual(afresh(plan, earth))
  })

  it('are worked out again for another plan', () => {
    const plan = opened.plan
    const first = quantitiesFor(plan, survey, terrain, earthOf(plan))
    const raised = { ...plan, placement: { ...plan.placement, ffl: plan.placement.ffl + 0.4 } }
    const earth = earthOf(raised)
    const got = quantitiesFor(raised, survey, terrain, earth)
    expect(got).not.toBe(first)
    expect(got).toEqual(afresh(raised, earth))
  })
})
