// Design › Ground › Cut and fill while a change's earthworks are still being worked out: the numbers
// stay with the plan the earthworks on show belong to, marked as updating, and the fields show
// the plan as it is now. The example project.

import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { edgeOf, withEdge } from '../../plan/edges'
import type { Plan } from '../../plan/model'
import { useHeld } from '../../plan/settled'
import { usePlan } from '../../plan/store'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { loadParts } from '../../shell/lazily'
import { parseProjectFile } from '../../share/project'
import { CutFillPanel } from '../CutFillPanel'
import { levelledThings } from '../things'

beforeAll(loadParts)

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const held = opened.plan
const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(held, survey))
const pad = levelledThings(held, earth).find(t => t.kind === 'pad' && t.choice)!
// The change: the ground floor renamed, and the house pad's edges set to Walls.
const ground = held.levels.find(l => l.id === pad.of)!
const live: Plan = withEdge({ ...held, levels: held.levels.map(l => (l.id === ground.id ? { ...l, name: 'Lower floor' } : l)) }, pad.id, 'walls')

/** The panel as the page draws it, with the plan open and the plan held for the earthworks on show. */
function panel(open: Plan, holding: Plan | null): string {
  usePlan.getState().load(open)
  Object.assign(usePlan.getInitialState(), usePlan.getState())
  Object.assign(useHeld.getInitialState(), { plan: holding })
  return renderToStaticMarkup(<CutFillPanel plan={open} survey={survey} terrain={terrain} earth={earth} />)
}

describe('Cut and fill while new earthworks are on their way', () => {
  afterAll(() => Object.assign(useHeld.getInitialState(), { plan: null }))

  it('keeps the numbers with the plan the earthworks belong to, marked as updating', () => {
    const html = panel(live, held)
    expect(html).toMatch(/class="cf-things updating"[^>]*aria-busy="true"/)
    expect(html).toContain(`${ground.name} pad`)
    expect(html).not.toContain('Lower floor pad')
  })

  it('shows the edge choice as it is now', () => {
    const html = panel(live, held)
    expect(html).toMatch(/<option value="walls" selected="">/)
  })

  it('once they arrive, shows the plan as it is, not marked', () => {
    const html = panel(held, null)
    expect(html).toContain('class="cf-things"')
    expect(html).not.toContain('aria-busy')
    expect(edgeOf(held, pad.id)).not.toBe('walls')
    expect(html).toContain(`<option value="${edgeOf(held, pad.id)}" selected="">`)
  })
})
