// When the desktop app writes the open project's file in the projects folder: a few seconds after
// the last save to that project that changes what the file holds (the plan, the survey's layers,
// the DA details and the rest), told apart by the project's id, and not for a save of settings the
// file doesn't carry. The real session (on a stand-in IndexedDB); the writing itself stood in for.

import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const written: string[] = []
vi.mock('../keptFile', () => ({ writeKept: async (id: string) => void written.push(id) }))

const { changesFile, keepCopyOf, KEEP_AFTER_MS } = await import('../keeper')
const { ensureProjects, projectActions, projectsNow } = await import('../../projects/session')
const { normalizePlan } = await import('../../plan/model')
const { usePlan } = await import('../../plan/store')
const { garageFloor } = await import('../../plan/__tests__/fixtures')
const { setDaDetail } = await import('../../da/details')

const survey = { fileName: 'garage.dxf', dxfText: '0\nEOF\n', roles: {} }
const newProject = async (name: string) => (await projectActions.create({ survey, plan: normalizePlan({ ...garageFloor(), name }) }, name)).id
/** Move the first wall a little, as an edit would, and let the plan's autosave land. */
async function editPlan() {
  const plan = usePlan.getState().plan!
  usePlan.setState({ plan: { ...plan, walls: plan.walls.map((w, i) => (i ? w : { ...w, a: [w.a[0] + 0.1, w.a[1]] as [number, number] })) } })
  await projectActions.flush()
}
/** Let the dynamic import and the write it starts settle (IndexedDB runs on setImmediate, which is left real). */
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r))
}
async function after(ms: number) {
  vi.advanceTimersByTime(ms)
  await settle()
}

let stop: (() => void) | null = null

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  written.length = 0
  await ensureProjects()
})

afterEach(() => {
  stop?.()
  stop = null
  vi.useRealTimers()
})

describe('what counts as a change to the project’s file', () => {
  it('a save of its records, not of the card alone or of settings the file doesn’t carry', () => {
    const save = (kinds?: string[]) => changesFile({ op: 'save', id: 'p_a', kinds })
    expect(save(['plan', 'history'])).toBe(true)
    expect(save(['survey'])).toBe(true)
    expect(save(['da-details'])).toBe(true)
    expect(save(['costs'])).toBe(true)
    expect(save([])).toBe(false)
    expect(save(undefined)).toBe(false)
    expect(save(['prefs'])).toBe(false)
    expect(save(['history'])).toBe(false)
    expect(save(['tools'])).toBe(false)
    expect(changesFile({ op: 'create', id: 'p_a' })).toBe(false)
    expect(changesFile({ op: 'remove', id: 'p_a' })).toBe(false)
  })
})

describe('the open project’s file', () => {
  it('is written a few seconds after the last plan edit, once', async () => {
    const a = await newProject('My house')
    stop = keepCopyOf(a)
    await editPlan()
    await after(KEEP_AFTER_MS / 2)
    await editPlan()
    await after(KEEP_AFTER_MS - 1)
    expect(written).toEqual([])
    await after(1)
    expect(written).toEqual([a])
  })

  it('is written after a change the plan doesn’t hold: the DA details, or the survey’s layers', async () => {
    const a = await newProject('My house')
    stop = keepCopyOf(a)
    setDaDetail('preparedBy', 'A. Designer')
    await projectActions.flush()
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([a])

    // A layer's role changed: the survey record is replaced, which is not another project opening.
    written.length = 0
    await projectActions.saveSurvey({ ...projectsNow().opened!.survey!, roles: { CONTOURS: 'contour' } })
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([a])
    setDaDetail('preparedBy', '')
    await projectActions.flush()
  })

  it('is not written for a save of the view or print settings', async () => {
    const a = await newProject('My house')
    stop = keepCopyOf(a)
    await projectActions.savePrefs({ view: { showContours: false } })
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([])
  })

  it('is told apart by its id: another project’s saves don’t write it', async () => {
    const a = await newProject('My house')
    const b = await newProject('Beach house')
    stop = keepCopyOf(a)
    // b is open now; its edits are its own.
    await editPlan()
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([])
    await projectActions.open(a)
    await editPlan()
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([a])
    expect(b).not.toBe(a)
  })
})
