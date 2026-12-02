// What the checks measure, kept for the last design: when only the trees change (one added or
// moved on Site › Features), the rest is used again and the answer is the one measuring afresh
// gives. The example project, with made-up trees by the house.

import { beforeEach, describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { forgetMeasure, keptMeasure, measureKept } from '../kept'
import { measure } from '../measure'
import type { CheckTree } from '../types'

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
