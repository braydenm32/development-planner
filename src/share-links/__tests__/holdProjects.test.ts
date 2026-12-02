// A share link's page never starts this browser's own projects (src/main.tsx holds the session
// there). Parts the shared view shares with the app read the session (useProjects), and before
// the hold that opened the visitor's last project under the shared one: its drawings were tidied
// away and the shared plan was autosaved over it. Synthetic test garage only.

import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { garageFloor } from '../../plan/__tests__/fixtures'
import type { Plan } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { createLocalProjectStore } from '../../projects/localStore'
import { ensureProjects, holdProjects, projectsNow } from '../../projects/session'
import '../../projects/undoHistory'
import type { SharedProject } from '../load'
import { showReadOnly, stopReadOnly } from '../readOnly'

class DeviceStorage {
  m = new Map<string, string>()
  getItem(k: string) {
    return this.m.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.m.set(k, v)
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null
  }
  get length() {
    return this.m.size
  }
  clear() {
    this.m.clear()
  }
}

beforeEach(() => vi.stubGlobal('localStorage', new DeviceStorage()))
afterEach(() => {
  stopReadOnly()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a share link’s page and this browser’s own projects', () => {
  it('never opens, tidies or saves over the project last open here', async () => {
    // The visitor's own project, open when they last used the app in this browser.
    const own: Plan = { ...garageFloor(), name: 'My own house' }
    const local = createLocalProjectStore()
    const meta = await local.create({ name: 'My own house', records: { plan: own } })
    localStorage.setItem('current-project-v1', meta.id)

    holdProjects()
    const open = vi.spyOn(indexedDB, 'open')
    // What useProjects() does when the shared view's plan and numbers mount.
    await ensureProjects()
    const theirs: Plan = { ...garageFloor(), name: 'Hill house', walls: garageFloor().walls.slice(0, 2) }
    const shared: SharedProject = { sharedBy: 'Sam', revision: 2, meta: { ...meta, id: 'someone-elses', name: 'Hill house' }, survey: null, plan: theirs, prefs: {}, site: null }
    showReadOnly(shared)
    usePlan.getState().commit(p => ({ ...p, walls: [] }))
    // Past the session's autosave and the undo history's settle time.
    await new Promise(r => setTimeout(r, 1200))

    expect(open).not.toHaveBeenCalled()
    expect(projectsNow()).toMatchObject({ ready: false, list: [], currentId: null })
    open.mockRestore()
    const after = createLocalProjectStore()
    expect((await after.get(meta.id))?.name).toBe('My own house')
    expect((await after.read(meta.id, ['plan']))?.plan).toEqual(own)
  })
})
