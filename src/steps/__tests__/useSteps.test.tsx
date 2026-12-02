// Check everything lists the plan's questions as the plan's question tray asks them, the question
// about a raised floor's open sides too. On the example project (a made-up house on the made-up
// sample block).

import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { useFlow } from '../../flow/store'
import { usePlan } from '../../plan/store'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import type { Loaded } from '../../shell/useSite'
import type { Step } from '../model'
import { useSteps } from '../useSteps'

const opened = parseProjectFile(exampleProjectText())
const site = readSite(opened.survey)
const d = { plan: opened.plan, survey: site.survey, terrain: site.terrain, earth: null, layers: [], project: opened.survey } as unknown as Loaded

/** The steps as Check everything has them: the same hook, read in a render (which reads each store's first state). */
function stepsNow(): Step[] {
  let out: Step[] = []
  const Probe = () => {
    out = useSteps(d)
    return null
  }
  renderToStaticMarkup(<Probe />)
  return out
}

const setFlow = (patch: Partial<ReturnType<typeof useFlow.getState>>) => {
  useFlow.setState(patch)
  Object.assign(useFlow.getInitialState(), patch)
}

describe('Check everything’s questions', () => {
  afterEach(() => setFlow({ edges: null }))

  it('lists the question about which sides of a raised floor are open, under Ground & walls', () => {
    usePlan.getState().load(opened.plan)
    const level = opened.plan.levels[0].id
    const ground = () => stepsNow().find(s => s.id === 'ground')!
    expect(ground().items.some(i => i.go.to === 'question' && i.go.id.startsWith('edges:'))).toBe(false)
    setFlow({ edges: { space: { level, keys: [] }, pad: `pad-${level}`, seated: 4.2, open: 6.8 } })
    const item = ground().items.find(i => i.id === `q:edges:pad-${level}`)
    expect(item).toBeDefined()
    expect(item!.text).toBe('The room: slope and fill its open sides?')
    expect(item!.go).toEqual({ to: 'question', id: `edges:pad-${level}` })
  })
})
