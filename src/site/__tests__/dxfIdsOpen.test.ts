// An old project, saved while every tree on a DXF layer had one id, opening in this app: through
// the same session, records and undo history the app uses. Made-up DXFs and coordinates only.

import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { dxf, point, text } from '../../lib/__tests__/fixtures'
import type { LayerRole } from '../../lib/survey'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { ensureProjects, projectActions, projectsNow } from '../../projects/session'
import { useSafety } from '../../safety/store'
import { projectFileText } from '../../share/project'
import { undoTarget } from '../../shell/undoTarget'
import { startSiteRecords } from '../persist'
import { allFeatures, emptySiteData, SITE_KIND, useSiteStore, type SiteData } from '../store'

const roles: Record<string, LayerRole> = { TREES: 'tree', NOTES: 'ignore' }
const dxfText = dxf([
  point('TREES', [500, 500, 0]),
  point('TREES', [510, 500, 0]),
  point('TREES', [520, 500, 0]),
  text('NOTES', [500.5, 500.5, 0], 'T1'),
  text('NOTES', [510.5, 500.5, 0], 'T2'),
  text('NOTES', [520.5, 500.5, 0], 'T3'),
])
const survey = { fileName: 'made-up.dxf', dxfText, roles }
// A second DXF with two trees on its own TREES layer.
const extraText = dxf([point('TREES', [600, 600, 0]), point('TREES', [610, 600, 0])])

/** As the old app saved it: one record for the layer, under the id all three trees had. */
const oldData = (): SiteData => ({ ...emptySiteData(), edits: { 'dxf:TREES:0': { trunk: 0.4, remove: true } } })

const site = () => useSiteStore.getState()
const trees = () => allFeatures({ data: site().data, main: { dxfText, roles }, extraDxfText: site().extraDxfText }).filter(f => f.type === 'tree')
const stored = async (id: string) => ((await projectActions.read(id)) ?? {})[SITE_KIND] as { data: SiteData } | undefined

async function settled() {
  for (let i = 0; i < 200; i++) {
    if (site().loaded) return
    await new Promise(r => setTimeout(r, 10))
  }
  throw new Error('site features never loaded')
}

/** Past the save delay, and through the write queue. */
async function saved() {
  await new Promise(r => setTimeout(r, 450))
  await projectActions.flush()
}

const TREES_NOTE = 'Changes to trees on layer TREES were applied to all 3 trees because of an error, now fixed. Check each tree’s trunk size and removal mark.'

beforeEach(() => useSafety.setState({ toast: null }))

describe('an old project with changes to its trees', () => {
  it('opens with every tree on the layer as it showed, says so once, and has no undo steps with the old ids', async () => {
    await ensureProjects()
    // A step from before: the trees as they were before the removal mark.
    const before: SiteData = { ...emptySiteData(), edits: { 'dxf:TREES:0': { trunk: 0.4 } } }
    const history = {
      version: 1,
      past: [],
      present: garageFloor(),
      future: [],
      site: { past: [before], present: oldData(), future: [] },
      order: { done: ['site'], undone: [] },
    }
    // Open before the site records start, as at start-up: they are read after it.
    const meta = await projectActions.create({ survey, plan: garageFloor(), site: { version: 1, data: oldData() }, history })
    startSiteRecords()
    await settled()
    for (let i = 0; i < 100 && !site().data.dxfIds; i++) await new Promise(r => setTimeout(r, 10))

    expect(trees().map(t => [t.label, t.trunk, t.remove])).toEqual([
      ['T1', 0.4, true],
      ['T2', 0.4, true],
      ['T3', 0.4, true],
    ])
    expect(useSafety.getState().toast).toMatchObject({ text: TREES_NOTE, project: true })
    // Not a step of its own, and Undo can't go back to the old ids.
    expect(site().past).toEqual([])
    expect(undoTarget('undo').kind).toBeNull()

    await saved()
    const data = (await stored(meta.id))!.data
    expect(data.dxfIds).toBe(2)
    expect(Object.keys(data.edits)).toHaveLength(3)
    expect(data.edits['dxf:TREES:0']).toBeUndefined()

    // Opened again: nothing more to do, nothing said, and the saved history's old steps stay out.
    useSafety.setState({ toast: null })
    await projectActions.open(meta.id)
    await settled()
    await saved()
    expect(useSafety.getState().toast).toBeNull()
    expect(site().data).toEqual(data)
    expect(site().past).toEqual([])
    expect(trees().every(t => t.trunk === 0.4 && t.remove)).toBe(true)
  })

  it('moves the second DXF’s changes too, once its file is in', async () => {
    const data: SiteData = {
      ...oldData(),
      edits: { ...oldData().edits, 'dxf2:TREES:0': { remove: true } },
      extraDxf: { fileName: 'arborist.dxf', roles: { TREES: 'tree' } },
    }
    await projectActions.create({ survey, site: { version: 1, data }, 'site-files': { version: 1, extraDxfText: extraText, drawings: {} } })
    await settled()
    expect(site().extraDxfText).toBe(extraText)
    expect(trees().filter(t => t.id.startsWith('dxf2:')).map(t => t.remove)).toEqual([true, true])
    expect(useSafety.getState().toast?.text).toBe(
      'Changes to trees on layers TREES (3 trees) and TREES in arborist.dxf (2 trees) were applied to every tree on the layer because of an error, now fixed. Check each tree’s trunk size and removal mark.',
    )
  })

  it('opens from an old project file the same way', async () => {
    const meta = await projectActions.openFile(projectFileText(survey, garageFloor(), { data: oldData() }))
    await settled()
    expect(projectsNow().currentId).toBe(meta.id)
    expect(trees().map(t => [t.trunk, t.remove])).toEqual([
      [0.4, true],
      [0.4, true],
      [0.4, true],
    ])
    expect(useSafety.getState().toast?.text).toBe(TREES_NOTE)
  })

  it('leaves a project with nothing under the old ids as it was', async () => {
    const meta = await projectActions.create({ survey, site: { version: 1, data: emptySiteData() } })
    await settled()
    await saved()
    expect(site().data.dxfIds).toBeUndefined()
    expect(useSafety.getState().toast).toBeNull()
    expect((await stored(meta.id))!.data).toEqual(emptySiteData())
  })
})
