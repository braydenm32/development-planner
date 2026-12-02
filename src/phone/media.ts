// A media query read from React (is this a phone, a wide window, a touch screen?), kept up to date.
// Its subscribe and read are made once per query, at module level: React drops and re-adds the
// listener whenever subscribe is a new function, and the plan editor re-renders on every pointer
// move. Each read still asks matchMedia, so a test can swap it between calls. It imports nothing
// of the app's, so any module can make one as it loads.

import { useSyncExternalStore } from 'react'

export interface MediaWatch {
  subscribe: (changed: () => void) => () => void
  /** Whether it matches now; null where there is no matchMedia. */
  get: () => boolean | null
}

/** Watch a media query. Make it once, outside any component. */
export function watchMedia(query: string): MediaWatch {
  const media = () => (typeof matchMedia === 'function' ? matchMedia(query) : null)
  return {
    subscribe: changed => {
      const m = media()
      m?.addEventListener('change', changed)
      return () => m?.removeEventListener('change', changed)
    },
    get: () => media()?.matches ?? null,
  }
}

const unknown = () => null

/** Whether a watched query matches; `otherwise` where there is no matchMedia (a server render, a test). */
export const useMedia = (w: MediaWatch, otherwise = false): boolean => useSyncExternalStore(w.subscribe, w.get, unknown) ?? otherwise
