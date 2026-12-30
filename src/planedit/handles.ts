// Where the handles sit that turn or change what is picked: beside the thing, a set distance on the screen.

import type { Vec2 } from '../lib/geom'
import type { Pt } from '../phone/gestures'
import { furnitureToPlan } from '../plan/furniture'
import type { Furniture, Roof } from '../plan/model'
import { ringsCentre } from '../plan/placement'
import type { PlanScene } from './usePlanScene'
import type { PlanScreen } from './useViewport'

export type PlanHandles = ReturnType<typeof planHandles>

export function planHandles(scene: PlanScene, screen: PlanScreen) {
  const { moveRings } = scene
  const { S, v } = screen
  /** The round handle in front of a selected piece of furniture that turns it. */
  const turnHandle = (f: Furniture) => furnitureToPlan(f, [0, -f.depth / 2 - 22 / v.k])

  /** Where each roof edge's marker sits: the middle of the edge, out in the overhang. */
  const roofMarkers = (r: Roof): Vec2[] =>
    r.pts.map((p, i) => {
      const q = r.pts[(i + 1) % r.pts.length]
      const d: Vec2 = [q[0] - p[0], q[1] - p[1]]
      const l = Math.hypot(d[0], d[1]) || 1
      const out = Math.max(r.overhang / 2, 14 / v.k)
      return [(p[0] + q[0]) / 2 + (d[1] / l) * out, (p[1] + q[1]) / 2 - (d[0] / l) * out] as Vec2
    })

  /** The house's turn handle and middle on the screen, while the Move tool is out. */
  const houseTurnHandle = (): { at: Pt; handle: Pt } | null => {
    if (!moveRings?.length) return null
    const mid = ringsCentre(moveRings)
    if (!mid) return null
    const at = S(mid)
    const top = Math.min(...moveRings.flat().map(p => S(p)[1]))
    return { at, handle: [at[0], top - 28] }
  }
  return { turnHandle, roofMarkers, houseTurnHandle }
}
