// How tall the hint at the foot of the plan is just now, for the scale bar: on a small window the
// hint has a line of its own under it, and it runs to two or three lines (shell.css, .scalebar).

import { useLayoutEffect, useRef } from 'react'

/** Put on the scale bar: sets `--hint-h` on it, from the hint beside it in the plan. */
export function useHintHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const hint = el?.parentElement?.querySelector<HTMLElement>(':scope > .readout')
    if (!el || !hint) return
    const set = () => el.style.setProperty('--hint-h', `${hint.offsetHeight}px`)
    set()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(set)
    ro.observe(hint)
    return () => ro.disconnect()
  }, [])
  return ref
}
