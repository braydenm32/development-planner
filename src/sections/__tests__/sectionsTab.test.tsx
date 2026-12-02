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
import { normalizePlan } from '../../plan/model'
import { SectionsTab } from '../SectionsTab'

const doc = parseDxf(readFileSync(new URL('../../../samples/sample-block.dxf', import.meta.url), 'utf8'))
const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
const terrain = buildTerrain(survey)
const plan = normalizePlan({ ...garageFloor(), name: 'Sample house' })

vi.mock('../../shell/useSite', () => ({ useLoaded: () => ({ plan, survey, terrain, earth: null }) }))

describe('Design › Sections', () => {
  it('says the drawings print at 1:100 where they fit on the PDF’s paper, without naming one', () => {
    const text = renderToStaticMarkup(<SectionsTab />).replace(/<[^>]+>/g, '')
    expect(text).toContain('Sections and elevations print as extra sheets in the PDF plans, at 1:100 where they fit on the paper chosen there, otherwise at a smaller scale.')
    expect(text).not.toMatch(/A3|A4/)
  })
})
