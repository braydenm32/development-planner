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
import { earthworksTabFor, pickEarthworksTool, pickToolByKey, toolCardLabel, toolDone, toolGoes, toolOnRail } from '../toolHome'
import { currentToolDefaults } from '../../plan/toolDefaults'
import { useParts } from '../parts'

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

  it('says where a rail tool went, with the way back, as the brush does (GROUND-8)', () => {
    at('design', 'ground')
    useParts.setState({ ground: 'levelling' })
    pickEarthworksTool('retaining')
    const toast = useSafety.getState().toast!
    expect(toast.text).toBe('Retaining wall: you’re now in Design › Ground › Retaining walls.')
    expect(toast.link?.label).toBe('Back')
    pickEarthworksTool('move')
    expect(useSafety.getState().toast?.text).toBe('Move house: you’re now in Design › Ground › Place.')
    pickEarthworksTool('driveway')
    expect(useSafety.getState().toast?.text).toBe('Driveway: you’re now in Design › Driveway.')
    // A tool whose part is already showing says nothing.
    useSafety.setState({ toast: null })
    pickEarthworksTool('driveway')
    expect(useSafety.getState().toast).toBeNull()
  })
})

describe('the Outdoor area tool’s type', () => {
  // An audit builder's next area after a concrete slab came out as a driveway: the ground's
  // Driveway button (or A on the ground's tabs) used to set the Area tool's own type and leave it.
  it('never falls back to Driveway by itself after the ground’s Driveway button', () => {
    at('design', 'plan')
    usePlan.getState().setAreaDefault('slab')
    at('design', 'ground')
    pickToolByKey('area')
    expect(usePlan.getState()).toMatchObject({ tool: 'area', areaDefault: 'driveway' })
    // Saved with the project as the type picked, not the driveway drawn for now.
    expect(currentToolDefaults().areaDefault).toBe('slab')
    // Leaving the ground's tabs with the tool still in hand: the Outdoor area tool is a slab again.
    at('design', 'plan')
    expect(usePlan.getState()).toMatchObject({ tool: 'area', areaDefault: 'slab' })
  })

  it('goes back to its own type once the tool is put down', () => {
    at('design', 'plan')
    usePlan.getState().setAreaDefault('deck')
    at('design', 'ground')
    pickEarthworksTool('driveway')
    usePlan.getState().setTool('select')
    expect(usePlan.getState()).toMatchObject({ areaDefault: 'deck', areaReturn: null })
  })

  it('keeps a type picked on the card while drawing driveways', () => {
    at('design', 'ground')
    usePlan.getState().setAreaDefault('garden')
    pickEarthworksTool('driveway')
    usePlan.getState().setAreaDefault('slab')
    usePlan.getState().setTool('select')
    expect(usePlan.getState().areaDefault).toBe('slab')
    // A driveway picked as the type stays one.
    usePlan.getState().setAreaDefault('driveway')
    pickEarthworksTool('driveway')
    usePlan.getState().setTool('select')
    expect(usePlan.getState().areaDefault).toBe('driveway')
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
    expect(JSON.stringify(useSafety.getState())).toMatch(/Wall is drawn on Design › Plan, so you are there now\. Its Done takes you back to Ground\./)
  })

  it('say the truth for a yard tool: a fence is drawn on Design › Plan, it does not draw the house', () => {
    at('design', 'ground')
    pickToolByKey('fence')
    expect(usePlan.getState().tool).toBe('fence')
    expect(route()).toMatchObject({ area: 'design', tab: 'plan', view: 'plan' })
    const said = JSON.stringify(useSafety.getState())
    expect(said).toMatch(/Fence is drawn on Design › Plan, so you are there now\. Its Done takes you back to Ground\./)
    expect(said).not.toMatch(/draws the house/)
  })

  it('come back to the panel they were pressed in with the tool’s Done', () => {
    useRouter.setState({ route: { kind: 'app', area: 'design', tab: 'ground', view: 'plan', item: 'levelling', level: 'level_ground' }, focus: null })
    pickToolByKey('wall')
    expect(route()).toMatchObject({ area: 'design', tab: 'plan' })
    toolDone()
    expect(usePlan.getState().tool).toBe('select')
    expect(route()).toMatchObject({ area: 'design', tab: 'ground', item: 'levelling', view: 'plan' })
    // From Driveway, back to Driveway.
    at('design', 'driveway')
    pickToolByKey('roof')
    expect(JSON.stringify(useSafety.getState())).toMatch(/Its Done takes you back to Driveway\./)
    toolDone()
    expect(route()).toMatchObject({ area: 'design', tab: 'driveway' })
  })

  it('stay put on Done once they have gone somewhere else since, or were picked in Design', () => {
    at('design', 'ground')
    pickToolByKey('wall')
    at('design', 'roofs')
    at('design', 'plan')
    toolDone()
    expect(route()).toMatchObject({ area: 'design', tab: 'plan' })
    // Picked on Design › Plan: Done only puts the tool down.
    pickToolByKey('door')
    toolDone()
    expect(usePlan.getState().tool).toBe('select')
    expect(route()).toMatchObject({ area: 'design', tab: 'plan' })
  })

  it('leave Design alone', () => {
    at('design', 'plan')
    pickToolByKey('door')
    expect(usePlan.getState().tool).toBe('door')
    expect(route()).toMatchObject({ area: 'design', tab: 'plan' })
  })
})

describe('a tool in hand when the rail changes', () => {
  it('is put down when the new rail has no button for it', () => {
    at('design', 'plan')
    usePlan.getState().setTool('wall')
    // The Ground tab clicked with Wall in hand: the ground's rail has no Wall, so nothing is held.
    at('design', 'ground')
    expect(usePlan.getState().tool).toBe('select')
    // Move the house is only on the ground's rail.
    pickEarthworksTool('move')
    at('design', 'roofs')
    expect(usePlan.getState().tool).toBe('select')
    // An outdoor area that isn't a driveway has no button on the ground's rail either.
    at('design', 'plan')
    usePlan.getState().setAreaDefault('deck')
    usePlan.getState().setTool('area')
    at('design', 'driveway')
    expect(usePlan.getState().tool).toBe('select')
  })

  it('stays in hand where both rails have it, and between tabs that share a rail', () => {
    at('design', 'plan')
    usePlan.getState().setTool('retaining')
    at('design', 'ground')
    expect(usePlan.getState().tool).toBe('retaining')
    at('design', 'plan')
    expect(usePlan.getState().tool).toBe('retaining')
    usePlan.getState().setTool('wall')
    at('design', 'floors')
    expect(usePlan.getState().tool).toBe('wall')
    usePlan.getState().setTool('measure')
    at('design', 'ground')
    expect(usePlan.getState().tool).toBe('measure')
  })

  it('knows which tools each rail can light', () => {
    expect(toolOnRail('wall', 'slab', true)).toBe(false)
    expect(toolOnRail('fence', 'slab', true)).toBe(false)
    expect(toolOnRail('area', 'driveway', true)).toBe(true)
    expect(toolOnRail('area', 'slab', true)).toBe(false)
    expect(toolOnRail('move', 'slab', false)).toBe(false)
    expect(toolOnRail('fence', 'slab', false)).toBe(true)
    expect(toolOnRail('select', 'slab', true)).toBe(true)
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
