// "Snapping off" beside the pointer, while it is.

import { useEffect, useState } from 'react'
import type { Vec2 } from '../lib/geom'
import type { SnapResult } from '../plan/snap'
import { useFollowed, type LiveValue } from './liveValue'
import { snapOffText, useSnapping } from './snapping'

interface Props {
  /** The snapped pointer while drawing or dragging, and whether it's one snapping applies to. */
  cursor: LiveValue<SnapResult | null>
  snaps: boolean
  S: (p: Vec2) => Vec2
}

export function SnapOffTag({ cursor, snaps, S }: Props) {
  const switchOn = useSnapping(s => s.on)
  // With the switch on, only while the key is held now: a point placed with it held earlier, or
  // just before a switch of tool, doesn't leave the tag up (TI-19).
  const alt = useAltHeld()
  const now = useFollowed(cursor)
  if (!now || !snaps || now.kind !== 'free' || (switchOn && !alt)) return null
  const [x, y] = S(now.p)
  return (
    <text className="snap-off-tag" x={x + 14} y={y + 24}>
      {snapOffText(switchOn)}
    </text>
  )
}

/** Whether Alt (Option) is held now. */
function useAltHeld(): boolean {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const on = (e: KeyboardEvent | PointerEvent) => setHeld(e.altKey)
    const off = () => setHeld(false)
    window.addEventListener('keydown', on)
    window.addEventListener('keyup', on)
    window.addEventListener('pointermove', on)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', on)
      window.removeEventListener('keyup', on)
      window.removeEventListener('pointermove', on)
      window.removeEventListener('blur', off)
    }
  }, [])
  return held
}
