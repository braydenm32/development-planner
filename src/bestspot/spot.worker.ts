// The best-spot search's scoring, off the page's thread: one of a few workers (src/bestspot/pool.ts),
// each scoring the spots it is handed with the same code the page would use.

import type { Vec2 } from '../lib/geom'
import { reviveGround } from '../lib/reviveGround'
import { scoreChunk, type ChunkScores } from './chunk'
import type { SpotSetup } from './score'

export type SpotJob = { setup: SpotSetup; turns: number[] } | { id: number; spots: Vec2[] }
export type SpotAnswer = { id: number } & ChunkScores

let setup: SpotSetup | null = null
let turns: number[] = []

self.onmessage = (e: MessageEvent<SpotJob>) => {
  const m = e.data
  if ('setup' in m) {
    // The ground arrives as plain numbers.
    setup = { ...m.setup, coarse: reviveGround(m.setup.coarse) }
    turns = m.turns
    return
  }
  if (!setup) throw new Error('No search set up')
  const answer: SpotAnswer = { id: m.id, ...scoreChunk(setup, m.spots, turns) }
  ;(self as unknown as Worker).postMessage(answer)
}
