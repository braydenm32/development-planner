// Before and after on Design › Ground › Levelling (NU-02, NU-06, FL-04, NU-07): the three edge
// choices for the example's house pad side by side, each from the helpers the rest of the app
// uses, and a painted area's new level before and after, shown only for the level typed. Nothing
// changes the open plan.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { estimate } from '../../costs/estimate'
import { feeContextOf } from '../../costs/govFees'
import { emptyCosts } from '../../costs/model'
import { quantitiesFor } from '../../costs/useEstimate'
import { exampleProjectText } from '../../example/exampleProject'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { withEdge } from '../../plan/edges'
import { normalizePlan, type Plan } from '../../plan/model'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { changeFacts, changeRows, columnsFor, compareEdges, previewChange, type ChangeColumn, type ChangeFacts } from '../previewFigures'
import { impliedWalls } from '../implied'
import { levelledThings } from '../things'
import { earthworksCost } from '../verdict'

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

describe('the cost row', () => {
  it('writes money as the estimate does: thousands commas, and a true minus for a credit', () => {
    const facts = (cost: number): ChangeFacts => ({ cut: 0, fill: 0, net: 0, away: 0, bringIn: 0, walls: 0, wallLength: 0, tallestWall: 0, cost, batters: null, fails: null })
    const cols: ChangeColumn[] = [
      { key: 'now', label: 'Now', plan, facts: facts(12345.6), now: true },
      { key: 'after', label: 'After', plan, facts: facts(-5), now: false },
    ]
    expect(changeRows(cols).find(r => r.label === 'Earthworks and walls cost')!.values).toEqual(['$12,346', '−$5'])
  })
})

describe('the earthworks and walls cost', () => {
  // The made-up garage floor on the made-up sample block, with a 7 m concrete path whose digging
  // and base the estimate counts with the house's cut and fill.
  const doc = parseDxf(readFileSync(new URL('../../../samples/sample-block.dxf', import.meta.url), 'utf8'))
  const block = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
  const ground = buildTerrain(block)
  const slab = normalizePlan({ ...garageFloor(), placement: { e: 5006, n: 8004, rotation: 0, ffl: 45.5 } })
  const withPath = (width: number): Plan => ({ ...slab, landscape: [{ id: 'land_path', kind: 'path', pts: [[5002, 7996], [5002, 8003]], width, paving: 'concrete' }] })

  it.each([
    ['no path', slab],
    ['a path 1.2 m wide', withPath(1.2)],
    ['a path 3 m wide', withPath(3)],
  ])('is the estimate’s, with the landscaping counted too (%s)', (_n, p) => {
    const e = earthFrom(ground.grid, block.boundary, earthInputs(p, block))
    const est = estimate(quantitiesFor(p, block, ground, e), emptyCosts(), feeContextOf(p))
    expect(changeFacts(p, block, e, emptyCosts()).cost).toBeCloseTo(earthworksCost(est)!.total, 6)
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
