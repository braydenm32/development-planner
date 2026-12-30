// A card that opens in a long panel with its own buttons (an edge choice compared, Balance's
// preview, a painted level before and after) is brought into sight once it has drawn: all of it
// where it fits, or from its top where it doesn't, so what it says is read before its buttons are
// pressed. Its button row stays at the foot of the panel while the card is scrolled through
// (grading.css, .cf-actions). On a phone a panel too short for the card is pulled up to full height
// while the card is open.

import { useEffect, useRef } from 'react'
import { useSheetSize } from '../phone/sheetDrag'

/** A ref for the card's button row: its card is scrolled into sight (no further than needed) each time `ready` turns true. */
export function useShowActions<T extends HTMLElement>(ready: boolean) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!ready) return
    const el = ref.current
    if (!el || typeof el.scrollIntoView !== 'function') return
    const card = el.closest<HTMLElement>('.cf-balance-card') ?? el
    const body = el.closest<HTMLElement>('.panel-body')
    const tooTall = () => !!body && card.offsetHeight > body.clientHeight
    const raise = !!el.closest('.app-shell.phone') && tooTall() && !useSheetSize.getState().tall
    if (raise) useSheetSize.setState({ tall: true })
    // Instant where motion is turned down.
    const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const show = () => card.scrollIntoView({ block: tooTall() ? 'start' : 'nearest', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' })
    const t = raise ? setTimeout(show, 60) : void show()
    return () => {
      clearTimeout(t ?? undefined)
      if (raise) useSheetSize.setState({ tall: false })
    }
  }, [ready])
  return ref
}
