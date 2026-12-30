// Where the desktop app keeps files, which slicer prints go to, and the name of each project's
// file in the projects folder. Kept in the app's own storage (it stays with the app on this
// computer), with the folders filled in from the app the first time: Documents/Contour and
// Gable/Projects and …/Exports.

import { create } from 'zustand'
import type { DesktopInfo, Slicer } from './bridge'

const KEY = 'cg-desktop'

/** "default": the computer's own app for .3mf files. */
export type SlicerChoice = Slicer | 'default' | null

export interface DesktopSettings {
  info: DesktopInfo | null
  projectsDir: string | null
  exportsDir: string | null
  slicer: SlicerChoice
  /** Write the open project's file into the projects folder as you work, as well as keeping it in the app. */
  keepCopy: boolean
  /**
   * Each project's file name in the projects folder, by project id: chosen the first time its
   * file is written (./keptFile.ts), so renaming the project doesn't move it.
   */
  keptFiles: Record<string, string>
}

type Saved = Pick<DesktopSettings, 'projectsDir' | 'exportsDir' | 'slicer' | 'keepCopy' | 'keptFiles'>

function read(): Partial<Saved> {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>
    const k = s.keptFiles as unknown
    if (k !== undefined && (!k || typeof k !== 'object' || Array.isArray(k))) delete s.keptFiles
    return s
  } catch {
    return {}
  }
}

export const useDesktop = create<DesktopSettings>(() => ({ info: null, projectsDir: null, exportsDir: null, slicer: null, keepCopy: true, keptFiles: {}, ...read() }))

/** Change a setting, and keep it. */
export function setDesktop(patch: Partial<Saved>): void {
  useDesktop.setState(patch)
  const { projectsDir, exportsDir, slicer, keepCopy, keptFiles } = useDesktop.getState()
  try {
    localStorage.setItem(KEY, JSON.stringify({ projectsDir, exportsDir, slicer, keepCopy, keptFiles }))
  } catch {
    // Storage refused: the settings last until the app closes.
  }
}

/** The app's own facts and default folders, once it has said them. */
export function setInfo(info: DesktopInfo): void {
  const s = useDesktop.getState()
  useDesktop.setState({ info, projectsDir: s.projectsDir ?? info.projectsDir, exportsDir: s.exportsDir ?? info.exportsDir })
}

/** The name chosen for a project's file in the projects folder, if one has been. */
export function keptName(id: string): string | undefined {
  const name: unknown = useDesktop.getState().keptFiles[id]
  return typeof name === 'string' && name ? name : undefined
}

/** The files the app itself keeps in the projects folder for these projects, by name in lower case (some computers ignore case). */
export function keptFor(keptFiles: Record<string, string>, ids: string[]): Set<string> {
  return new Set(ids.map(id => keptFiles[id]).filter((n): n is string => typeof n === 'string' && !!n).map(n => n.toLowerCase()))
}

export const setKeptName = (id: string, name: string) => setDesktop({ keptFiles: { ...useDesktop.getState().keptFiles, [id]: name } })

export const projectsDir = () => useDesktop.getState().projectsDir ?? useDesktop.getState().info?.projectsDir ?? ''
export const exportsDir = () => useDesktop.getState().exportsDir ?? useDesktop.getState().info?.exportsDir ?? ''

/** A folder as the person would say it: the end of its path ("Exports"). */
export const folderLabel = (dir: string): string => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir
