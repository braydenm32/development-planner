// The way in and out of a top bar chip's popover (./LocalSave.tsx, ./SyncChip.tsx): its first
// button takes focus as it opens, and a tap outside the chip and popover, or Escape, closes it.
// Escape is the popover's alone (the app's own keys never see it) and puts focus back on the chip.

import { useEffect, useEffectEvent, useRef, type RefObject } from 'react'

/**
 * For a chip's popover, mounted only while it is open. `wrap` holds both the chip (`.cl-chip`) and
 * the popover; the ref returned goes on the popover.
 */
export function usePopDismiss(wrap: RefObject<HTMLElement | null>, onClose: () => void) {
  const pop = useRef<HTMLDivElement>(null)
  const close = useEffectEvent(onClose)
  useEffect(() => {
    pop.current?.querySelector<HTMLElement>('button')?.focus()
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close()
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
      wrap.current?.querySelector<HTMLElement>('.cl-chip')?.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc, true)
    }
  }, [wrap])
  return pop
}
