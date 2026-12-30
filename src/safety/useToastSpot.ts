// Where the app's messages go on a computer: both kinds, the one with Undo (./SafetyLayer.tsx) and the
// frame's own (src/shell/AppShell.tsx), sit in the same place, one over the other.

import { useLayoutEffect, useMemo, useState, type CSSProperties } from 'react'
import { useRouter } from '../nav/router'
import { toastSpot } from './store'

/**
 * Where a message goes on a computer's layout, as its style: over the plan beside the open panel
 * (./store.ts toastSpot), and above the hint at its foot, or the sun study's card where that is open
 * (--toast-foot, read by safety.css and shell.css).
 */
export function useToastSpot(): CSSProperties | undefined {
  const [spot, setSpot] = useState<{ left: number; maxWidth: number; foot: number } | null>(null)
  // Again when the place changes: a panel opens or closes with it.
  const route = useRouter(s => s.route)
  useLayoutEffect(() => {
    const place = () => {
      const main = document.querySelector<HTMLElement>('.app-shell:not(.phone) .shell-main')
      if (!main) return setSpot(null)
      const css = getComputedStyle(main)
      const px = (name: string) => parseFloat(css.getPropertyValue(name)) || 0
      const at = toastSpot(main.getBoundingClientRect(), px('--free-left'), px('--free-right'))
      const hint = (main.querySelector('.sun-card') ?? main.querySelector('.readout'))?.getBoundingClientRect()
      setSpot(at && { ...at, foot: hint?.height ? Math.round(window.innerHeight - hint.top) + 8 : 0 })
    }
    place()
    // And once the new place has drawn, its canvas a moment after.
    const frame = requestAnimationFrame(place)
    const later = setTimeout(place, 600)
    window.addEventListener('resize', place)
    // The sun study's card opening or closing under it.
    const main = document.querySelector('.app-shell:not(.phone) .shell-main')
    const watch = main && typeof MutationObserver !== 'undefined' ? new MutationObserver(place) : null
    if (main) watch?.observe(main, { childList: true })
    return () => {
      watch?.disconnect()
      cancelAnimationFrame(frame)
      clearTimeout(later)
      window.removeEventListener('resize', place)
    }
  }, [route])
  return useMemo(() => (spot ? ({ left: spot.left, maxWidth: spot.maxWidth, '--toast-foot': `${spot.foot}px` } as CSSProperties) : undefined), [spot])
}
