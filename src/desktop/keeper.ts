// When the desktop app writes the open project's file in the projects folder (./keptFile.ts does
// the writing): a few seconds after the last save to the project that changes what its file
// holds. The session tells every save, with the records it wrote (projectSync.watch), so a change
// to the plan, the survey, the site features, the costs, the options, the map place or the DA
// details all count, and a save of only settings the file doesn't carry doesn't.

import { projectSync, type StoreWrite } from '../projects/session'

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

/**
 * Keep project `id`'s file up to date while it's open: written KEEP_AFTER_MS after the last save
 * to it that changes the file. Returns the way to stop.
 */
export function keepCopyOf(id: string): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = projectSync.watch(w => {
    if (w.id !== id || !changesFile(w)) return
    clearTimeout(timer)
    timer = setTimeout(() => void keptFile().then(m => m.writeKept(id)), KEEP_AFTER_MS)
  })
  return () => {
    stop()
    clearTimeout(timer)
  }
}
