// Walk-through's state outside the 3D view: whether it's on, where (for the panel and the
// announcements), and the asks from buttons, the menu and search. The moves themselves live in
// the render loop (./WalkRig.tsx); what's held down goes in `held`, never through React.

import { create } from 'zustand'
import type { ViewSettings } from '../lib/storage'
import { takeKeys } from '../nav/keys'

/** The walking speed a walk starts at, as an index into SPEEDS (./walk.ts): 1.4 m/s, a steady walk. */
export const START_SPEED = 1

/** A way to move: from the keys, or the on-screen pad. */
export type WalkMove = 'forward' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight'

interface WalkState {
  /** Walking now. */
  active: boolean
  /** An ask to start, from a room (its id) or anywhere (null room); `n` counts them. Kept until the 3D view takes it. */
  ask: { room: string | null; n: number } | null
  /** "Ground floor · Kitchen". */
  place: string
  /** The level walked on, by its place in the walk's levels (lowest first). */
  level: number
  /** Whether there is a level to go up or down to from here. */
  up: boolean
  down: boolean
  /** Index into SPEEDS. */
  speed: number
  /** Go up (+1) or down (−1); `n` counts them. */
  climb: { dir: 1 | -1; n: number } | null
  /** Asked to stop; the 3D view puts the camera back. */
  leaveN: number
  start: (room?: string | null) => void
  leave: () => void
  goLevel: (dir: 1 | -1) => void
  /** The 3D view's report of where it is now. */
  set: (s: Partial<Pick<WalkState, 'active' | 'place' | 'level' | 'up' | 'down' | 'speed'>>) => void
}

export const useWalk = create<WalkState>((set, get) => ({
  active: false,
  ask: null,
  place: '',
  level: 0,
  up: false,
  down: false,
  speed: START_SPEED,
  climb: null,
  leaveN: 0,
  start: (room = null) => set({ ask: { room, n: (get().ask?.n ?? 0) + 1 } }),
  leave: () => set({ ask: null, leaveN: get().leaveN + 1 }),
  goLevel: dir => set({ climb: { dir, n: (get().climb?.n ?? 0) + 1 } }),
  set: s => set(s),
}))

// While walking, the plain keys are the walk's: no other single-key shortcut fires (src/nav/keys.ts).
useWalk.subscribe((s, prev) => s.active !== prev.active && takeKeys(s.active))

/** What's held down right now, from the keys and the on-screen pad; read each frame. */
export const held = new Set<WalkMove>()

/** One quick tap of a pad button, or a press of it from the keyboard (Enter or Space): a single stride or turn, taken by the next frame. */
export const taps: WalkMove[] = []

/** Held this long (ms), a pad button is held down and keeps going; let go sooner, it was a tap. */
const HOLD_MS = 220

/**
 * A finger on a pad button: a quick tap is one set stride or turn, the same as from the keyboard
 * (journey-29: it used to move only while held, so a tap did next to nothing); held, it keeps
 * going until let go. `up` and `cancel` can both be called for one press; only the first counts.
 */
export function padPress(move: WalkMove) {
  let wait: ReturnType<typeof setTimeout> | null = null
  const end = (tap: boolean) => {
    if (wait !== null) {
      clearTimeout(wait)
      wait = null
      if (tap) taps.push(move)
    }
    held.delete(move)
  }
  return {
    down: () => {
      if (wait !== null) clearTimeout(wait)
      wait = setTimeout(() => {
        wait = null
        held.add(move)
      }, HOLD_MS)
    },
    up: () => end(true),
    cancel: () => end(false),
  }
}

/** The 3D view's settings while walking: the house and all its levels show, whatever the Show menu leaves off. The settings themselves aren't touched, so its choices are back on leaving (3d-19). */
export const walkingView = (view: ViewSettings, walking: boolean): ViewSettings => (walking && (!view.showHouse || view.hiddenLevels.length) ? { ...view, showHouse: true, hiddenLevels: [] } : view)

const KEYS: Record<string, WalkMove> = {
  ArrowUp: 'forward',
  w: 'forward',
  ArrowDown: 'back',
  s: 'back',
  ArrowLeft: 'left',
  a: 'left',
  ArrowRight: 'right',
  d: 'right',
  q: 'turnLeft',
  e: 'turnRight',
}

/** The move a key makes while walking: arrows and W A S D walk and step sideways, Q and E turn. */
export const walkMove = (key: string): WalkMove | null => KEYS[key.length === 1 ? key.toLowerCase() : key] ?? null
