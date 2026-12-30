// Design › Sections says at what scale its drawings print, without naming a paper the PDF may not
// use: the plan set draws them on the paper chosen for it (A3 or A4), at 1:100 where they fit and
// smaller where they don't (src/sections/sheets.ts).

import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { normalizePlan, type SectionLine } from '../../plan/model'
import { SectionsTab } from '../SectionsTab'

const doc = parseDxf(readFileSync(new URL('../../../samples/sample-block.dxf', import.meta.url), 'utf8'))
const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
const terrain = buildTerrain(survey)
const plan = normalizePlan({ ...garageFloor(), name: 'Sample house' })

let sections: SectionLine[] = []
vi.mock('../../shell/useSite', () => ({ useLoaded: () => ({ plan: { ...plan, sections }, survey, terrain, earth: null }) }))
const read = () => renderToStaticMarkup(<SectionsTab />).replace(/<[^>]+>/g, '')

describe('Design › Sections', () => {
  it('says the drawings print at 1:100 where they fit on the PDF’s paper, without naming one', () => {
    const text = read()
    expect(text).toContain('Sections and elevations print as extra sheets in the PDF plans, at 1:100 where they fit on the paper chosen there, otherwise at a smaller scale.')
    expect(text).not.toMatch(/A3|A4/)
  })

  it('says so when a section line misses the block and the house, instead of an empty drawing', () => {
    sections = [{ id: 'far', label: 'A', a: [500, 0], b: [510, 0] }]
    expect(read()).toContain('This line doesn’t cross the block or the house. Delete it, or draw another.')
    sections = [{ id: 'near', label: 'A', a: [-4, 4], b: [14, 4] }]
    expect(read()).not.toContain('doesn’t cross')
    sections = []
  })
})
