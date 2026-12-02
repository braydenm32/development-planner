// A card that opens in a long panel with its own buttons (an edge choice compared, Balance's
// preview, a painted level before and after) brings those buttons into sight once it has drawn,
// so "Use …" and "Keep …" are never left below the fold. Its button row also stays at the foot of
// the panel while the card is scrolled through (grading.css, .cf-actions).

import { useEffect, useRef } from 'react'

/** A ref for the card's button row: scrolled into sight (no further than needed) each time `ready` turns true. */
export function useShowActions<T extends HTMLElement>(ready: boolean) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!ready) return
    const el = ref.current
    if (!el || typeof el.scrollIntoView !== 'function') return
    // Instant where motion is turned down.
    const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' })
  }, [ready])
  return ref
}
