// When the desktop app writes the open project's file in the projects folder: a few seconds after
// the last save to that project that changes what the file holds (the plan, the survey's layers,
// the DA details and the rest), told apart by the project's id, and not for a save of settings the
// file doesn't carry. A write still due goes at once on going to All projects, opening another
// project or closing the app. The real session (on a stand-in IndexedDB); the writing itself and
// the app's side of closing stood in for.

import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const written: string[] = []
/** The projects folder at each write. */
const into: string[] = []
/** What happened, in order, as the app closes. */
const log: string[] = []
/** What the app calls on closing or quitting (src-tauri/src/lib.rs), once startDesktop has listened. */
let closing: (() => void) | null = null
vi.mock('../keptFile', () => ({
  writeKept: async (id: string) => {
    // As the real one: nothing while keeping files is off.
    if (!useDesktop.getState().keepCopy) return
    written.push(id)
    into.push(useDesktop.getState().projectsDir ?? '')
    log.push(`write ${id}`)
  },
}))
/** The folder the person picks next, or null for Cancel. */
let picked: string | null = null
vi.mock('../bridge', () => ({
  pickFolder: async () => picked,
  isDesktop: () => true,
  desktopInfo: async () => ({ version: '0.1.0', os: 'macos', projectsDir: '/P', exportsDir: '/E' }),
  adoptSettings: async () => true,
  whenClosing: async (fn: () => void) => void (closing = fn),
  readyToClose: async () => void log.push('ready'),
}))

const { changesFile, chooseProjectsFolder, keepCopyOf, KEEP_AFTER_MS, setKeepCopy } = await import('../keeper')
const { setDesktop, useDesktop } = await import('../settings')
const { startDesktop } = await import('../files')
const { ensureProjects, projectActions, projectsNow, projectSync } = await import('../../projects/session')
const { normalizePlan } = await import('../../plan/model')
const { usePlan } = await import('../../plan/store')
const { garageFloor } = await import('../../plan/__tests__/fixtures')
const { setDaDetail } = await import('../../da/details')

const survey = { fileName: 'garage.dxf', dxfText: '0\nEOF\n', roles: {} }
const newProject = async (name: string) => (await projectActions.create({ survey, plan: normalizePlan({ ...garageFloor(), name }) }, name)).id
/** Move the first wall a little, as an edit would: the plan's autosave waits its short wait. */
function movePlan() {
  const plan = usePlan.getState().plan!
  usePlan.setState({ plan: { ...plan, walls: plan.walls.map((w, i) => (i ? w : { ...w, a: [w.a[0] + 0.1, w.a[1]] as [number, number] })) } })
}
/** An edit, and its autosave landed. */
async function editPlan() {
  movePlan()
  await projectActions.flush()
}
/** Let the saves, the dynamic import and the writes settle (IndexedDB runs on setImmediate, which is left real). */
const settle = async () => {
  for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r))
}
async function after(ms: number) {
  vi.advanceTimersByTime(ms)
  await settle()
}

let stop: (() => void) | null = null

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  await ensureProjects()
  written.length = 0
  into.length = 0
  log.length = 0
  setDesktop({ projectsDir: '/P', keepCopy: true })
})

afterEach(async () => {
  stop?.()
  stop = null
  await settle()
  vi.useRealTimers()
  vi.unstubAllGlobals()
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

describe('a write still due', () => {
  it('goes at once when the keeper stops (going to All projects), not dropped', async () => {
    const a = await newProject('My house')
    const stopA = keepCopyOf(a)
    await editPlan()
    stopA()
    await settle()
    expect(written).toEqual([a])
    // And not again later.
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([a])
  })

  it('takes in a plan edit still in its short wait', async () => {
    const a = await newProject('My house')
    const stopA = keepCopyOf(a)
    movePlan()
    expect(projectSync.pending(a)).toBe(true)
    stopA()
    await settle()
    expect(written).toEqual([a])
    expect(projectSync.pending(a)).toBe(false)
  })

  it('goes for the project left when another opens, and the new one isn’t written for opening', async () => {
    const a = await newProject('My house')
    const b = await newProject('Beach house')
    await projectActions.open(a)
    let stopNow = keepCopyOf(a)
    await editPlan()
    // What the app does: the other project opens, and the keeper follows its id.
    await projectActions.open(b)
    stopNow()
    stopNow = keepCopyOf(b)
    await settle()
    expect(written).toEqual([a])
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([a])
    stop = stopNow
  })

  it('nothing due: nothing written', async () => {
    const a = await newProject('My house')
    keepCopyOf(a)()
    await settle()
    expect(written).toEqual([])
  })
})

describe('asking for the file to be kept', () => {
  it('ticking the setting writes the open project’s file straight away; opening a project and unticking don’t', async () => {
    const a = await newProject('My house')
    stop = keepCopyOf(a)
    await after(KEEP_AFTER_MS)
    await setKeepCopy(false)
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([])
    await setKeepCopy(true)
    expect(written).toEqual([a])
    // Once.
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([a])
  })

  it('takes in an edit still in its short wait, and doesn’t write it again after', async () => {
    const a = await newProject('My house')
    stop = keepCopyOf(a)
    movePlan()
    await setKeepCopy(true)
    expect(projectSync.pending(a)).toBe(false)
    await after(KEEP_AFTER_MS)
    expect(written).toEqual([a])
  })

  it('choosing another folder writes it there; Cancel, or keeping files off, writes nothing', async () => {
    const a = await newProject('My house')
    picked = null
    await chooseProjectsFolder()
    expect(written).toEqual([])
    expect(useDesktop.getState().projectsDir).toBe('/P')
    picked = '/Elsewhere'
    await chooseProjectsFolder()
    expect(written).toEqual([a])
    expect(into).toEqual(['/Elsewhere'])
    await setKeepCopy(false)
    picked = '/P'
    await chooseProjectsFolder()
    expect(useDesktop.getState().projectsDir).toBe('/P')
    expect(written).toEqual([a])
  })
})

describe('closing the app', () => {
  it('waits while the page writes what was waiting, the project’s file last, then lets it close', async () => {
    const page = new EventTarget()
    page.addEventListener('pagehide', () => log.push('pagehide'))
    vi.stubGlobal('window', page)
    vi.stubGlobal('document', { documentElement: { dataset: {} } })
    startDesktop()
    await settle()
    const a = await newProject('My house')
    stop = keepCopyOf(a)
    // An edit just before closing: still in the plan's short wait, and the file's 4 s long after.
    movePlan()
    closing!()
    await settle()
    expect(log).toEqual(['pagehide', `write ${a}`, 'ready'])
  })

  it('with nothing waiting, lets it close straight away', async () => {
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('document', { documentElement: { dataset: {} } })
    startDesktop()
    await settle()
    closing!()
    await settle()
    expect(log).toEqual(['ready'])
  })
})
