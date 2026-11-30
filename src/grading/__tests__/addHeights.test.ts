// The height a suggested wall has once added (TI-16): measured in a trial add, and then what the
// suggestion says, so the list, its tag and the toast after Add agree.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { withEdge } from '../../plan/edges'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { addedText } from '../actions'
import { measureAdd, measureAll, withAddHeights } from '../addHeights'
import { levelledThings } from '../things'
import { addSuggestedWall, planWallSuggestions } from '../walls'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const e0 = earthFrom(terrain.grid, survey.boundary, earthInputs(opened.plan, survey))
const pad = levelledThings(opened.plan, e0).find(t => t.kind === 'pad' && t.choice)!
// Walls on all sides: walls the cut and fill imply, each with Add as retaining wall.
const plan = withEdge(opened.plan, pad.id, 'walls')
const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))

describe('the height Add gives a suggested wall', () => {
  const list = planWallSuggestions(plan, survey, earth).filter(s => !s.step)

  it('is what the toast says after Add', () => {
    expect(list.length).toBeGreaterThan(0)
    const s = list[0]
    const m = measureAdd(plan, s, survey, earth)!
    const { plan: next, walls } = addSuggestedWall(plan, s, survey.origin)
    expect(addedText(next, walls, survey, terrain.grid)).toContain(`holding back up to ${m.height.toFixed(2)} m`)
  })

  it('replaces the estimate once measured', () => {
    expect(withAddHeights(list, earth)).toBe(list)
    measureAll(plan, list, survey, earth)
    const after = withAddHeights(list, earth)
    after.forEach((s, i) => expect(s.height).toBeCloseTo(measureAdd(plan, list[i], survey, earth)!.height, 9))
  })
})
