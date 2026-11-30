// A handful of spots scored at every turn: the one piece of the search that is the same whether
// it runs on the page or on a background worker (src/bestspot/spot.worker.ts).

import type { Vec2 } from '../lib/geom'
import { scoreSpot, type SpotScore, type SpotSetup } from './score'

export interface ChunkScores {
  /** Each spot's best score at any turn, in the order the spots came; null where the house doesn't fit. */
  best: (number | null)[]
  /** Every spot and turn that fits, in the order tried. */
  scored: SpotScore[]
}

export function scoreChunk(setup: SpotSetup, spots: Vec2[], turns: number[]): ChunkScores {
  const best: (number | null)[] = []
  const scored: SpotScore[] = []
  for (const at of spots) {
    let top: number | null = null
    for (const r of turns) {
      const s = scoreSpot(setup, at, r)
      if ('total' in s) {
        scored.push(s)
        if (top === null || s.total > top) top = s.total
      }
    }
    best.push(top)
  }
  return { best, scored }
}
