// When the desktop app writes the open project's file in the projects folder (./keptFile.ts does
// the writing): a few seconds after the last save to the project that changes what its file
// holds. The session tells every save, with the records it wrote (projectSync.watch), so a change
// to the plan, the survey, the site features, the costs, the options, the map place or the DA
// details all count, and a save of only settings the file doesn't carry doesn't. A write still
// due goes at once when the keeper stops (All projects, another project opened) and when the app
// closes (./files.ts), instead of being dropped. Ticking the setting and choosing another projects
// folder write the open project's file there and then (setKeepCopy, chooseProjectsFolder); opening a
// project doesn't, so a look at the example leaves no file behind.

import { projectSync, type StoreWrite } from '../projects/session'
import { pickFolder } from './bridge'
import { projectsDir, setDesktop } from './settings'

// What writes the file is fetched when one is first written (the app's frame doesn't carry it).
const keptFile = () => import('./keptFile')

/** How long after the last save the project's file is written. */
export const KEEP_AFTER_MS = 4000

/**
 * Records the project file doesn't carry: per-project view and print settings, the undo history
 * and the drawing tools' settings (src/projects/undoHistory.ts, src/plan/toolDefaults.ts).
 */
const NOT_IN_FILE = new Set(['prefs', 'history', 'tools'])

/** A save that changes what the project's file holds: not one of only the project's card (no records) or of settings it doesn't carry. */
export const changesFile = (w: StoreWrite): boolean => w.op === 'save' && !!w.kinds?.some(k => !NOT_IN_FILE.has(k))

/** The projects whose file is due, and the wait before it's written. */
const due = new Set<string>()
let timer: ReturnType<typeof setTimeout> | undefined
/** The writes started, one after another. */
let writing: Promise<void> = Promise.resolve()

/** Write each file that is due, now. Resolves once every write started so far is done. */
export function keepNow(): Promise<void> {
  clearTimeout(timer)
  for (const id of due) writing = writing.then(() => keptFile().then(m => m.writeKept(id))).catch(() => undefined)
  due.clear()
  return writing
}

/** Write project `id`'s file now, changed or not, because the person asked for files to be kept. */
async function writeAsked(id: string): Promise<void> {
  // A plan edit still in its short wait is in it.
  await projectSync.flush().catch(() => undefined)
  due.delete(id)
  writing = writing.then(() => keptFile().then(m => m.writeKept(id, true))).catch(() => undefined)
  return writing
}

/** Turn keeping each project's file on or off. On, the open project's is written straight away. */
export async function setKeepCopy(on: boolean): Promise<void> {
  setDesktop({ keepCopy: on })
  const id = projectSync.openId()
  if (on && id) await writeAsked(id)
}

/**
 * Pick another projects folder; the open project's file is written into it straight away. `id`:
 * another project whose file is wanted there too (one that couldn't be written to the old folder).
 */
export async function chooseProjectsFolder(id?: string): Promise<void> {
  const dir = await pickFolder('projects', projectsDir())
  if (!dir) return
  setDesktop({ projectsDir: dir })
  for (const p of new Set([id, projectSync.openId()])) if (p) await writeAsked(p)
}

/**
 * Keep project `id`'s file up to date while it's open: written KEEP_AFTER_MS after the last save
 * to it that changes the file. Returns the way to stop, which writes the file at once if it's due.
 */
export function keepCopyOf(id: string): () => void {
  const stop = projectSync.watch(w => {
    if (w.id !== id || !changesFile(w)) return
    due.add(id)
    clearTimeout(timer)
    timer = setTimeout(() => void keepNow(), KEEP_AFTER_MS)
  })
  return () => {
    // A plan edit still in its short wait, and saves on their way, land first and are heard.
    void projectSync
      .flush()
      .catch(() => undefined)
      .then(() => {
        stop()
        if (due.has(id)) return keepNow()
      })
  }
}
