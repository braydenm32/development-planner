// Panels' explanations (U6): the sentences that say what a panel is for and how its tool works.
// They show for a newcomer's first few sessions, then fold away; the ⓘ in each panel's header
// brings them back (and hides them again). The choice is kept on this device.

import { create } from 'zustand'

const KEY = 'explain-v1'
/** Sessions the explanations show before they fold, unless the ⓘ was used. */
const EXPLAIN_SESSIONS = 3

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
const explainShows = (v: Saved) => (v.choice ? v.choice === 'on' : v.sessions <= EXPLAIN_SESSIONS)

function startSession(): boolean {
  const v = read()
  const next = { ...v, sessions: v.sessions + 1 }
  write(next)
  return explainShows(next)
}

interface ExplainState {
  on: boolean
  /**
   * A phone's panels leave out the line under their title, to give what's in them the room; the ⓘ
   * shows it. Off as each visit starts, even while the other explanations show by themselves.
   */
  line: boolean
  /** The ⓘ: everything on or off. `phone`: the line has to be brought out too before it counts as on. */
  toggle: (phone?: boolean) => void
}

export const useExplain = create<ExplainState>((set, get) => ({
  on: typeof window === 'undefined' ? true : startSession(),
  line: false,
  toggle: phone => {
    const on = phone ? !(get().on && get().line) : !get().on
    write({ ...read(), choice: on ? 'on' : 'off' })
    set({ on, line: on && !!phone })
  },
}))
