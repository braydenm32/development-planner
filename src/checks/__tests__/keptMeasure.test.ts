// What the checks measure, kept for the last design: when only the trees change (one added or
// moved on Site › Existing features), the rest is used again and the answer is the one measuring afresh
// gives. The example project, with made-up trees by the house.

import { beforeEach, describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { evaluateEarthworks, prepareEarthworks } from '../../lib/earthworks'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { earthworksOf, normalizePlan, type Plan } from '../../plan/model'
import { earthworksPlatforms } from '../../plan/platforms'
import { earthworksBarriers } from '../../plan/__tests__/helpers'
import { forgetMeasure, keptMeasure, measureKept } from '../kept'
import { measure, type Measures } from '../measure'
import { runChecks } from '../rules'
import type { CheckTree } from '../types'
import { PLACEMENT, site } from './sample'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const plan = opened.plan
const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
const [x, y] = survey.boundary[0]
const gum: CheckTree = { id: 'gum', label: 'T1', at: [x + 3, y + 3], trunk: 0.5, remove: false }
const box: CheckTree = { id: 'box', label: 'T2', at: [x + 6, y + 4], trunk: 0.3, remove: false }
const design = (trees: CheckTree[]) => ({ plan, survey, terrain, earth, trees, dem: false })

describe('the checks’ measures, kept', () => {
  beforeEach(() => forgetMeasure())

  it('a new tree uses the rest again and measures the same as afresh', () => {
    const first = keptMeasure(design([gum]))
    for (const trees of [[gum, box], [{ ...gum, at: [x + 4, y + 2] as [number, number] }], []]) {
      const got = keptMeasure(design(trees))
      expect(got.edges).toBe(first.edges)
      expect(got.earth).toBe(first.earth)
      expect(got).toEqual(measure(design(trees)))
      expect(measureKept(design(trees))).toBe(true)
    }
  })

  it('another design is measured afresh', () => {
    const first = keptMeasure(design([gum]))
    const moved = { ...plan, placement: { ...plan.placement, ffl: plan.placement.ffl + 0.2 } }
    const input = { ...design([gum]), plan: moved }
    const got = keptMeasure(input)
    expect(got.edges).not.toBe(first.edges)
    expect(got).toEqual(measure(input))
  })
})

describe('a tree added beside a drive the earthworks wall in', () => {
  beforeEach(() => forgetMeasure())

  it('keeps the walls nobody has drawn yet in the car’s way', () => {
    // The made-up block: the patio made a driveway out past the house, with vertical cut edges.
    const s = site()
    const base = normalizePlan({ ...garageFloor(), name: 'Sample house', placement: PLACEMENT })
    const drive = base.areas.map(a => ({ ...a, kind: 'driveway' as const, pts: [[0.3, 10.605], [8, 10.605], [8, 30.2], [0.3, 30.2]] as [number, number][] }))
    let p: Plan = { ...base, areas: drive, checks: { pathway: 'da', battleAxe: false, councils: { wollongong: true } } }
    p = { ...p, earthworks: { ...earthworksOf(p), margin: 0.5, cutBatter: 0, fillBatter: 2 } }
    const platforms = earthworksPlatforms(p, s.survey.origin)
    const prep = prepareEarthworks(s.terrain.grid, s.survey.boundary, platforms, earthworksOf(p), earthworksBarriers(p, s.survey.origin))
    const input = (trees: CheckTree[]) => ({ plan: p, survey: s.survey, terrain: s.terrain, earth: { prep, result: evaluateEarthworks(prep), platforms }, trees, dem: false })
    const implied = (ms: Measures) => ms.swept!.flatMap(w => w.site.obstacles.filter(o => o.implied)).length
    const swept = (ms: Measures) => runChecks(ms, 'da', 'wollongong').find(r => r.id === 'drive-swept')!.status
    const one = input([])
    const first = keptMeasure(one)
    expect(implied(first)).toBe(10)
    const [x, y] = s.survey.boundary[0]
    const withTree = { ...one, trees: [{ id: 't', label: 'T1', at: [x + 1, y + 1] as [number, number], trunk: 0.3, remove: false }] }
    const kept = keptMeasure(withTree)
    expect(kept.edges).toBe(first.edges)
    expect(implied(kept)).toBe(10)
    expect(swept(kept)).toBe(swept(measure(withTree)))
    expect(swept(kept)).toBe('fail')
  })
})
