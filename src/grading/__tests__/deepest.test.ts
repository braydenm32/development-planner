// The deepest cut and fill (NU-13): never shallower than the grid's, nor than a cut wall that holds
// the levelled ground back.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { withEdge } from '../../plan/edges'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { deepestCutFill } from '../deepest'
import { impliedWalls } from '../implied'
import { levelledThings } from '../things'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)

describe('the deepest cut and fill', () => {
  it('is at least the grid’s', () => {
    const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(opened.plan, survey))
    const d = deepestCutFill(opened.plan, survey, earth)
    expect(d.cut).toBeGreaterThanOrEqual(earth.result.maxCut)
    expect(d.fill).toBeGreaterThanOrEqual(earth.result.maxFill)
  })

  it('is at least as deep as the tallest cut wall the edges make', () => {
    const e0 = earthFrom(terrain.grid, survey.boundary, earthInputs(opened.plan, survey))
    const pad = levelledThings(opened.plan, e0).find(t => t.kind === 'pad' && t.choice)!
    const plan = withEdge(opened.plan, pad.id, 'walls')
    const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
    const cutWalls = impliedWalls(survey, earth).filter(w => !w.step && w.kind === 'cut')
    expect(cutWalls.length).toBeGreaterThan(0)
    expect(deepestCutFill(plan, survey, earth).cut).toBeGreaterThanOrEqual(Math.max(...cutWalls.map(w => w.height)))
  })
})
