// Review › BASIX's pool: a drawn pool is offered as the answer (review-09), and the answer is a list
// like the others, so the item has one tick box (review-17).

import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { newFurniture } from '../../plan/furniture'
import { normalizePlan, type Plan } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { ShellContext, type ShellData } from '../../shell/context'
import { BasixTab } from '../BasixTab'

const doc = parseDxf(readFileSync(new URL('../../../samples/sample-block.dxf', import.meta.url), 'utf8'))
const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
const terrain = buildTerrain(survey)
const plan = normalizePlan({ ...garageFloor(), placement: { e: 5006, n: 8004, rotation: 0, ffl: 45.5 } })
const draws = (kind: string, basix?: Plan['basix']): Plan => ({ ...plan, furniture: [newFurniture(kind, 'level_ground', [14, 3], 0)!], ...(basix ? { basix } : {}) })

function shown(p: Plan): string {
  usePlan.getState().load(p)
  Object.assign(usePlan.getInitialState(), usePlan.getState())
  return renderToStaticMarkup(
    <ShellContext.Provider value={{ survey, terrain, earth: null } as unknown as ShellData}>
      <BasixTab />
    </ShellContext.Provider>,
  )
}

describe('the pool in the BASIX list', () => {
  it('offers a drawn pool until it is the answer', () => {
    expect(shown(draws('pool'))).toMatch(/The plan draws a pool\. ?<button[^>]*>Use it/)
    expect(shown(draws('pool', { pool: true }))).not.toContain('The plan draws a pool')
    expect(shown(plan)).not.toContain('The plan draws a pool')
  })

  it('has one tick box, and a list for the answer', () => {
    const html = shown(draws('pool', { pool: true }))
    const row = html.slice(html.lastIndexOf('<li', html.indexOf('Pool or spa')))
    const item = row.slice(0, row.indexOf('</li>'))
    expect(item.match(/type="checkbox"/g)).toHaveLength(1)
    expect(item).toMatch(/<select/)
    expect(item).toContain('Its size')
  })

  it('offers a drawn split system for heating as well as cooling', () => {
    expect(shown(draws('ac-outdoor')).match(/Use reverse-cycle/g)).toHaveLength(2)
    expect(shown(draws('ac-outdoor', { heating: 'gas' })).match(/Use reverse-cycle/g)).toHaveLength(1)
  })
})
