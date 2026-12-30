// The copy of each project the desktop app keeps in the projects folder: a name of its own (the
// project's name and a short part of its id), kept through a rename; never written over another
// project's file; and an older copy under the name alone taken on only when it's this project's.
// Real projects (the session, on a stand-in IndexedDB) in a stand-in folder that follows the app's
// own rules for kept copies (src-tauri/src/kept.rs: refuse another project's file, rename only to a
// free name). Made-up projects on the test garage.

import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const DIR = '/Docs/Contour and Gable/Projects'
/** The stand-in projects folder: file name to text. */
const folder = new Map<string, string>()
const KEPT_FOR_ANOTHER = 'That file is the copy of another project.'
const ownerOf = (text: string) => /"projectId"\s*:\s*"([^"\\]+)"/.exec(text.slice(0, 4096))?.[1] ?? null

/** Why the folder can't be written to, or null while it can. */
let refused: string | null = null
let picked: string | null = null

vi.mock('../bridge', () => ({
  pickFolder: async () => picked,
  isDesktop: () => true,
  KEPT_FOR_ANOTHER,
  listFiles: async (dir: string, ending: string) =>
    dir === DIR ? [...folder.keys()].filter(n => n.toLowerCase().endsWith(ending)).map(name => ({ name, path: `${DIR}/${name}`, modified: 0, size: 0 })) : [],
  readFile: async (path: string) => {
    const text = folder.get(path.slice(DIR.length + 1))
    if (text === undefined) throw new Error('not there')
    return new TextEncoder().encode(text)
  },
  writeFile: async (dir: string, name: string, data: string, owner?: string) => {
    if (refused && dir === DIR) throw refused
    const there = folder.get(name)
    const other = there === undefined ? null : ownerOf(there)
    if (owner && other && other !== owner) throw KEPT_FOR_ANOTHER
    folder.set(name, data)
    return `${dir}/${name}`
  },
  renameFile: async (dir: string, from: string, to: string) => {
    if (folder.has(to) || !folder.has(from)) throw 'a file of the new name is already there'
    folder.set(to, folder.get(from)!)
    folder.delete(from)
    return `${dir}/${to}`
  },
}))

const { isOlderCopyOf, keptFileText, keptNames, olderName, shortId, writeKept } = await import('../keptFile')
const { setDesktop, useDesktop } = await import('../settings')
const { ensureProjects, projectActions, projectsNow } = await import('../../projects/session')
const { normalizePlan } = await import('../../plan/model')
const { garageFloor } = await import('../../plan/__tests__/fixtures')
const { parseProjectFile } = await import('../../share/project')
const { useSafety } = await import('../../safety/store')

const survey = { fileName: 'garage.dxf', dxfText: '0\nEOF\n', roles: {} }
/** A project of exactly this name (the store would make a second one "My house 2"; Rename doesn't). */
async function newProject(name: string) {
  const { id } = await projectActions.create({ survey, plan: normalizePlan({ ...garageFloor(), name }) }, name)
  await projectActions.rename(id, name)
  await projectActions.flush()
  return { id }
}
const read = (name: string) => JSON.parse(folder.get(name)!) as { projectId?: string; name?: string; plan: { walls: unknown[] } }
/** A file an older version kept: under the project's name alone, saying nothing of whose it is. */
const olderFile = (name: string, savedAt: number, walls = 1) =>
  JSON.stringify({ app: 'block-and-house-planner', version: 1, name, savedAt: new Date(savedAt).toISOString(), survey, plan: { ...normalizePlan(garageFloor()), walls: garageFloor().walls.slice(0, walls) } })

beforeEach(async () => {
  folder.clear()
  setDesktop({ projectsDir: DIR, keepCopy: true, keptFiles: {} })
  await ensureProjects()
})

describe('a project’s file name', () => {
  it('is its name and a short part of its id, then -2 and on', () => {
    expect(shortId('p_3f9a0c1d2e3f4a5b')).toBe('3f9a')
    expect(keptNames('My house', 'p_3f9a0c1d2e3f4a5b').slice(0, 2)).toEqual(['my-house-3f9a.project.json', 'my-house-3f9a-2.project.json'])
    expect(keptNames('My house', 'p_3f9a0c1d2e3f4a5b').at(-1)).toBe('my-house-p-3f9a0c1d2e3f4a5b.project.json')
    // Names with no letters a file name keeps no longer all come to part.project.json.
    expect(keptNames('我的房子', 'p_aaaa1111')[0]).toBe('part-aaaa.project.json')
    expect(keptNames('海边的房子', 'p_bbbb2222')[0]).toBe('part-bbbb.project.json')
    expect(olderName('My house')).toBe('my-house.project.json')
    // An accented letter stays in a name chosen now; the older versions' names had a dash for it.
    expect(keptNames('Müller’s house', 'p_7fd10000')[0]).toBe('müllers-house-7fd1.project.json')
    expect(olderName('Müller’s house')).toBe('m-llers-house.project.json')
  })

  it('keeps two projects of the same name apart, each file saying whose it is', async () => {
    const a = await newProject('My house')
    const b = await newProject('Other house')
    // Rename lets two projects share a name.
    await projectActions.rename(b.id, 'My house')
    await projectActions.flush()
    await writeKept(a.id)
    await writeKept(b.id)
    const names = [...folder.keys()].sort()
    expect(names).toEqual([`my-house-${shortId(a.id)}.project.json`, `my-house-${shortId(b.id)}.project.json`].sort())
    expect(read(`my-house-${shortId(a.id)}.project.json`).projectId).toBe(a.id)
    expect(read(`my-house-${shortId(b.id)}.project.json`).projectId).toBe(b.id)
    // The file still opens as before.
    expect(parseProjectFile(folder.get(`my-house-${shortId(a.id)}.project.json`)!).plan.walls).toHaveLength(garageFloor().walls.length)
  })

  it('stays the same when the project is renamed', async () => {
    const a = await newProject('My house')
    await writeKept(a.id)
    await projectActions.rename(a.id, 'Beach house')
    await projectActions.flush()
    await writeKept(a.id)
    expect([...folder.keys()]).toEqual([`my-house-${shortId(a.id)}.project.json`])
    expect(read(`my-house-${shortId(a.id)}.project.json`).name).toBe('Beach house')
  })
})

describe('another project’s file', () => {
  it('is never written over: a free name is chosen instead', async () => {
    const a = await newProject('My house')
    const mine = `my-house-${shortId(a.id)}.project.json`
    const theirs = JSON.stringify({ app: 'block-and-house-planner', version: 1, projectId: 'p_someoneelse', name: 'My house' })
    folder.set(mine, theirs)
    await writeKept(a.id)
    expect(folder.get(mine)).toBe(theirs)
    expect(read(`my-house-${shortId(a.id)}-2.project.json`).projectId).toBe(a.id)
    expect(useDesktop.getState().keptFiles[a.id]).toBe(`my-house-${shortId(a.id)}-2.project.json`)
  })

  it('is left alone when it turns up under the name already chosen (from another computer, say)', async () => {
    const a = await newProject('My house')
    const mine = `my-house-${shortId(a.id)}.project.json`
    await writeKept(a.id)
    const theirs = JSON.stringify({ app: 'block-and-house-planner', version: 1, projectId: 'p_someoneelse', name: 'My house' })
    folder.set(mine, theirs)
    await writeKept(a.id)
    expect(folder.get(mine)).toBe(theirs)
    expect(read(`my-house-${shortId(a.id)}-2.project.json`).projectId).toBe(a.id)
  })

  it('is told apart by the id it carries', () => {
    const meta = { id: 'p_a', name: 'My house', created: 1000 }
    expect(isOlderCopyOf({ projectId: 'p_a', name: 'Anything', savedAt: 0 }, meta)).toBe(true)
    expect(isOlderCopyOf({ projectId: 'p_b', name: 'My house', savedAt: 2000 }, meta)).toBe(false)
    expect(isOlderCopyOf({ projectId: null, name: 'My house ', savedAt: 2000 }, meta)).toBe(true)
    expect(isOlderCopyOf({ projectId: null, name: 'My house', savedAt: 500 }, meta)).toBe(false)
    expect(isOlderCopyOf({ projectId: null, name: 'My house!', savedAt: 2000 }, meta)).toBe(false)
    expect(isOlderCopyOf({ projectId: null, name: null, savedAt: 2000 }, meta)).toBe(false)
    expect(isOlderCopyOf(null, meta)).toBe(false)
  })
})

describe('a file an older version kept under the project’s name alone', () => {
  it('is this project’s: taken on, renamed once to the new name, then kept up to date', async () => {
    const a = await newProject('My house')
    const created = projectsNow().list.find(m => m.id === a.id)!.created
    folder.set('my-house.project.json', olderFile('My house', created + 1000))
    await writeKept(a.id)
    expect([...folder.keys()]).toEqual([`my-house-${shortId(a.id)}.project.json`])
    const now = read(`my-house-${shortId(a.id)}.project.json`)
    expect(now.projectId).toBe(a.id)
    expect(now.plan.walls).toHaveLength(garageFloor().walls.length)
  })

  it('saved before this project was made (a project of the same name on another computer): left alone', async () => {
    const a = await newProject('My house')
    const created = projectsNow().list.find(m => m.id === a.id)!.created
    const older = olderFile('My house', created - 60_000)
    folder.set('my-house.project.json', older)
    await writeKept(a.id)
    expect(folder.get('my-house.project.json')).toBe(older)
    expect(read(`my-house-${shortId(a.id)}.project.json`).projectId).toBe(a.id)
  })

  it('of another name that comes to the same file name, or saying it is another project’s: left alone', async () => {
    const a = await newProject('My house')
    const created = projectsNow().list.find(m => m.id === a.id)!.created
    const other = olderFile('My house!', created + 1000)
    folder.set('my-house.project.json', other)
    await writeKept(a.id)
    expect(folder.get('my-house.project.json')).toBe(other)

    const b = await newProject('Beach house')
    const theirs = JSON.stringify({ ...JSON.parse(olderFile('Beach house', created + 1000)), projectId: 'p_someoneelse' })
    folder.set('beach-house.project.json', theirs)
    await writeKept(b.id)
    expect(folder.get('beach-house.project.json')).toBe(theirs)
    expect(read(`beach-house-${shortId(b.id)}.project.json`).projectId).toBe(b.id)
  })
})

describe('what goes in the file', () => {
  it('is the project’s saved records, named as the project, and nothing until it has a survey and a plan', () => {
    const text = keptFileText({ id: 'p_a', name: 'My house' }, { survey, plan: normalizePlan(garageFloor()) })!
    expect(JSON.parse(text)).toMatchObject({ app: 'block-and-house-planner', projectId: 'p_a', name: 'My house' })
    // Near the start, where the app looks for it.
    expect(text.indexOf('"projectId"')).toBeLessThan(100)
    expect(keptFileText({ id: 'p_a', name: 'My house' }, { survey })).toBeNull()
  })

  it('is written only while keeping copies is on', async () => {
    const a = await newProject('My house')
    setDesktop({ keepCopy: false })
    await writeKept(a.id)
    expect(folder.size).toBe(0)
  })
})

describe('a projects folder that can’t be written to', () => {
  const toast = () => useSafety.getState().toast
  const said = 'Your work is saved in the app, but its file couldn’t be written to Projects.'

  it('is said once, in plain words, until a write works again', async () => {
    const a = await newProject('My house')
    useSafety.setState({ toast: null })
    refused = `Couldn’t save ${DIR}/my-house.project.json: Permission denied (os error 13)`
    await writeKept(a.id)
    expect(toast()).toMatchObject({ text: `${said} (Permission denied)`, error: true, link: { label: 'Choose another folder' } })
    // Dismissed; the next edits' writes fail too, and say nothing.
    useSafety.setState({ toast: null })
    await writeKept(a.id)
    await writeKept(a.id)
    expect(toast()).toBeNull()
    // Asked for by the person: said again.
    await writeKept(a.id, true)
    expect(toast()?.text).toContain(said)
    // Written: the note goes, and the next failure is news.
    refused = null
    await writeKept(a.id)
    expect(toast()).toBeNull()
    refused = 'Couldn’t save C:\\Docs\\x.project.json: Access is denied. (os error 5)'
    await writeKept(a.id)
    expect(toast()?.text).toBe(`${said} (Access is denied)`)
    refused = null
    await writeKept(a.id)
  })

  it('has a link to choose another folder, which writes the file there', async () => {
    const a = await newProject('My house')
    refused = `Couldn’t save ${DIR}/x.project.json: No space left on device (os error 28)`
    await writeKept(a.id)
    expect(folder.size).toBe(0)
    picked = '/Backup'
    toast()!.link!.go()
    await vi.waitFor(() => expect(folder.size).toBe(1))
    await vi.waitFor(() => expect(toast()).toBeNull())
    expect(useDesktop.getState().projectsDir).toBe('/Backup')
    refused = null
  })
})
