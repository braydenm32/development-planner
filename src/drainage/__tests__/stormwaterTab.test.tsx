// Review › Stormwater says where the street side came from once it is set. Made-up sample block
// and made-up garage floor only.

import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { normalizePlan, type Plan } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { ShellContext, type ShellData } from '../../shell/context'
import { StormwaterTab } from '../StormwaterTab'

const doc = parseDxf(readFileSync(new URL('../../../samples/sample-block.dxf', import.meta.url), 'utf8'))
const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
const terrain = buildTerrain(survey)
const plan = normalizePlan({ ...garageFloor(), placement: { e: 5006, n: 8004, rotation: 0, ffl: 45.5 } })

/** The tab as the words a person reads. */
function shown(p: Plan): string {
  usePlan.getState().load(p)
  Object.assign(usePlan.getInitialState(), usePlan.getState())
  const data = { survey, terrain, earth: null } as unknown as ShellData
  const html = renderToStaticMarkup(
    <ShellContext.Provider value={data}>
      <StormwaterTab />
    </ShellContext.Provider>,
  )
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&rsquo;/g, '’')
    .replace(/\s+/g, ' ')
    .trim()
}

const SAID = 'Street side as set for the plan (Site › Block, or Review › Checks › Lot facts): the driveway’s crossing uses the same side.'

describe('Review › Stormwater', () => {
  it('says where the street side came from once it is set, and nothing before', () => {
    expect(shown(plan)).not.toContain('Street side as set')
    expect(shown({ ...plan, checks: { pathway: 'cdc', battleAxe: false, frontEdge: 2 } })).toContain(SAID)
  })
})
