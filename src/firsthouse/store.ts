// The guided first house's place, per project, kept on this device: which step is open, the steps
// seen, and whether it was put away. A new, empty project offers it once; ⌘K brings it back.

import { create } from 'zustand'
import { GUIDE_STEPS, type GuideStepId } from './steps'

const KEY = 'first-house-v1'

export interface GuideState {
  /** Showing now. */
  open: boolean
  step: number
  seen: GuideStepId[]
  /** Put away with Skip: it doesn't offer itself again for this project. */
  skipped: boolean
}

type Saved = Record<string, Omit<GuideState, 'open'>>

function readAll(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' ? (v as Saved) : {}
  } catch {
    return {}
  }
}

function writeOne(project: string, s: GuideState) {
  try {
    const all = readAll()
    all[project] = { step: s.step, seen: s.seen, skipped: s.skipped }
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // Private windows: this visit only.
  }
}

const FRESH: GuideState = { open: false, step: 0, seen: [], skipped: false }

export const useFirstHouse = create<GuideState & { project: string | null }>(() => ({ ...FRESH, project: null }))

/** Load a project's place in the guide (on opening it). */
export function loadGuide(project: string | null) {
  if (project && project === useFirstHouse.getState().project) return
  if (!project) return useFirstHouse.setState({ ...FRESH, project: null })
  const s = readAll()[project]
  const step = Math.min(Math.max(0, Number(s?.step) || 0), GUIDE_STEPS.length - 1)
  useFirstHouse.setState({ open: false, step, seen: Array.isArray(s?.seen) ? s!.seen : [], skipped: !!s?.skipped, project })
}

function save(patch: Partial<GuideState>) {
  useFirstHouse.setState(patch)
  const { project, ...s } = useFirstHouse.getState()
  if (project) writeOne(project, s)
}

/** Whether a saved place exists for the project, so the guide offers itself only to a new one. */
export const guideKnown = (project: string) => project in readAll()

/** A project deleted for good: its place in the guide goes too (src/projects/extras.ts). */
export function forgetGuide(project: string) {
  try {
    const all = readAll()
    if (!(project in all)) return
    delete all[project]
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** Open the guide at a step (the one it was left at, unless told). */
export function openGuide(step?: number) {
  const s = useFirstHouse.getState()
  save({ open: true, skipped: false, step: step ?? s.step })
}

/** Go to a step; the one left is seen. */
export function goToStep(step: number) {
  const s = useFirstHouse.getState()
  const left = GUIDE_STEPS[s.step]?.id
  save({ step: Math.min(Math.max(0, step), GUIDE_STEPS.length - 1), seen: left && !s.seen.includes(left) ? [...s.seen, left] : s.seen })
}

/** Close it; Skip also stops it offering itself again for this project. */
export function closeGuide(skip = false) {
  const s = useFirstHouse.getState()
  const at = GUIDE_STEPS[s.step]?.id
  save({ open: false, skipped: skip || s.skipped, seen: at && !s.seen.includes(at) ? [...s.seen, at] : s.seen })
}
