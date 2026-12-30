// All projects › In your projects folder, in the desktop app: the files the app itself keeps for
// projects still in the app are left out (a click on one made a second copy of a house already on
// the cards above), files from elsewhere stay, and Show the folder is there either way.

import 'fake-indexeddb/auto'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'

let names: string[] = []
vi.mock('../bridge', () => ({
  isDesktop: () => true,
  baseName: (p: string) => p.split('/').pop(),
  listFiles: async () => names.map(name => ({ name, path: `/P/${name}`, modified: 0, size: 1 })),
}))

const { FolderProjects } = await import('../DesktopPanel')
const { setDesktop } = await import('../settings')
const { ensureProjects, projectActions } = await import('../../projects/session')
const { normalizePlan } = await import('../../plan/model')
const { garageFloor } = await import('../../plan/__tests__/fixtures')

const listed = async () => {
  const page = fakePage()
  page.render(<FolderProjects />)
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r))
  })
  return page.box
    .all()
    .filter(n => n.nodeName === 'BUTTON')
    .map(n => n.textContent)
}

describe('In your projects folder', () => {
  fakePages()
  beforeEach(() => vi.stubGlobal('window', Object.assign(new EventTarget(), { event: undefined })))

  it('leaves out the files kept for projects still in the app, whatever case they are in', async () => {
    await ensureProjects()
    const { id } = await projectActions.create({ survey: { fileName: 'g.dxf', dxfText: '0\nEOF\n', roles: {} }, plan: normalizePlan(garageFloor()) }, 'My house')
    names = ['My-House-3f9a.project.json', 'gone-1b2c.project.json', 'from-a-friend.project.json']
    // One of a project since deleted for good is only in the folder now, so it stays listed.
    setDesktop({ projectsDir: '/P', keptFiles: { [id]: 'my-house-3f9a.project.json', p_deleted: 'gone-1b2c.project.json' } })
    expect(await listed()).toEqual(['gone-1b2c', 'from-a-friend', 'Show the folder'])
  })

  it('keeps Show the folder when nothing is left to list', async () => {
    names = ['my-house-3f9a.project.json']
    expect(await listed()).toEqual(['Show the folder'])
  })
})
