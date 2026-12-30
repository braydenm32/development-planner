import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { printFor } from '../../projects/prefs'
import { ensureProjects, projectActions, projectsNow } from '../../projects/session'
import { readSurvey } from '../../safety/files'
import { loadPrintPrefs, newProjectLine, savePrintPrefs } from '../prefs'
import { DEFAULT_PRINT } from '../settings'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
})
const before = (v: unknown) => store.set('print-v1', JSON.stringify(v))

describe('the nozzle new projects start with (share-29)', () => {
  it('is 0.4 mm where nothing is stored, and a stored one is kept', () => {
    expect(newProjectLine()).toBe(0.4)
    before({ settings: { ...DEFAULT_PRINT, line: 0.2 }, paper: 'A4' })
    expect(newProjectLine()).toBe(0.2)
    expect(loadPrintPrefs().settings.line).toBe(0.2)
    before({ settings: { ...DEFAULT_PRINT, line: 0.6 } })
    expect(newProjectLine()).toBe(0.6)
    // Stored before there was a nozzle to store: 0.2 then, and still.
    const { line: _, ...noLine } = DEFAULT_PRINT
    before({ settings: noLine })
    expect(newProjectLine()).toBe(0.2)
  })

  it('isn’t changed by another choice made on an older project, nor the older ones by a nozzle picked for one', () => {
    // An older project open on a computer with nothing stored: its paper is changed.
    const old = printFor({}, loadPrintPrefs())
    expect(old.settings.line).toBe(0.2)
    savePrintPrefs({ ...old, paper: 'A4' })
    expect(loadPrintPrefs().paper).toBe('A4')
    expect(newProjectLine()).toBe(0.4)
    // A nozzle picked is stored, and the older projects still read as they did.
    savePrintPrefs({ ...old, settings: { ...old.settings, line: 0.8 } }, true)
    expect(newProjectLine()).toBe(0.8)
    expect(printFor({}, loadPrintPrefs()).settings.line).toBe(0.2)
  })

  it('is stored with the project as it’s made, so it stays 0.4 mm wherever it’s opened', async () => {
    await ensureProjects()
    await projectActions.create({ survey: readSurvey('plane.dxf', planeSurvey()), prefs: { view: { mode: 'plan' } } }, 'New one')
    const { prefs } = projectsNow().opened!
    expect(prefs).toEqual({ view: { mode: 'plan' }, print: { settings: { line: 0.4 } } })
    expect(printFor(prefs, loadPrintPrefs()).settings).toEqual(DEFAULT_PRINT)
  })
})
