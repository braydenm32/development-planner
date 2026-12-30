// The search: every spot on a grid over the block, each at every turn worth trying, scored a few
// at a time so the page keeps responding (it hands the browser back its thread every few
// milliseconds), with progress and a way to stop. The best few, and the place the house is in now,
// are then worked out on the whole plan (./finalists.ts), and the top three that aren't the same
// spot twice are kept, beside the score of where it is now.

import type { Vec2 } from '../lib/geom'
import { scoreChunk } from './chunk'
import { scoreOnWorkers, workersHere } from './pool'
import { onPlan, spotAsk, type SpotAsk } from './finalists'
import { presentSpot, spotsToTry, turnsToTry, type SpotScore, type SpotSetup } from './score'

/** At most this many spot-and-turn tries: a few seconds on an ordinary laptop. */
const MAX_TRIES = 12000
/** Grid steps (m): no finer than this, and as fine as MAX_TRIES allows. */
const MIN_STEP = 0.5
/** Two of the top three are the same spot when their middles are closer than this (m) at much the same turn. */
const SAME_SPOT = 2
const SAME_TURN = 45
/** How many of the best are worked out on the whole plan before the top three are picked. */
const FINALISTS = 8
/** A search stops where it is after this long (ms), and keeps what it has. */
const TIME_LIMIT = 12000

export interface HeatCell {
  at: Vec2
  /** The best score with the house's middle here, at any turn tried; null where it doesn't fit. */
  score: number | null
}

export interface Heat {
  step: number
  cells: HeatCell[]
  /** Lowest and highest score that fits, for the key. */
  min: number
  max: number
}

export interface SearchResult {
  top: SpotScore[]
  /** The place the house is in now, scored the same way; null when it wasn't asked for. */
  here: SpotScore | null
  heat: Heat
  tried: number
  fitted: number
  turns: number
  /** It ran out of time and kept the best of what it had tried. */
  stopped: boolean
}

export interface SearchOptions {
  onProgress?: (done: number) => void
  /** Checked between slices: true stops the search, which then resolves null. */
  cancelled?: () => boolean
  /** How long each slice runs before giving the browser its thread back (ms). */
  sliceMs?: number
  /** Override the grid step (tests). */
  step?: number
  timeLimit?: number
  /** Score on the page's own thread even where background workers could be used. */
  onPage?: boolean
  /** Works a finalist out on the whole plan off the page (./away.ts); null when it couldn't, and the page does. */
  away?: (ask: SpotAsk, cancelled: () => boolean) => Promise<SpotScore | null>
  /** Leave the place the house is in now out of it (a mirrored house isn't there). */
  skipHere?: boolean
}

/** The grid step that keeps the tries within MAX_TRIES. */
function stepFor(lotArea: number, turns: number): number {
  const s = Math.sqrt((lotArea * turns) / MAX_TRIES)
  return Math.max(MIN_STEP, Math.ceil(s * 4) / 4)
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
const pause = () => new Promise<void>(r => setTimeout(r, 0))

const turnGap = (a: number, b: number) => {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180)
  return d
}

/** Whether two spots are different places to put the house: apart, or turned well apart. */
export const distinct = (a: SpotScore, b: SpotScore) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) >= SAME_SPOT || turnGap(a.rotation, b.rotation) >= SAME_TURN

/** The best `n` spots, best first, none the same spot as one before it. */
export function bestDistinct(spots: SpotScore[], n: number): SpotScore[] {
  const sorted = [...spots].sort((a, b) => b.total - a.total)
  const out: SpotScore[] = []
  for (const s of sorted) {
    if (out.length >= n) break
    if (out.every(o => distinct(o, s))) out.push(s)
  }
  return out
}

/** What's worth listing beside the place the house is in: elsewhere, or the same place done better. */
const worthListing = (spots: SpotScore[], here: SpotScore | null) => (here ? spots.filter(s => distinct(s, here) || !!here.misfit || s.total > here.total) : spots)

/** Whether a spot scores better than where the house is, as the scores are shown (to the whole number), or where it is doesn't count. */
export const beats = (s: SpotScore, here: SpotScore) => !!here.misfit || Math.round(s.total) > Math.round(here.total)

/** Search the block for the best spots. Resolves null when cancelled. */
export async function findBestSpots(setup: SpotSetup, o: SearchOptions = {}): Promise<SearchResult | null> {
  const turns = turnsToTry(setup.survey.boundary, setup.plan.placement.rotation)
  const step = o.step ?? stepFor(setup.lotArea, turns.length)
  const spots = spotsToTry(setup.survey.boundary, step)
  const total = spots.length * turns.length
  const slice = o.sliceMs ?? 12
  const limit = o.timeLimit ?? TIME_LIMIT
  const start = now()
  let mark = start
  let cells: HeatCell[] = []
  let scored: SpotScore[] = []
  let tried = 0
  let stopped = false
  // On the computer's spare cores where it has them: the same scores, sooner, and the page stays free.
  let spread = false
  if (!o.onPage && workersHere() > 0) {
    try {
      const r = await scoreOnWorkers(setup, spots, turns, {
        timeLimit: limit,
        cancelled: o.cancelled,
        onDone: n => o.onProgress?.((0.9 * n) / Math.max(1, spots.length)),
      })
      if (!r) return null
      cells = r.best.map((score, i) => ({ at: spots[i], score }))
      scored = r.scored
      tried = r.spots * turns.length
      stopped = r.stopped
      spread = true
    } catch {
      // No workers after all (an old browser, a blocked script): score on the page, as before.
      if (o.cancelled?.()) return null
    }
  }
  if (!spread) {
    for (const at of spots) {
      const one = scoreChunk(setup, [at], turns)
      tried += turns.length
      for (const s of one.scored) scored.push(s)
      cells.push({ at, score: one.best[0] })
      if (now() - mark > slice) {
        // Most of the work, out of 0.9: the finalists' checks are the rest.
        o.onProgress?.((0.9 * tried) / total)
        await pause()
        if (o.cancelled?.()) return null
        mark = now()
        if (mark - start > limit) {
          stopped = true
          break
        }
      }
    }
  }
  mark = now()
  // The best few and where it is now, on the whole plan, which can change their order.
  const present = o.skipHere ? null : presentSpot(setup)
  const finalists = [...(present ? [present] : []), ...bestDistinct(scored, FINALISTS)]
  const checked: SpotScore[] = []
  for (const f of finalists) {
    checked.push(await finish(setup, f, f === present, o))
    if (o.cancelled?.()) return null
    o.onProgress?.(0.9 + (0.1 * checked.length) / finalists.length)
    if (now() - mark > slice) {
      await pause()
      if (o.cancelled?.()) return null
      mark = now()
    }
  }
  const here = present ? checked.shift()! : null
  const fits = cells.filter(c => c.score !== null).map(c => c.score!)
  return {
    top: bestDistinct(worthListing(checked, here), 3),
    here,
    heat: { step, cells, min: fits.length ? Math.min(...fits) : 0, max: fits.length ? Math.max(...fits) : 0 },
    tried,
    fitted: scored.length,
    turns: turns.length,
    stopped,
  }
}

/** One finalist worked out on the whole plan: off the page where it can be. One that can't be worked out keeps its quick score. */
async function finish(setup: SpotSetup, spot: SpotScore, here: boolean, o: SearchOptions): Promise<SpotScore> {
  const ask = spotAsk(setup, spot, here)
  if (!ask) return spot
  const cancelled = () => !!o.cancelled?.()
  const got = o.away ? await o.away(ask, cancelled) : null
  if (got || cancelled()) return got ?? spot
  try {
    return onPlan(ask, setup.full!.survey, setup.full!.terrain)
  } catch (e) {
    console.error(e)
    return spot
  }
}
