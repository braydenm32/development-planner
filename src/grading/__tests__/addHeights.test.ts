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
import { impliedWalls } from '../implied'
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

  it('goes with a wall the design already has, which keeps the height the list, the strip and Costs count', () => {
    expect(withAddHeights(list, earth)).toBe(list)
    const implied = list.filter(s => s.rule === 'implied')
    expect(implied.length).toBeGreaterThan(0)
    measureAll(plan, list, survey, earth)
    withAddHeights(list, earth).forEach((s, i) => {
      const m = measureAdd(plan, list[i], survey, earth)!.height
      expect(s.adds).toBeCloseTo(m, 9)
      expect(s.height).toBeCloseTo(s.rule === 'implied' ? list[i].height : m, 9)
    })
    const top = Math.max(...impliedWalls(survey, earth).filter(s => !s.step).map(s => s.height))
    expect(Math.max(...withAddHeights(list, earth).filter(s => s.rule === 'implied').map(s => s.height))).toBeCloseTo(top, 9)
  })

  it('replaces a suggestion’s estimate once measured, in its line too', () => {
    const found = planWallSuggestions(opened.plan, survey, e0).filter(s => s.rule !== 'implied')
    expect(found.length).toBeGreaterThan(0)
    measureAll(opened.plan, found, survey, e0)
    const after = withAddHeights(found, e0)
    // The example's suggestions do settle to another height once added, so the line had two.
    expect(after.some((s, i) => s.height.toFixed(2) !== found[i].height.toFixed(2))).toBe(true)
    after.forEach((s, i) => {
      expect(s.height).toBeCloseTo(measureAdd(opened.plan, found[i], survey, e0)!.height, 9)
      expect(s.why).toContain(`a ${s.height.toFixed(2)} m wall`)
    })
  })
})
