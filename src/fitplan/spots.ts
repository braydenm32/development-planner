// The best spot for a builder's plan: the app's own best-spot search (src/bestspot) run on the
// house as drawn and again mirrored, since a builder will build most plans either way round. The
// turns are the search's own (square to the block, 15° either way, each quarter turn). The top
// three of both, best first and none the same spot twice, can be saved as design options.

import type { CheckTree } from '../checks/types'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { spotPlan, spotSetup, type SpotScore } from '../bestspot/score'
import { distinct, findBestSpots, type SearchOptions } from '../bestspot/search'
import type { PlanningFacts } from '../map/planning'
import type { Plan } from '../plan/model'
import { moveHouse, type HouseMove, type SiteFrame } from '../plan/moveHouse'
import { locationOf } from '../sun/location'
import { mapNorthNow } from '../sun/mapNorth'
import { flipHouse } from './house'

export interface FitSpot {
  spot: SpotScore
  /** The house mirrored there. */
  flipped: boolean
}

export interface FitSearch {
  top: FitSpot[]
  /** Where the house is now, scored the same way. */
  here: FitSpot | null
  tried: number
  fitted: number
  stopped: boolean
}

export interface FitSearchInput {
  plan: Plan
  survey: Survey
  terrain: Terrain
  trees?: CheckTree[]
  dem?: boolean
  planning?: PlanningFacts | null
}

/** The best `n` of both, best first, none the same spot (and the same way round) as one before it. */
export function bestOfBoth(spots: FitSpot[], n: number): FitSpot[] {
  const out: FitSpot[] = []
  for (const s of [...spots].sort((a, b) => b.spot.total - a.spot.total)) {
    if (out.length >= n) break
    if (out.every(o => o.flipped !== s.flipped || distinct(o.spot, s.spot))) out.push(s)
  }
  return out
}

/** Search the block for the house as drawn and mirrored. Resolves null when cancelled or there's no house. */
export async function findFitSpots({ plan, survey, terrain, trees = [], dem = false, planning = null }: FitSearchInput, o: SearchOptions = {}): Promise<FitSearch | null> {
  const flipped = flipHouse(plan)
  const ways = [
    { plan, flipped: false },
    { plan: flipped, flipped: true },
  ]
  const all: FitSpot[] = []
  let tried = 0
  let fitted = 0
  let stopped = false
  let here: FitSpot | null = null
  // True north as the sun takes it: from the map fit while the block is placed.
  const north = locationOf(plan).trueNorth ?? 0
  for (const [i, w] of ways.entries()) {
    const setup = spotSetup({ plan: w.plan, survey, natural: terrain.grid, terrain, trees, dem, north, planning, mapNorth: mapNorthNow() })
    if (!setup) return null
    const r = await findBestSpots(setup, { ...o, skipHere: w.flipped, onProgress: p => o.onProgress?.((i + p) / ways.length), timeLimit: o.timeLimit ?? 8000 })
    if (!r) return null
    all.push(...r.top.map(spot => ({ spot, flipped: w.flipped })))
    if (r.here) here = { spot: r.here, flipped: w.flipped }
    tried += r.tried
    fitted += r.fitted
    stopped = stopped || r.stopped
  }
  return { top: bestOfBoth(all, 3), here, tried, fitted, stopped }
}

/**
 * The house moved to a spot (mirrored first when the spot is for the mirrored house), with what
 * belongs with it as every other move of the house takes it (src/plan/moveHouse.ts): the
 * driveway keeps its street end, and the outdoor things touching the house go too.
 */
export function fitSpotMove(plan: Plan, s: FitSpot, site: SiteFrame): HouseMove {
  const house = s.flipped ? flipHouse(plan) : plan
  return moveHouse(house, spotPlan(house, s.spot).placement, site)
}

/** What a spot is called as an option. */
export const fitSpotName = (i: number, s: FitSpot) => `Best spot ${i + 1}${s.flipped ? ', flipped' : ''}`
