// A finalist worked out on the earthworks worker (src/plan/earthAside.ts), so the page stays free
// while it is. Null when the worker can't, isn't there, or doesn't answer: the page does it then.

import { workAside } from '../plan/earthAway'
import type { SpotAsk } from './finalists'
import type { SpotScore } from './score'

/** A worker that hasn't answered in this long (ms) isn't waited for. */
const WAIT_MS = 15000

export function spotAway(ask: SpotAsk, cancelled: () => boolean): Promise<SpotScore | null> {
  return new Promise(resolve => {
    const start = Date.now()
    let off: (() => void) | null = null
    const end = (got: SpotScore | null) => {
      clearInterval(watch)
      resolve(got)
    }
    // Stop is noticed while it works, and so is a block closed under it (which drops the ask without a word).
    const watch = setInterval(() => {
      if (!cancelled() && Date.now() - start < WAIT_MS) return
      off?.()
      end(null)
    }, 50)
    off = workAside({ kind: 'spot', ask }, end)
    if (!off) end(null)
  })
}
