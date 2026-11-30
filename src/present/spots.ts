// Present's camera spots and how keys and swipes move between them, as plain logic.
// Each spot is one of the 3D view's camera presets (src/phone/camera.ts).

import type { Preset } from '../phone/camera'

export interface Spot {
  id: string
  label: string
  preset: Preset
  /** The camera turns slowly round the house while it rests here; Street view stays put, as a person on the footpath would. */
  orbits: boolean
}

export const SPOTS: Spot[] = [
  { id: 'front', label: 'Front', preset: 'front', orbits: true },
  { id: 'street', label: 'Street', preset: 'street', orbits: false },
  { id: 'back', label: 'Back', preset: 'rear', orbits: true },
  { id: 'aerial', label: 'Aerial', preset: 'aerial', orbits: true },
]

/** The spot `by` steps on from `i`, round and round. */
export function stepSpot(i: number, by: number, n = SPOTS.length): number {
  return (((i + by) % n) + n) % n
}

export type PresentMove = { step: 1 | -1 } | { to: number } | { leave: true }

/** What a key does while presenting; null leaves the key to the rest of the view (zoom, say). */
export function presentKey(key: string, n = SPOTS.length): PresentMove | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
    case 'PageDown':
    case ' ':
      return { step: 1 }
    case 'ArrowLeft':
    case 'ArrowUp':
    case 'PageUp':
      return { step: -1 }
    case 'Home':
      return { to: 0 }
    case 'End':
      return { to: n - 1 }
    case 'Escape':
      return { leave: true }
  }
  const d = Number(key)
  if (Number.isInteger(d) && d >= 1 && d <= n) return { to: d - 1 }
  return null
}

/** A swipe moves on (to the left) or back (to the right): quick, mostly sideways and long enough to mean it. */
export const SWIPE_MIN = 50
export const SWIPE_MS = 800

export function swipeStep(dx: number, dy: number, ms: number): 1 | -1 | 0 {
  if (ms > SWIPE_MS || Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.5) return 0
  return dx < 0 ? 1 : -1
}

/** How fast the slow orbit turns: OrbitControls' autoRotateSpeed, where 2 is once round in 30 s. 0.35 is about three minutes. */
export const ORBIT_SPEED = 0.35
/** After arriving at a spot (or a pinch), the camera rests this long before it starts to turn (ms). */
export const ORBIT_REST = 2500
