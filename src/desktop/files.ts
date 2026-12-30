// The desktop app's file handling, put in place by startDesktop() (from src/main.tsx):
//
// - Every file the app would download goes straight into a folder instead, with no prompt:
//   project files into the projects folder, everything else (PDFs, DXFs, 3D models, prints) into
//   the exports folder. The toast says where, with Show in folder.
// - Open shows the computer's own file picker, starting in the projects folder, and reads the
//   file straight from disk however big it is.
// - A print goes straight to the slicer (sendToSlicer).
// - The open project can be kept as a file in the projects folder as you work (ProjectCopyKeeper,
//   src/desktop/DesktopPanel.tsx).
// - Closing the window or quitting waits, a few seconds at most, while what was waiting to be
//   written is written: the open project, and its file in the projects folder (saveEverythingNow).
// - A link with a tab of its own opens in the computer's browser (./links.ts).

import { setFileSaver } from '../lib/download'
import { projectSync } from '../projects/session'
import { openFile } from '../safety/flows'
import { handlePicked, setOwnPicker, showToast, type PickMode } from '../safety/store'
import { sayFileError } from '../safety/surveyor'
import { adoptSettings, baseName, desktopInfo, findSlicers, isDesktop, openDefault, openWith, pickFile, readFile, readyToClose, reveal, whenClosing, writeFile, type Slicer } from './bridge'
import { keepNow } from './keeper'
import { openLinksInBrowser } from './links'
import { exportsDir, folderLabel, projectsDir, setInfo, useDesktop } from './settings'

/** What went wrong, to go inside a sentence: with no full stop of its own. */
const why = (err: unknown): string => String((err as Error)?.message ?? err).replace(/\.$/, '')

/** Project files go in the projects folder; anything else in the exports folder. */
const isProjectFileName = (name: string): boolean => /\.project\.json$/i.test(name)

export const folderFor = (name: string): string => (isProjectFileName(name) ? projectsDir() : exportsDir())

/** Show a file in its folder, or (`folder`) one of the folders the app saves in. Says so when it can't. */
export async function show(path: string, folder = false): Promise<void> {
  try {
    await reveal(path, folder)
  } catch (err) {
    showToast({ text: `${baseName(path)} couldn’t be shown: ${why(err)}.`, error: true })
  }
}

/** Save a file into its folder and say where, with Show in folder. Resolves to its path, or null if it couldn't be saved (the toast says why). */
async function saveToFolder(name: string, data: Uint8Array | string, opts: { quiet?: boolean } = {}): Promise<string | null> {
  const dir = folderFor(name)
  try {
    const path = await writeFile(dir, name, data)
    if (!opts.quiet) showToast({ text: `Saved ${baseName(path)} in ${folderLabel(dir)}.`, link: { label: 'Show in folder', go: () => void show(path) } })
    return path
  } catch (err) {
    showToast({ text: `${name} couldn’t be saved: ${(err as Error)?.message ?? err}`, error: true })
    return null
  }
}

/** What the computer's picker offers, by what it's open for. */
const FILTERS: Record<PickMode, [string, string[]][]> = {
  any: [
    ['Projects, surveys and plans', ['json', 'dxf', 'xml', 'csv', 'txt']],
    ['Project files', ['json']],
    ['Surveys', ['dxf', 'xml', 'csv', 'txt']],
  ],
  survey: [['Surveys', ['dxf', 'xml', 'csv', 'txt']]],
  plan: [['Plans', ['json']]],
}

/** Pick a file with the computer's own picker and open it as the hidden input would. */
async function openFromDisk(mode: PickMode): Promise<void> {
  const path = await pickFile(mode === 'plan' ? 'Import a plan' : mode === 'survey' ? 'Choose the survey' : 'Open a project, survey or plan', FILTERS[mode], projectsDir())
  if (!path) return
  await openPath(path, mode)
}

/** Open a file on disk, by its path, as if it had been picked. */
async function openPath(path: string, mode: PickMode = 'any'): Promise<void> {
  try {
    const bytes = await readFile(path)
    handlePicked(new File([bytes as Uint8Array<ArrayBuffer>], baseName(path)), mode)
  } catch (err) {
    showToast({ text: `${baseName(path)} couldn’t be read: ${(err as Error)?.message ?? err}`, error: true })
  }
}

/** Pick a file with the computer's own picker and read it, or null if none was picked. */
export async function pickFromDisk(mode: PickMode = 'any'): Promise<File | null> {
  const path = await pickFile('Open a project, survey or plan', FILTERS[mode], projectsDir())
  if (!path) return null
  try {
    return new File([(await readFile(path)) as Uint8Array<ArrayBuffer>], baseName(path))
  } catch (err) {
    showToast({ text: `${baseName(path)} couldn’t be read: ${(err as Error)?.message ?? err}`, error: true })
    return null
  }
}

/** Open a project file from the projects folder as a project of its own. */
export async function openPathAsNew(path: string): Promise<void> {
  try {
    const f = new File([(await readFile(path)) as Uint8Array<ArrayBuffer>], baseName(path))
    await openFile(f, { into: 'new' }).catch(sayFileError)
  } catch (err) {
    showToast({ text: `${baseName(path)} couldn’t be read: ${(err as Error)?.message ?? err}`, error: true })
  }
}

/** The slicer to send prints to: the one chosen, or the first one found on this computer. */
async function slicerToUse(): Promise<Slicer | 'default' | null> {
  const chosen = useDesktop.getState().slicer
  if (chosen) return chosen
  return (await findSlicers().catch(() => []))[0] ?? null
}

/** Save the print's 3MF into the exports folder and open it in the slicer, or the computer's own app for 3MF files when there's none. */
export async function sendToSlicer(file: { name: string; data: Uint8Array | string }): Promise<void> {
  const slicer = await slicerToUse()
  const path = await saveToFolder(file.name, file.data, { quiet: true })
  if (!path) return
  try {
    if (slicer === 'default' || slicer === null) await openDefault(path)
    else await openWith(slicer.path, path)
    const who = slicer === 'default' || slicer === null ? 'your app for 3MF files' : slicer.name
    showToast({ text: `Sent ${file.name} to ${who}. It’s saved in ${folderLabel(exportsDir())} too.`, link: { label: 'Show in folder', go: () => void show(path) } })
  } catch (err) {
    showToast({ text: `The slicer didn’t open: ${why(err)}. ${file.name} is saved in ${folderLabel(exportsDir())}.`, error: true, link: { label: 'Show in folder', go: () => void show(path) } })
  }
}

/**
 * Before the app closes (or installs an update): what each part of the page does as the page goes
 * (a box being typed in keeps its value, and the plan's last edit and the rest are saved without
 * their short waits), then the project's file in the projects folder, if it's due.
 */
export async function saveEverythingNow(): Promise<void> {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('pagehide'))
  await projectSync.flush().catch(() => undefined)
  await keepNow()
}

/** Turn the desktop app's file handling on. Does nothing on the website. */
export function startDesktop(): void {
  if (!isDesktop()) return
  document.documentElement.dataset.desktop = 'true'
  setFileSaver((name, data) => void saveToFolder(name, data))
  setOwnPicker(mode => void openFromDisk(mode))
  if (typeof window !== 'undefined') openLinksInBrowser(window)
  // Closing waits for this (the app closes anyway after a few seconds).
  void whenClosing(() => void saveEverythingNow().finally(() => void readyToClose().catch(() => undefined))).catch(() => undefined)
  void desktopInfo()
    .then(info => {
      setInfo(info)
      return adoptOlderSettings()
    })
    .catch(() => undefined)
}

/**
 * The folders and slicer this computer's settings name, for the app's own list of what it may
 * touch (it takes them only on its first run with that list; after, only its pickers add).
 */
export function adoptOlderSettings(): Promise<boolean> {
  const { projectsDir, exportsDir, slicer } = useDesktop.getState()
  const folders = [projectsDir, exportsDir].filter((d): d is string => !!d)
  return adoptSettings(folders, slicer && slicer !== 'default' ? slicer.path : null)
}
