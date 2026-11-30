// The best-spot search spread over the computer's spare cores: a few background workers, each
// handed a few spots at a time, the answers put back in the order the spots were in, so the
// result is the same as scoring them one after another on the page. The page's own thread only
// hands out work and reports progress, so it stays free the whole time.

import type { Vec2 } from '../lib/geom'
import type { SpotScore, SpotSetup } from './score'
import type { SpotAnswer, SpotJob } from './spot.worker'

/** Spots handed to a worker at a time: small enough that progress, Stop and the time limit stay prompt. */
export const CHUNK = 6
/** At most this many workers: past it the gain is small and each has the search's setup to copy. */
export const MAX_WORKERS = 6

/** How many workers to use here: one core is left for the page. None where workers aren't available. */
export function workersHere(): number {
  if (typeof Worker === 'undefined' || typeof navigator === 'undefined') return 0
  return Math.min(MAX_WORKERS, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
}

export interface PoolResult {
  /** Each spot's best score, for the spots reached, in order. */
  best: (number | null)[]
  scored: SpotScore[]
  /** Spots scored: all of them unless time ran out. */
  spots: number
  stopped: boolean
}

export interface PoolOptions {
  onDone?: (spots: number) => void
  cancelled?: () => boolean
  /** Stop handing out work after this long (ms). */
  timeLimit: number
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/**
 * Score every spot at every turn on background workers. Resolves null when cancelled, and
 * rejects when the workers can't be used (the caller then scores on the page instead).
 */
export function scoreOnWorkers(setup: SpotSetup, spots: Vec2[], turns: number[], o: PoolOptions): Promise<PoolResult | null> {
  const chunks: Vec2[][] = []
  for (let i = 0; i < spots.length; i += CHUNK) chunks.push(spots.slice(i, i + CHUNK))
  const count = Math.min(workersHere(), Math.max(1, chunks.length))
  // The finalists' full checks stay on the page: their survey and ground needn't be copied.
  const lean: SpotSetup = { ...setup, full: undefined }
  return new Promise((resolve, reject) => {
    const start = now()
    const answers: (SpotAnswer | undefined)[] = []
    const workers: Worker[] = []
    let next = 0
    let out = 0
    let done = 0
    let over = false
    let stopped = false
    const end = (f: () => void) => {
      if (over) return
      over = true
      clearInterval(watch)
      for (const w of workers) w.terminate()
      f()
    }
    const finish = () =>
      end(() => {
        const got = answers.slice(0, next) as SpotAnswer[]
        resolve({ best: got.flatMap(a => a.best), scored: got.flatMap(a => a.scored), spots: done, stopped })
      })
    const hand = (w: Worker) => {
      if (over) return
      if (o.cancelled?.()) return end(() => resolve(null))
      if (next < chunks.length && now() - start > o.timeLimit) stopped = true
      if (next >= chunks.length || stopped) {
        if (!out) finish()
        return
      }
      const id = next++
      out++
      w.postMessage({ id, spots: chunks[id] } satisfies SpotJob)
    }
    // Stop is noticed between answers too.
    const watch = setInterval(() => {
      if (o.cancelled?.()) end(() => resolve(null))
    }, 50)
    try {
      for (let i = 0; i < count; i++) {
        const w = new Worker(new URL('./spot.worker.ts', import.meta.url), { type: 'module' })
        workers.push(w)
        w.onmessage = (e: MessageEvent<SpotAnswer>) => {
          if (over) return
          answers[e.data.id] = e.data
          out--
          done += e.data.best.length
          o.onDone?.(done)
          hand(w)
        }
        w.onerror = e => {
          e.preventDefault?.()
          end(() => reject(new Error(e.message || 'The search’s worker stopped')))
        }
        w.onmessageerror = () => end(() => reject(new Error('The search’s worker sent something unreadable')))
        w.postMessage({ setup: lean, turns } satisfies SpotJob)
        hand(w)
      }
    } catch (e) {
      end(() => reject(e instanceof Error ? e : new Error(String(e))))
    }
  })
}
