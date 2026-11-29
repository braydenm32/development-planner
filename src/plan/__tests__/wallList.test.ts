import { describe, expect, it } from 'vitest'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import type { WallSuggestion } from '../../grading/suggest'
import { needsEngineer } from '../../checks/engineer'
import { toSite, type Plan, type Wall } from '../model'
import { retainingProfiles } from '../retaining'
import { retainingNames } from '../wallNames'
import { typedEnd, typedStarts, wallCounts, wallRows } from '../wallList'
import { garageFloor } from './fixtures'

function setup() {
  const doc = parseDxf(planeSurvey())
  const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
  const terrain = buildTerrain(survey)
  const plan: Plan = { ...garageFloor(), placement: { e: 1006, n: 1006, rotation: 0, ffl: 84 } }
  return { plan, survey, terrain }
}

const rw = (id: string, a: [number, number], b: [number, number]): Wall => ({ id, level: 'level_ground', a, b, thickness: 0.2, kind: 'retaining' })

/** A suggestion along a line given in the house frame. */
function suggestion(plan: Plan, origin: [number, number], key: string, a: [number, number], b: [number, number], height: number, rule: WallSuggestion['rule'] = 'tall'): WallSuggestion {
  const A = toSite(a, plan.placement, origin)
  const B = toSite(b, plan.placement, origin)
  return { key, source: 'house', kind: 'cut', rule, path: [A, B], a: A, b: B, level: 83, height, face: height * 5, why: 'Because', engineer: needsEngineer(height) }
}

describe('Earthworks › Walls lists every wall in one list', () => {
  it('drawn, suggested and implied together, tallest first, named by one scheme', () => {
    const { plan: base, survey, terrain } = setup()
    const plan = { ...base, walls: [...base.walls, rw('rw', [-1, 17], [10, 17])] }
    const drawn = retainingProfiles(plan, survey.origin, terrain.grid)
    const tall = suggestion(plan, survey.origin, 's1', [-3, -2], [-3, 12], 2)
    const low = suggestion(plan, survey.origin, 's2', [12, -2], [12, 12], 0.01, 'implied')
    const rows = wallRows(plan, survey, drawn, [tall], [low])
    expect(rows.map(r => r.kind)).toEqual(['suggested', 'drawn', 'implied'])
    expect(rows.map(r => r.height)).toEqual([...rows.map(r => r.height)].sort((x, y) => y - x))
    // A drawn wall keeps the name the checks give it.
    expect(rows.find(r => r.kind === 'drawn')!.name).toBe(retainingNames(plan, survey).get('rw'))
    // A suggested one is named the same way, by where it is.
    expect(rows[0].name).toMatch(/^West (boundary |yard )?wall/)
    expect(rows[0].kind !== 'drawn' && rows[0].length).toBeCloseTo(14, 6)
  })

  it('counts drawn, suggested and implied walls apart (FL-08)', () => {
    const { plan: base, survey, terrain } = setup()
    const plan = { ...base, walls: [...base.walls, rw('rw', [-1, 17], [10, 17])] }
    const rows = wallRows(plan, survey, retainingProfiles(plan, survey.origin, terrain.grid), [suggestion(plan, survey.origin, 's1', [-3, -2], [-3, 12], 2)], [])
    const c = wallCounts(rows, needsEngineer)
    expect(c.drawn).toMatchObject({ n: 1 })
    expect(c.drawn.length).toBeCloseTo(11, 6)
    expect(c.suggested).toMatchObject({ n: 1, tall: 1 })
    expect(c.implied.n).toBe(0)
  })
})

describe('adding a retaining wall by typing (AP-02)', () => {
  it('starts at a corner of the house or the free end of a wall, and runs the length and way typed', () => {
    const { plan: base, survey } = setup()
    const plan = { ...base, walls: [...base.walls, rw('rw', [-1, 17], [10, 17])] }
    const starts = typedStarts(plan, survey, 'level_ground')
    expect(starts.some(s => /^The house’s north-west corner/.test(s.label))).toBe(true)
    expect(starts.filter(s => s.id.startsWith('end:')).map(s => s.at)).toEqual([[10, 17], [-1, 17]])
    // 5 m towards the east from the wall's end, on a house square to north.
    expect(typedEnd(plan, survey, [10, 17], 5, 90)).toEqual([15, 17])
    expect(typedEnd(plan, survey, [10, 17], 5, 0)).toEqual([10, 22])
    // Turned 90°: east on the site is down the house's own y.
    const turned = { ...plan, placement: { ...plan.placement, rotation: 90 } }
    const e = typedEnd(turned, survey, [0, 0], 5, 90)
    expect(e[0]).toBeCloseTo(0, 6)
    expect(e[1]).toBeCloseTo(-5, 6)
  })
})

// TI-15: a run that turns a corner can't name its sides by one compass way; it names them by the bend.
describe('a new run that turns a corner', () => {
  it('has an inside and an outside, the same for every piece', async () => {
    const { runBend } = await import('../../components/RetainingWallPanel')
    // South 5 m, then east 3 m: a left turn, so the left side is the inside of the bend.
    expect(runBend([{ a: [0, 0], b: [0, -5] }, { a: [0, -5], b: [3, -5] }])).toBe('left')
    expect(runBend([{ a: [0, 0], b: [0, -5] }, { a: [0, -5], b: [-3, -5] }])).toBe('right')
    expect(runBend([{ a: [0, 0], b: [0, -5] }])).toBeNull()
  })
})
