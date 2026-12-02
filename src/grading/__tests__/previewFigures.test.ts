// Before and after on Design › Ground › Levelling (NU-02, NU-06, FL-04, NU-07): the three edge
// choices for the example's house pad side by side, each from the helpers the rest of the app
// uses, and a painted area's new level before and after, shown only for the level typed. Nothing
// changes the open plan.

import { describe, expect, it } from 'vitest'
import { emptyCosts } from '../../costs/model'
import { exampleProjectText } from '../../example/exampleProject'
import { withEdge } from '../../plan/edges'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { changeFacts, changeRows, columnsFor, compareEdges, previewChange, type ChangeColumn } from '../previewFigures'
import { impliedWalls } from '../implied'
import { levelledThings } from '../things'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const plan = opened.plan
const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
const pad = levelledThings(plan, earth).find(t => t.kind === 'pad' && t.choice)!

describe('the edge choices side by side', () => {
  const cols = compareEdges(plan, pad.id, 'slope', survey, terrain, earth, emptyCosts(), () => 0)

  it('has Slope (now), Walls and Walls where needed, each its own plan', () => {
    expect(cols.map(c => [c.label, c.now])).toEqual([
      ['Slope', true],
      ['Walls', false],
      ['Walls where needed', false],
    ])
    expect(cols[0].plan).toBe(plan)
    expect(cols[1].plan).toEqual(withEdge(plan, pad.id, 'walls'))
  })

  it('gives Walls walls the edges make, with the cut and fill the earthworks give that choice', () => {
    const p = withEdge(plan, pad.id, 'walls')
    const e = earthFrom(terrain.grid, survey.boundary, earthInputs(p, survey))
    expect(cols[1].facts.cut).toBeCloseTo(e.result.cut, 6)
    expect(cols[1].facts.walls).toBeGreaterThanOrEqual(impliedWalls(survey, e).length)
    expect(cols[1].facts.walls).toBeGreaterThan(cols[0].facts.walls)
    expect(cols[1].facts.cost).toBeGreaterThan(0)
  })

  it('says each row per column, and flags what is worse than now', () => {
    const rows = changeRows(cols)
    expect(rows.map(r => r.label)).toEqual(expect.arrayContaining(['Cut · fill', 'Earth to take away', 'Retaining walls', 'Tallest wall', 'Earthworks and walls cost', 'Checks that fail']))
    const walls = rows.find(r => r.label === 'Retaining walls')!
    expect(walls.values).toHaveLength(3)
    expect(walls.worse[0]).toBe(false)
    expect(walls.worse[1]).toBe(true)
  })
})

describe('a change, before and after', () => {
  it('shows the plan as it is and as the change leaves it', () => {
    const next = { ...plan, placement: { ...plan.placement, ffl: plan.placement.ffl + 0.3 } }
    const [now, after] = previewChange(plan, next, survey, terrain, earth, emptyCosts())
    expect(now.facts).toEqual(changeFacts(plan, survey, earth, emptyCosts()))
    expect(after.facts.fill).toBeGreaterThan(now.facts.fill)
    expect(now.facts.fails).toBeNull()
    expect(changeRows([now, after]).find(r => r.label === 'Cut · fill')!.changed).toBe(true)
  })
})

describe('a painted area’s new level, typed again while its card is open', () => {
  it('shows the columns only for the level they were worked out for', () => {
    // The card's columns for RL 84.00, kept with the plan and that level.
    const worked = { plan, key: 84, cols: [] as ChangeColumn[] }
    expect(columnsFor(worked, true, plan, 84)).toBe(worked.cols)
    // Another level typed in the same field: not the first level's figures (or its plan to save),
    // but nothing until they're worked out again.
    expect(columnsFor(worked, true, plan, 83.5)).toBeNull()
    // Nor for another plan, or once the card is closed.
    expect(columnsFor(worked, true, { ...plan }, 84)).toBeNull()
    expect(columnsFor(worked, false, plan, 84)).toBeNull()
    // The edge choices' columns are of the plan alone.
    const edges = { plan, key: null, cols: worked.cols }
    expect(columnsFor(edges, true, plan, null)).toBe(edges.cols)
  })
})
