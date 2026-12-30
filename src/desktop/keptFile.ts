// The copy of each project the desktop app keeps in the projects folder as you work (the
// ProjectCopyKeeper in ./DesktopPanel.tsx says when). Fetched when one is first written.
//
// - Each project's file has a name of its own: the project's name and a short part of its id
//   ("my-house-3f9a.project.json"), chosen the first time it's written and kept on this computer
//   (./settings.ts), so renaming the project doesn't move it.
// - The file says which project it is (projectId), and the app never writes over a file that says
//   it is another project's (src-tauri/src/kept.rs): it chooses another name.
// - A file an older version kept under the project's name alone ("my-house.project.json") is taken
//   on, renamed once to the new name, when it is this project's. One that isn't is left alone.

import { costsFromRecords } from '../costs/persist'
import { daFromRecords } from '../da/details'
import type { SavedProject } from '../lib/storage'
import { mapFromRecords } from '../map/store'
import type { Plan } from '../plan/model'
import { fileSafe } from '../print/export'
import { projectsNow, readProject } from '../projects/session'
import type { ProjectMeta, ProjectRecords } from '../projects/types'
import { dismissToast, showToast } from '../safety/store'
import { projectFileText } from '../share/project'
import { projectSiteFromRecords } from '../site/store'
import { KEPT_FOR_ANOTHER, listFiles, readFile, renameFile, writeFile } from './bridge'
import { chooseProjectsFolder } from './keeper'
import { folderLabel, keptName, projectsDir, setKeptName, useDesktop } from './settings'

const ENDING = '.project.json'

const stem = (name: string) => fileSafe(name.trim() || 'House plan')

/** The part of a project's id that goes in its file's name: its first four letters or digits. */
export const shortId = (id: string): string => (id.replace(/^p_/, '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'x').slice(0, 4)

/** The names a project's file may have, best first: its name and the short part of its id, then -2 to -9, then the whole id. */
export function keptNames(name: string, id: string): string[] {
  const base = `${stem(name)}-${shortId(id)}`
  return [...Array.from({ length: 9 }, (_, i) => `${base}${i ? `-${i + 1}` : ''}${ENDING}`), `${stem(name)}-${fileSafe(id)}${ENDING}`]
}

/** The name an older version kept a project's file under: the project's name alone, with a dash for each accented letter. */
export const olderName = (name: string): string => `${(name.trim() || 'House plan').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part'}${ENDING}`

export interface FileFacts {
  /** The project it says it's the copy of (older files don't say). */
  projectId: string | null
  name: string | null
  /** When it was saved, in ms since 1970. */
  savedAt: number | null
}

/** What a project file says about itself, or null when it isn't one. */
function fileFacts(bytes: Uint8Array): FileFacts | null {
  try {
    const f = JSON.parse(new TextDecoder().decode(bytes)) as { app?: unknown; projectId?: unknown; name?: unknown; savedAt?: unknown } | null
    if (!f || typeof f !== 'object' || f.app !== 'block-and-house-planner') return null
    const at = typeof f.savedAt === 'string' ? Date.parse(f.savedAt) : NaN
    return {
      projectId: typeof f.projectId === 'string' && f.projectId ? f.projectId : null,
      name: typeof f.name === 'string' ? f.name : null,
      savedAt: Number.isFinite(at) ? at : null,
    }
  } catch {
    return null
  }
}

/**
 * Whether a file an older version kept under a project's name alone is this project's, to take
 * on: it says it is, or it doesn't say whose it is but has this project's name and was saved
 * after this project was made. So a file that a project of the same name wrote (on another
 * computer sharing the folder, say) before this one existed is left alone.
 */
export function isOlderCopyOf(facts: FileFacts | null, meta: Pick<ProjectMeta, 'id' | 'name' | 'created'>): boolean {
  if (!facts) return false
  if (facts.projectId) return facts.projectId === meta.id
  return facts.name?.trim() === meta.name.trim() && facts.savedAt !== null && facts.savedAt >= meta.created
}

/** A project's file from its saved records, saying which project it is. Null while it has no survey and plan. */
export function keptFileText(meta: Pick<ProjectMeta, 'id' | 'name'>, records: ProjectRecords | null): string | null {
  const survey = records?.survey as SavedProject | undefined
  const plan = records?.plan as Plan | undefined
  if (!survey || !plan) return null
  return projectFileText(survey, { ...plan, name: meta.name }, projectSiteFromRecords(records), costsFromRecords(records), records?.options, mapFromRecords(records), daFromRecords(records), meta.id)
}

/**
 * Choose a project's file name in `dir`, the first time it's written there, and keep it: the
 * first of its names (keptNames) that is free, or already this project's file. An older copy of
 * this project is renamed to it.
 */
async function chooseName(dir: string, meta: ProjectMeta): Promise<string> {
  const listed = await listFiles(dir, ENDING).catch(() => [])
  // NFC: an older Mac disk lists an accented letter as the letter and its mark.
  const at = (name: string) => listed.find(f => f.name.toLowerCase().normalize('NFC') === name)
  const facts = async (path: string) => fileFacts(await readFile(path).catch(() => new Uint8Array()))
  const older = at(olderName(meta.name))
  const adopt = !!older && isOlderCopyOf(await facts(older.path), meta)
  const names = keptNames(meta.name, meta.id)
  let chosen = names[names.length - 1]
  for (const name of names) {
    const there = at(name)
    if (!there) {
      // Renamed, not copied, so it can never take another file's place (if that fails, it stays).
      if (older && adopt) await renameFile(dir, older.name, name).catch(() => undefined)
      chosen = name
      break
    }
    // Already this project's (the name chosen was forgotten on this computer): go on with it.
    if ((await facts(there.path))?.projectId === meta.id) {
      chosen = name
      break
    }
  }
  setKeptName(meta.id, chosen)
  return chosen
}

const why = (err: unknown) => String((err as Error)?.message ?? err)

/** The computer's own reason a file couldn't be written, without the path in front of it or the error's number. */
const reason = (err: unknown) => why(err).replace(/^Couldn’t .*?: (?=[^:]*$)/s, '').replace(/ \(os error \d+\)/, '').replace(/\.$/, '')

/** The note that a file couldn't be written, until one is: it is said once, not after every edit. */
let told: number | null = null

/** Say the file couldn't be written, unless it has been said since the last one that was (`asked`: the person just asked for it, so say it again). */
function tell(id: string, dir: string, err: unknown, asked: boolean): void {
  if (told !== null && !asked) return
  told = showToast({
    text: `Your work is saved in the app, but its file couldn’t be written to ${folderLabel(dir)}. (${reason(err)})`,
    link: { label: 'Choose another folder', go: () => void chooseProjectsFolder(id) },
    error: true,
  })
}

/**
 * Write project `id`'s file into the projects folder from its saved records, under the name
 * chosen for it, while keeping copies is on. A toast says so only when it can't be written, once
 * until a write works again. `asked`: the setting was just ticked or the folder just chosen.
 */
export async function writeKept(id: string, asked = false): Promise<void> {
  const dir = projectsDir()
  const meta = projectsNow().list.find(m => m.id === id)
  if (!dir || !meta || !useDesktop.getState().keepCopy) return
  const text = keptFileText(meta, await readProject(id))
  if (!text) return
  for (let tries = 0; tries < 3; tries++) {
    const name = keptName(id) ?? (await chooseName(dir, meta))
    try {
      await writeFile(dir, name, text, id)
      // Written again: what the note says is no longer so.
      if (told !== null) dismissToast(told)
      told = null
      return
    } catch (err) {
      // Another project's file has that name now: choose another.
      if (why(err) === KEPT_FOR_ANOTHER) {
        setKeptName(id, '')
        continue
      }
      tell(id, dir, err, asked)
      return
    }
  }
}
