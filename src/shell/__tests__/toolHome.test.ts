// The ground's rail (Design › Ground and Driveway): its tools each open the part that goes with them,
// and the house's tools, picked there, go to Design › Plan and say so (FL-15, TI-19, TI-21).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from '../../nav/router'
import { usePlan } from '../../plan/store'
import { beginBrush, useBrush } from '../../grading/store'
import { useSafety } from '../../safety/store'
import { runAction, type ActionContext } from '../actions'
import { setStripOpen, useStrip } from '../../sectionStrip/store'
import { examplePlan } from '../../example/examplePlan'
import { earthworksTabFor, pickEarthworksTool, pickToolByKey, toolCardLabel, toolGoes } from '../toolHome'

const at = (area: 'design', tab: string, view: 'plan' | '3d' = 'plan') => useRouter.setState({ route: { kind: 'app', area, tab, view }, focus: null })
const route = () => useRouter.getState().route

beforeEach(() => {
  vi.stubGlobal('location', { hash: '' })
  vi.stubGlobal('history', { state: null, length: 1, pushState: () => {}, replaceState: () => {} })
  usePlan.getState().setTool('select')
  useBrush.setState({ on: false, picking: false })
})
afterEach(() => vi.unstubAllGlobals())

describe('the Earthworks rail', () => {
  it('knows which tools are the ground’s own', () => {
    for (const t of ['select', 'move', 'retaining', 'area', 'measure'] as const) expect(toolGoes(t, true), t).toBe('here')
    for (const t of ['wall', 'door', 'window', 'room', 'roof', 'stair', 'furniture', 'note', 'sketch'] as const) expect(toolGoes(t, true), t).toBe('design')
    expect(toolGoes('wall', false)).toBe('here')
  })

  it('opens the tab that goes with each tool, as the brush opens Ground', () => {
    expect(earthworksTabFor('move', 'retaining')).toBe('place')
    expect(earthworksTabFor('retaining', 'place')).toBe('retaining')
    expect(earthworksTabFor('driveway', 'place')).toBe('driveway')
    expect(earthworksTabFor('brush', 'place')).toBe('levelling')
    expect(earthworksTabFor('measure', 'place')).toBeNull()
    expect(earthworksTabFor('move', 'place')).toBeNull()
  })

  it('picks Driveway as the Area tool set to a driveway, on the Driveway tab', () => {
    at('design', 'ground')
    pickEarthworksTool('driveway')
    expect(usePlan.getState()).toMatchObject({ tool: 'area', areaDefault: 'driveway' })
    expect(route()).toMatchObject({ area: 'design', tab: 'driveway', view: 'plan' })
    pickEarthworksTool('move')
    expect(route()).toMatchObject({ tab: 'ground', item: 'place' })
    pickEarthworksTool('retaining')
    expect(route()).toMatchObject({ tab: 'ground', item: 'retaining' })
  })
})

describe('tool keys in Earthworks (TI-19)', () => {
  it('open the ground’s own tools on their tab', () => {
    at('design', 'ground')
    pickToolByKey('retaining')
    expect(usePlan.getState().tool).toBe('retaining')
    expect(route()).toMatchObject({ area: 'design', tab: 'ground' })
    pickToolByKey('area')
    expect(usePlan.getState()).toMatchObject({ tool: 'area', areaDefault: 'driveway' })
    pickToolByKey('measure')
    expect(route()).toMatchObject({ area: 'design', tab: 'driveway' })
  })

  it('take Design’s tools to Design › Plan and say so', () => {
    at('design', 'ground')
    beginBrush()
    pickToolByKey('wall')
    expect(usePlan.getState().tool).toBe('wall')
    expect(route()).toMatchObject({ area: 'design', tab: 'plan', view: 'plan' })
    expect(useBrush.getState().on).toBe(false)
    expect(JSON.stringify(useSafety.getState())).toMatch(/Wall draws the house, so this is Design › Plan now/)
  })

  it('leave Design alone', () => {
    at('design', 'plan')
    pickToolByKey('door')
    expect(usePlan.getState().tool).toBe('door')
    expect(route()).toMatchObject({ area: 'design', tab: 'plan' })
  })
})

describe('the tool card', () => {
  it('is titled Driveway for the rail’s Driveway, and Outdoor area in Design (TI-21)', () => {
    expect(toolCardLabel('area', 'driveway', true)).toBe('Driveway')
    expect(toolCardLabel('area', 'driveway', false)).toBe('Outdoor area')
    expect(toolCardLabel('area', 'deck', true)).toBe('Outdoor area')
    expect(toolCardLabel('retaining', 'driveway', true)).toBe('Retaining wall')
  })
})

describe('⌘K’s live section (FL-12)', () => {
  // The section needs a survey and a plan; what's in them doesn't matter here.
  const ctx = { shell: { survey: {}, terrain: {} }, toast: () => {} } as unknown as ActionContext
  beforeEach(() => usePlan.setState({ plan: examplePlan(0) }))
  afterEach(() => usePlan.setState({ plan: null }))

  it('goes to Design › Plan and shows it from an area with no live section', () => {
    useRouter.setState({ route: { kind: 'app', area: 'site', tab: 'block', view: 'plan' }, focus: null })
    setStripOpen(false)
    runAction('section-strip', ctx)
    expect(route()).toMatchObject({ area: 'design', tab: 'plan', view: 'plan' })
    expect(useStrip.getState().open).toBe(true)
  })

  it('folds or shows it where it is, in Design and Earthworks', () => {
    at('design', 'ground')
    setStripOpen(true)
    runAction('section-strip', ctx)
    expect(route()).toMatchObject({ area: 'design', tab: 'ground' })
    expect(useStrip.getState().open).toBe(false)
  })
})
