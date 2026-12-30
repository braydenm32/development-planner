// The desktop app's own commands (src-tauri/src/lib.rs), and whether this page is in it. On the
// website none of this runs: isDesktop() is false and nothing here is called.

import { invoke } from '@tauri-apps/api/core'
import { plainLetters } from '../lib/fileNames'

/** This page is the desktop app (Tauri puts its internals on the window before the page runs). */
export const isDesktop = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

export interface DesktopInfo {
  version: string
  /** "macos", "windows" or "linux". */
  os: string
  /** Documents/Contour and Gable/Projects, until the person picks another. */
  projectsDir: string
  /** Documents/Contour and Gable/Exports, until the person picks another. */
  exportsDir: string
}

export interface FolderFile {
  name: string
  path: string
  /** Milliseconds since 1970. */
  modified: number
  size: number
}

export interface Slicer {
  name: string
  /** A program, a macOS .app, or "flatpak:<id>". */
  path: string
}

export const desktopInfo = () => invoke<DesktopInfo>('desktop_info')

/**
 * Write a file into a folder, no prompt; returns its full path. The bytes go raw, so a big model
 * costs no copying into JSON. `owner`: the file is that project's kept copy, and is refused with
 * KEPT_FOR_ANOTHER when the file there is another project's.
 */
export async function writeFile(dir: string, name: string, data: Uint8Array | string, owner?: string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  const write = (as: string) => {
    const headers: Record<string, string> = { 'x-dir': encodeURIComponent(dir), 'x-name': encodeURIComponent(as) }
    if (owner) headers['x-owner'] = encodeURIComponent(owner)
    return invoke<string>('write_file', bytes, { headers })
  }
  try {
    return await write(name)
  } catch (err) {
    // A disk that can't hold an accented letter (an old memory stick, say) takes the plain one.
    const plain = plainLetters(name)
    if (plain === name || says(err) === KEPT_FOR_ANOTHER) throw err
    return await write(plain).catch((again: unknown) => {
      // Refused for another reason: what stopped the first is what to say.
      throw says(again) === KEPT_FOR_ANOTHER ? again : err
    })
  }
}

const says = (err: unknown) => String((err as Error)?.message ?? err)

/** write_file's refusal when the file is another project's kept copy (src-tauri/src/lib.rs has the same words). */
export const KEPT_FOR_ANOTHER = 'That file is the copy of another project.'

/** Rename a project file in a folder; refused if a file of the new name is there. Returns its new path. */
export const renameFile = (dir: string, from: string, to: string) => invoke<string>('rename_file', { dir, from, to })

/** A file's bytes, straight from disk. */
export const readFile = async (path: string): Promise<Uint8Array> => new Uint8Array(await invoke<ArrayBuffer>('read_file', { path }))

export const listFiles = (dir: string, ending: string) => invoke<FolderFile[]>('list_files', { dir, ending })

// What each picker says and offers is the app's own to decide (src-tauri/src/pick.rs has the same names).

export const pickFolder = (what: 'projects' | 'exports', start?: string) => invoke<string | null>('pick_folder', { what, start: start ?? null })

/** A file to read, or `'slicer'`: a program to send prints to, which the app then keeps as allowed. */
export const pickFile = (what: 'any' | 'survey' | 'plan' | 'slicer', start?: string) => invoke<string | null>('pick_file', { what, start: start ?? null })

/**
 * The first run of a version whose commands keep their own list of folders and apps
 * (src-tauri/src/allow.rs): hand it the ones an older version kept here, so they go on working.
 * The app takes them only that once. True if it took them.
 */
export const adoptSettings = (folders: string[], slicer: string | null) => invoke<boolean>('adopt_settings', { folders, slicer })

/** Show a file in its folder. `folder`: it is one of the folders the app saves in, made first if nothing has been saved there yet. */
export const reveal = (path: string, folder = false) => invoke<void>('reveal', { path, folder })

export const openDefault = (path: string) => invoke<void>('open_default', { path })

/** Open a web page (https only) in the computer's browser. */
export const openUrl = (url: string) => invoke<void>('open_url', { url })

export const findSlicers = () => invoke<Slicer[]>('find_slicers')

export const openWith = (app: string, file: string) => invoke<void>('open_with', { app, file })

/** How this copy was installed ("nsis", "msi", "appimage", "deb", "rpm", "app"), or null when it doesn't say (a build that wasn't packaged). */
export async function installedAs(): Promise<string | null> {
  const { getBundleType } = await import('@tauri-apps/api/app')
  return (await getBundleType()) ?? null
}

/**
 * Closing the window or quitting: the app asks the page first (src-tauri/src/closing.rs) and
 * waits, a few seconds at most, for readyToClose.
 */
export async function whenClosing(fn: () => void): Promise<void> {
  const { listen } = await import('@tauri-apps/api/event')
  await listen('app-closing', () => fn())
}

/** What was waiting is written: the app closes now. */
export const readyToClose = () => invoke<void>('ready_to_close')

/** The last part of a path, whichever way its slashes go. */
export const baseName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path
