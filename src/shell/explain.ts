// Panels' explanations (U6): the sentences that say what a panel is for and how its tool works.
// They show for a newcomer's first few sessions, then fold away; the ⓘ in each panel's header
// brings them back (and hides them again). The choice is kept on this device.

import { create } from 'zustand'

const KEY = 'explain-v1'
/** Sessions the explanations show before they fold, unless the ⓘ was used. */
export const EXPLAIN_SESSIONS = 3

type Saved = { sessions: number; choice?: 'on' | 'off' }

function read(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { sessions: Number(v?.sessions) || 0, choice: v?.choice === 'on' || v?.choice === 'off' ? v.choice : undefined }
  } catch {
    return { sessions: 0 }
  }
}

function write(v: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // Private windows: this session's choice only.
  }
}

/** Whether explanations show, from what's saved: the ⓘ's choice, else on for the first sessions. */
export const explainShows = (v: Saved) => (v.choice ? v.choice === 'on' : v.sessions <= EXPLAIN_SESSIONS)

function startSession(): boolean {
  const v = read()
  const next = { ...v, sessions: v.sessions + 1 }
  write(next)
  return explainShows(next)
}

export const useExplain = create<{ on: boolean; toggle: () => void }>((set, get) => ({
  on: typeof window === 'undefined' ? true : startSession(),
  toggle: () => {
    const on = !get().on
    write({ ...read(), choice: on ? 'on' : 'off' })
    set({ on })
  },
}))
