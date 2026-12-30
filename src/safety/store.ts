// The review sheet and the Undo toast, over every screen. A flow asks for a review and
// waits for the answer; nothing changes until it's confirmed. After a change, a toast offers
// Undo for at least UNDO_MS.

import { create } from 'zustand'
import type { Route } from '../nav/route'
import { useRouter } from '../nav/router'
import type { SavedProject } from '../lib/storage'
import type { ProjectThumbnail } from '../projects/types'
import type { PickLayersError } from './files'
import type { UnitsDoubt } from './units'

/** How long an Undo toast stays (ms). Hovering or focusing it keeps it longer. */
export const UNDO_MS = 12_000
/** A message without Undo. */
export const NOTE_MS = 6_000

/** Room the toast needs beside the panel to sit over the plan instead of over it (px). */
const TOAST_MIN_W = 312

/**
 * Where a toast sits on a computer: in the middle of the plan's free part, clear of the panel
 * on its left and the cards on its right, so it never covers a field (final check, problem 11).
 * Null where that part is too narrow, and the toast keeps the middle of the window.
 */
export function toastSpot(main: { left: number; width: number }, freeLeft: number, freeRight: number): { left: number; maxWidth: number } | null {
  const room = main.width - freeLeft - freeRight
  if (room < TOAST_MIN_W) return null
  return { left: Math.round(main.left + freeLeft + room / 2), maxWidth: Math.min(600, room - 32) }
}

export interface ReviewChoice {
  id: string
  label: string
  /** One line on what this choice does. */
  detail?: string
  /** The block with the house where this choice puts it. */
  thumb?: ProjectThumbnail | null
}

export interface Review {
  /** What kind of change, for tests and styling. */
  kind: 'replace-survey' | 'import-plan' | 'open-project' | 'new-plan' | 'delete-option' | 'delete-level' | 'clear-sketch' | 'starter'
  /** One question: "Replace your plan with house-plan.json?" */
  title: string
  /** The file it comes from. */
  file?: string
  /** Facts about what comes in: floor area, floors, site area… */
  facts: { label: string; value: string }[]
  /** What will change. */
  changes: string[]
  /** What is kept. */
  kept: string[]
  /** Something to check before going on (a plan landing off the block). */
  warning?: string | null
  /** Ways to line things up; the first is the one we suggest unless `choice` says otherwise. */
  choices?: ReviewChoice[]
  choice?: string
  /** What the choices are about, when it isn't how the block and house line up. */
  choicesLegend?: string
  /** A picture of the result when there are no choices. */
  thumb?: ProjectThumbnail | null
  /** The confirming button's words. */
  confirm: string
  /** Replaces something (a red-free but firm button), rather than only adding. */
  replaces: boolean
}

export interface Toast {
  id: number
  text: string
  /** A quiet link to go and look (Check the layers, after a survey import). The toast stays. */
  link?: { label: string; go: () => void }
  /** Put things back exactly as they were. */
  undo?: () => Promise<void> | void
  /** Runs once when the toast goes without Undo (time ran out, dismissed, or another toast took its place). */
  settle?: () => void
  /**
   * About the project as it opened ("Opened …", what a survey gave): it goes when you leave for
   * All projects, where it would only be in the way, and its Undo would act on a project you've left.
   */
  project?: boolean
  /**
   * Something went wrong (a file that couldn't be opened): it stays until it's dismissed or
   * another toast takes its place, and is announced straight away (role=alert), since a long
   * message can't be read, let alone acted on, in a few seconds.
   */
  error?: boolean
  ms: number
  /** When it came up (ms), so one raised by going somewhere isn't taken for one left from before. */
  at?: number
}

/** A survey whose contours weren't on the layers guessed: pick them by hand, then it opens. */
export interface LayersAsk {
  id: number
  fileName: string
  dxfText: string
  layers: PickLayersError['layers']
  roles: PickLayersError['roles']
  /** The survey with the layers picked, or null if it was put aside. */
  answer: (survey: SavedProject | null) => void
}

/** A survey whose unit looks like a slip for metres (./units.ts): metres, as marked, or null if it was put aside. */
export interface UnitsAsk extends UnitsDoubt {
  fileName: string
  answer: (a: 'metres' | 'marked' | null) => void
}

interface SafetyState {
  review: (Review & { answer: (choice: string | null) => void }) | null
  layers: LayersAsk | null
  units: UnitsAsk | null
  toast: Toast | null
  /** A flow is busy (reading a file, saving). */
  busy: boolean
}

/** What the one file picker is for: anything, or only a survey (Replace survey) or a plan (Import plan). */
export type PickMode = 'any' | 'survey' | 'plan'

export const useSafety = create<SafetyState>(() => ({ review: null, layers: null, units: null, toast: null, busy: false }))

const set = useSafety.setState
const get = useSafety.getState

/** Show a review and wait: resolves to the confirmed choice (`'ok'` when there are none), or null if cancelled. */
export function askReview(review: Review): Promise<string | null> {
  // A review already open is cancelled by the new one.
  get().review?.answer(null)
  return new Promise(resolve => {
    const answer = (choice: string | null) => {
      if (get().review?.answer === answer) set({ review: null })
      resolve(choice)
    }
    set({ review: { ...review, choice: review.choice ?? review.choices?.[0]?.id, answer } })
  })
}

let layersId = 0

/** Show the layer review for a survey with no contours found, and wait for the layers picked (null if cancelled). */
export function askLayers(e: PickLayersError): Promise<SavedProject | null> {
  get().layers?.answer(null)
  return new Promise(resolve => {
    const answer = (survey: SavedProject | null) => {
      if (get().layers?.answer === answer) set({ layers: null })
      resolve(survey)
    }
    set({ layers: { id: ++layersId, fileName: e.fileName, dxfText: e.dxfText, layers: e.layers, roles: e.roles, answer } })
  })
}

/** Pick another choice in the open review (it redraws its picture). */
export function chooseInReview(id: string) {
  const r = get().review
  if (r) set({ review: { ...r, choice: id } })
}

let toastId = 0

/** What went wrong, in the builder's own words; `otherwise` when it said nothing or its code couldn't be fetched. */
export const said = (err: unknown, otherwise: string): string => (err instanceof TypeError ? '' : (err as Error)?.message) || otherwise

/** Show a toast; with `undo`, it offers Undo for at least UNDO_MS. A toast already showing settles first. */
export function showToast(t: { text: string; link?: Toast['link']; undo?: Toast['undo']; settle?: Toast['settle']; project?: boolean; error?: boolean; ms?: number }): number {
  const old = get().toast
  const id = ++toastId
  set({ toast: { id, text: t.text, link: t.link, undo: t.undo, settle: t.settle, project: t.project, error: t.error, ms: t.ms ?? (t.undo || t.link ? UNDO_MS : NOTE_MS), at: Date.now() } })
  old?.settle?.()
  return id
}

/** The toast goes (time ran out, or it was closed): what it offered to undo stays done. */
export function dismissToast(id: number) {
  const t = get().toast
  if (t?.id !== id) return
  set({ toast: null })
  t.settle?.()
}

/** Off to All projects: a toast about the project as it opened goes (see Toast.project). */
export function leftProject() {
  const t = get().toast
  if (t?.project) dismissToast(t.id)
}

/** A note that has been up this long was about where you were, not about going somewhere else (ms). */
const NOTE_LEFT_BEHIND_MS = 1_000

/** Off to another tab: a plain note goes rather than cover what opens next. One that offers Undo or a link, and an error, stays its time. */
function leftTab() {
  const t = get().toast
  if (t && !t.undo && !t.link && !t.error && Date.now() - (t.at ?? 0) > NOTE_LEFT_BEHIND_MS) dismissToast(t.id)
}

const tabNow = (r: Route) => (r.kind === 'app' ? `${r.area}/${r.tab}` : r.kind)

// However you get there (the projects button, Back, a link), All projects clears them.
useRouter.subscribe((s, prev) => {
  if (s.route.kind === 'projects' && prev.route.kind !== 'projects') leftProject()
  if (tabNow(s.route) !== tabNow(prev.route)) leftTab()
})

/** Undo what the toast offers. Resolves once it's put back. */
export async function undoToast(id: number): Promise<void> {
  const t = get().toast
  if (t?.id !== id || !t.undo) return
  set({ toast: null })
  try {
    await t.undo()
  } catch (e) {
    showToast({ text: `That couldn’t be undone: ${(e as Error)?.message || 'storage error'}.` })
  }
}

// The one file picker: a hidden input the layer registers. Browsers open a picker only from
// inside the click (or key press) that asked, so it's clicked straight away, not after a render.

let picker: HTMLInputElement | null = null
let pickMode: PickMode = 'any'

export const ACCEPT: Record<PickMode, string> = {
  any: '.dxf,.xml,.csv,.txt,.json,application/json',
  survey: '.dxf,.xml,.csv,.txt',
  plan: '.json,application/json',
}

export function registerPicker(el: HTMLInputElement | null) {
  picker = el
}

/** Opens a picker of its own instead of the browser's (the desktop app's, in its projects folder). */
let ownPicker: ((mode: PickMode) => void) | null = null

export function setOwnPicker(p: ((mode: PickMode) => void) | null): void {
  ownPicker = p
}

/** What a picked file is handed to: the same as the hidden input's choice (SafetyLayer registers it). */
let pickedHandler: ((f: File, mode: PickMode) => void) | null = null

export function registerPicked(h: ((f: File, mode: PickMode) => void) | null): void {
  pickedHandler = h
}

/** A file picked some other way than the hidden input: opened exactly as one picked there would be. */
export function handlePicked(f: File, mode: PickMode): void {
  pickMode = mode
  pickedHandler?.(f, mode)
}

/** Open the file picker. Returns false where there's none (tests, or before the app has drawn). */
export function pickFile(mode: PickMode): boolean {
  pickMode = mode
  if (ownPicker) {
    ownPicker(mode)
    return true
  }
  if (!picker) return false
  picker.accept = ACCEPT[mode]
  picker.click()
  return true
}

/** What the picker was last opened for. */
export const pickedFor = () => pickMode
