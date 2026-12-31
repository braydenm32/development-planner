// A value that follows the pointer (where it is, what it snapped to, what it is over), kept out of the
// plan editor's own state so that moving the pointer doesn't draw the plan again: only the small
// pieces that show it (Following.tsx, src/planedit/LiveSheet.tsx) hear of a change and are drawn.
// Handlers and keys read it as it is when they run.

import { useState, useSyncExternalStore } from 'react'

export interface LiveValue<T> {
  /** The value now. */
  readonly now: T
  set: (to: T) => void
  /** Hear of each change; the answer stops it. */
  listen: (heard: () => void) => () => void
}

export function liveValue<T>(first: T): LiveValue<T> {
  let now = first
  const listeners = new Set<() => void>()
  return {
    get now() {
      return now
    },
    set: to => {
      if (Object.is(to, now)) return
      now = to
      for (const heard of listeners) heard()
    },
    listen: heard => {
      listeners.add(heard)
      return () => listeners.delete(heard)
    },
  }
}

/** One of these for the life of a component, which isn't drawn again when it changes. */
export function useLiveValue<T>(first: T): LiveValue<T> {
  return useState(() => liveValue(first))[0]
}

/** The value, or what `read` makes of it, drawing whoever asks again when that changes. */
export function useFollowed<T>(value: LiveValue<T>): T
export function useFollowed<T, R extends string | number | boolean | null>(value: LiveValue<T>, read: (now: T) => R): R
export function useFollowed<T>(value: LiveValue<T>, read?: (now: T) => unknown) {
  const at = () => (read ? read(value.now) : value.now)
  return useSyncExternalStore(value.listen, at, at)
}
