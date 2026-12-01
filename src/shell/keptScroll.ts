// Scrolled lists keep their place. A panel's list (the estimate's groups, a tab's panel) that is
// drawn afresh while in use (a part arriving, a moment's "Opening…", a redraw round it) would
// start again at its top, so the next click lands on something else (the estimate jumping back
// to "Who builds it"). It comes back where it was instead, if it went only a moment ago; a list
// opened again later starts at its top, as a new tab's panel does.

import { useCallback } from 'react'

/** How long after a list goes that drawing it again puts it back where it was (ms). */
export const KEEP_MS = 2000

interface Kept {
  top: number
  /** When it went (Date.now()), or null while it's showing. */
  gone: number | null
}

const kept = new Map<string, Kept>()

/** Where to put a list back to as it is drawn again: its place when it went a moment ago, else nothing. */
export function keptTop(saved: Kept | undefined, now: number, within = KEEP_MS): number | null {
  if (!saved || saved.top <= 0) return null
  if (saved.gone === null) return saved.top
  return now - saved.gone <= within ? saved.top : null
}

/** A ref for a list that scrolls, which keeps its place under `key` across a redraw. */
export function useKeptScroll<T extends HTMLElement>(key: string) {
  return useCallback(
    (el: T | null) => {
      if (!el) return
      const top = keptTop(kept.get(key), Date.now())
      if (top !== null) el.scrollTop = top
      // Read as it scrolls: by the time it goes, a hidden list already reads 0.
      let last = el.scrollTop
      kept.set(key, { top: last, gone: null })
      const onScroll = () => {
        last = el.scrollTop
        kept.set(key, { top: last, gone: null })
      }
      el.addEventListener('scroll', onScroll, { passive: true })
      return () => {
        el.removeEventListener('scroll', onScroll)
        kept.set(key, { top: last, gone: Date.now() })
      }
    },
    [key],
  )
}
