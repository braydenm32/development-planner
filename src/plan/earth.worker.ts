// The cut and fill worked out off the page's thread: the same earthFrom the page uses, on the
// natural ground it was sent once, with the level that balances cut and fill found while it's here.
// It remembers each levelled area's shape between changes, as the page does (prepareEarthworks).
//
// With the earthworks it works out what the checks measure about the design (src/checks/measure.ts)
// and the winter sun (src/sun/facts.ts), by the page's own code on the same design, so the page
// has them the moment the earthworks show instead of stopping to work them out.

import { measure, type Measures } from '../checks/measure'
import type { CheckTree } from '../checks/types'
import { balancingShift } from '../lib/earthworks'
import { reviveGround, type PlainGround } from '../lib/reviveGround'
import type { Survey } from '../lib/survey'
import type { Heightfield, SiteStats, Terrain } from '../lib/terrain'
import { sunFacts, type SunFacts } from '../sun/facts'
import { setMapNorth } from '../sun/mapNorth'
import type { SunDate } from '../sun/solar'
import type { Plan } from './model'
import { finishedContours, type PlainContours } from './finishedContours'
import { earthFrom, type Earth, type EarthInputs } from './useEarthworks'

/** What the measures and the sun are worked out from, besides the earthworks. */
export interface NumbersAsk {
  plan: Plan
  trees: CheckTree[]
  dem: boolean
  /** True north from the block's place on the map (src/sun/mapNorth.ts), when it's placed. */
  north: number | null
  date: SunDate
}

export type EarthJob =
  | { site: { ground: PlainGround; survey: Survey; stats: SiteStats } }
  /** `have`: the page already shows the earthworks for `key`, so they needn't come back. */
  | { id: number; key: string; have?: boolean; numbers?: NumbersAsk }

/** The measures without the ground and the trees, which the page already has: `ground` says whether there was any. */
export type PlainMeasures = Omit<Measures, 'ground' | 'trees'> & { ground: boolean }

/**
 * The earthworks without the natural ground, which the page already has. Null where the page said
 * it has them. `contours` are the finished ground's, for the plan, when there is cut or fill.
 */
export type EarthAnswer =
  | { id: number; earth: Earth | null; shift: number | null; contours?: PlainContours | null; measures: PlainMeasures | null; sun: SunFacts | null }
  | { id: number; error: string }

let ground: Heightfield | null = null
let survey: Survey | null = null
let terrain: Terrain | null = null
/** The last earthworks worked out: a change that leaves them as they are uses them again. */
let kept: { key: string; earth: Earth; shift: number | null } | null = null
/** The newest job asked for: an older one stops at its next breath. */
let newest = 0

const breath = () => new Promise<void>(r => setTimeout(r, 0))
const post = (a: EarthAnswer) => (self as unknown as Worker).postMessage(a)

async function work(m: Extract<EarthJob, { id: number }>) {
  let answer: EarthAnswer
  try {
    if (!ground || !survey || !terrain) throw new Error('No ground yet')
    if (kept?.key !== m.key) {
      const earth = earthFrom(ground, survey.boundary, JSON.parse(m.key) as EarthInputs)
      kept = { key: m.key, earth, shift: earth.platforms.length > 0 ? balancingShift(earth.prep) : null }
    }
    const { earth, shift } = kept
    let measures: PlainMeasures | null = null
    let sun: SunFacts | null = null
    const n = m.numbers
    if (n) {
      // A newer change arrives between the steps: this one is dropped for it.
      await breath()
      if (newest !== m.id) return
      try {
        const { trees: _trees, ground: had, ...rest } = measure({ plan: n.plan, survey, terrain, earth, trees: n.trees, dem: n.dem })
        measures = { ...rest, ground: !!had }
        await breath()
        if (newest !== m.id) return
        setMapNorth(n.north === null ? null : { trueNorth: n.north })
        sun = sunFacts({ plan: n.plan, boundary: survey.boundary, origin: survey.origin, ground: earth.result.grid, date: n.date })
      } catch (err) {
        // The page works out whichever didn't come, as it always did.
        console.error(err)
      }
    }
    if (m.have) answer = { id: m.id, earth: null, shift, measures, sun }
    else {
      let contours: PlainContours | null = null
      if (n && earth.result.cut + earth.result.fill > 0.01) {
        await breath()
        if (newest !== m.id) return
        try {
          const { changedAt: _changedAt, ...plain } = finishedContours(survey, ground, earth.result.grid, earth.strips)
          contours = plain
        } catch (err) {
          console.error(err)
        }
      }
      const { x0, y0, cell, nx, ny, z } = earth.result.grid
      answer = {
        id: m.id,
        shift,
        measures,
        sun,
        contours,
        earth: {
          ...earth,
          prep: { ...earth.prep, natural: undefined as unknown as Heightfield },
          result: { ...earth.result, grid: { x0, y0, cell, nx, ny, z } as Heightfield },
        },
      }
    }
  } catch (err) {
    answer = { id: m.id, error: (err as Error)?.message || 'The earthworks didn’t work' }
  }
  post(answer)
}

self.onmessage = (e: MessageEvent<EarthJob>) => {
  const m = e.data
  if ('site' in m) {
    ground = reviveGround(m.site.ground)
    survey = m.site.survey
    terrain = { grid: ground, stats: m.site.stats, tin: undefined as unknown as Terrain['tin'] }
    kept = null
    return
  }
  newest = m.id
  // Started a moment later, so of several changes that queued up while it was busy only the last is worked out.
  setTimeout(() => {
    if (newest === m.id) void work(m)
  }, 0)
}
