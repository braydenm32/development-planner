// The suggested (and implied) retaining walls as boxes for the 3D view (src/components/SuggestedGhosts.tsx, NU-15).

import type { Vec2 } from '../lib/geom'
import type { WallSuggestion } from './suggest'

/** A ghost's thickness (m): about a block wall's. */
const GHOST_T = 0.2

export interface GhostBox {
  key: string
  /** Scene position of its centre: x east, y up (RL less refZ), z south. */
  at: [number, number, number]
  /** Length along the wall, height, thickness (m). */
  size: [number, number, number]
  /** Turn about the up axis (radians). */
  turn: number
  engineer: boolean
}

/**
 * Each straight run of each suggestion as a box. A cut wall rises from the levelled ground to the
 * ground it holds back; a fill wall drops from the levelled ground by its height. The step between
 * two of the house's own pads stands under the house, so it has no box: a box there would stand in
 * the rooms. (Suggestions across a driveway or inside the house are already taken out where
 * they're worked out, src/grading/walls.ts.)
 */
export function ghostBoxes(suggestions: Pick<WallSuggestion, 'key' | 'path' | 'kind' | 'level' | 'height' | 'engineer' | 'step'>[], refZ: number): GhostBox[] {
  const out: GhostBox[] = []
  for (const s of suggestions) {
    if (s.height < 0.05 || s.step) continue
    const base = s.kind === 'cut' ? s.level : s.level - s.height
    for (let i = 0; i + 1 < s.path.length; i++) {
      const [a, b]: [Vec2, Vec2] = [s.path[i], s.path[i + 1]]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const len = Math.hypot(dx, dy)
      if (len < 0.05) continue
      out.push({
        key: `${s.key}:${i}`,
        at: [(a[0] + b[0]) / 2, base + s.height / 2 - refZ, -(a[1] + b[1]) / 2],
        size: [len, s.height, GHOST_T],
        // Local x along the run: (cos t, 0, -sin t) is (dx, 0, -dy) / len.
        turn: Math.atan2(dy, dx),
        engineer: s.engineer,
      })
    }
  }
  return out
}
