// A small popover's way out: a tap outside it, or Escape (the level menu, the key, the 3D Show menu).

import { useEffect, useEffectEvent, useRef } from 'react'

/** Close a small popover on a tap outside it, or on Escape. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  // The latest close, so the listeners stay put while the popover's owner re-renders (the plan
  // editor does on every pointer move): callers pass a new close each render.
  const onClose = useEffectEvent(close)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return ref
}
