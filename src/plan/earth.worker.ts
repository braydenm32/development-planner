// The cut and fill worked out off the page's thread: the same earthFrom the page uses, on the
// natural ground it was sent once, with the level that balances cut and fill found while it's here.
// It remembers each levelled area's shape between changes, as the page does (prepareEarthworks).
//
// With the earthworks it works out what the checks measure about the design (src/checks/measure.ts)
// and the winter sun (src/sun/facts.ts), by the page's own code on the same design, so the page
// has them the moment the earthworks show instead of stopping to work them out.
//
// Between changes it takes the page's trials and previews too (./earthAside.ts): a suggested
// wall's height once added, the edge choices side by side, Balance, Compare options. Those take a
// breath between their pieces, so a change's own earthworks never wait long behind them.

import { measure, type Measures } from '../checks/measure'
import type { SuggesterSettings } from '../grading/walls'
import { seedsFor, type EarthSeeds } from './earthSeeds'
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
import { earthFrom, earthInputs, type Earth, type EarthInputs } from './useEarthworks'
import { answerAside, type AsideAsk, type AsideAnswers, type AsideKind } from './earthAside'

/** What the measures and the sun are worked out from, besides the earthworks. */
export interface NumbersAsk {
  plan: Plan
  trees: CheckTree[]
  dem: boolean
  /** True north from the block's place on the map (src/sun/mapNorth.ts), when it's placed. */
  north: number | null
  date: SunDate
  /** The suggester's setting, for the suggested walls the page lists (src/plan/earthSeeds.ts). */
  suggester: SuggesterSettings
}

export type EarthJob =
  | { site: { ground: PlainGround; survey: Survey; stats: SiteStats } }
  /** `have`: the page already shows the earthworks for `key`, so they needn't come back. */
  | { id: number; key: string; have?: boolean; numbers?: NumbersAsk }
  /** A trial or preview (./earthAside.ts), and calling one off. */
  | { aside: number; ask: AsideAsk }
  | { cancel: number }

/** The measures without the ground and the trees, which the page already has: `ground` says whether there was any. */
export type PlainMeasures = Omit<Measures, 'ground' | 'trees'> & { ground: boolean }

/**
 * The earthworks without the natural ground, which the page already has. Null where the page said
 * it has them. `contours` are the finished ground's, for the plan, when there is cut or fill.
 */
export type EarthAnswer =
  | { id: number; earth: Earth | null; shift: number | null; contours?: PlainContours | null; measures: PlainMeasures | null; sun: SunFacts | null; seeds?: EarthSeeds | null }
  | { id: number; error: string }
  | { aside: number; answer: AsideAnswers[AsideKind] }
  | { aside: number; error: string }

let ground: Heightfield | null = null
let survey: Survey | null = null
let terrain: Terrain | null = null
/**
 * The earthworks worked out lately, by what they were worked out from, newest last: a change that
 * leaves them as they are, Undo back to them, and a preview of the plan open, use them again.
 */
const earths = new Map<string, Earth>()
const EARTHS_KEPT = 6
const shifts = new WeakMap<Earth, number | null>()
/** The newest job asked for: an older one stops at its next breath. */
let newest = 0
/** Trials and previews asked for and not called off. */
const asides = new Set<number>()

const breath = () => new Promise<void>(r => setTimeout(r, 0))
const post = (a: EarthAnswer) => (self as unknown as Worker).postMessage(a)

/** The earthworks for these inputs (`key`, as the page writes them), kept. */
function earthFor(key: string): Earth {
  let earth = earths.get(key)
  if (earth) earths.delete(key)
  else earth = earthFrom(ground!, survey!.boundary, JSON.parse(key) as EarthInputs)
  earths.set(key, earth)
  if (earths.size > EARTHS_KEPT) earths.delete(earths.keys().next().value!)
  return earth
}

function shiftOf(earth: Earth): number | null {
  let shift = shifts.get(earth)
  if (shift === undefined) shifts.set(earth, (shift = earth.platforms.length > 0 ? balancingShift(earth.prep) : null))
  return shift
}

async function work(m: Extract<EarthJob, { id: number }>) {
  let answer: EarthAnswer
  try {
    if (!ground || !survey || !terrain) throw new Error('No ground yet')
    const earth = earthFor(m.key)
    const shift = shiftOf(earth)
    let measures: PlainMeasures | null = null
    let sun: SunFacts | null = null
    let seeds: EarthSeeds | null = null
    const n = m.numbers
    if (n) {
      // A newer change arrives between the steps: this one is dropped for it.
      await breath()
      if (newest !== m.id) return
      let full: Measures | null = null
      try {
        full = measure({ plan: n.plan, survey, terrain, earth, trees: n.trees, dem: n.dem })
        const { trees: _trees, ground: had, ...rest } = full
        measures = { ...rest, ground: !!had }
        await breath()
        if (newest !== m.id) return
        setMapNorth(n.north === null ? null : { trueNorth: n.north })
        sun = sunFacts({ plan: n.plan, boundary: survey.boundary, origin: survey.origin, ground: earth.result.grid, date: n.date })
      } catch (err) {
        // The page works out whichever didn't come, as it always did.
        console.error(err)
      }
      await breath()
      if (newest !== m.id) return
      try {
        seeds = seedsFor({ plan: n.plan, survey, earth, trees: n.trees, suggester: n.suggester, measures: full })
      } catch (err) {
        console.error(err)
      }
    }
    if (m.have) answer = { id: m.id, earth: null, shift, measures, sun, seeds }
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
        seeds,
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

async function aside(id: number, ask: AsideAsk) {
  let answer: EarthAnswer
  try {
    if (!ground || !survey || !terrain) throw new Error('No ground yet')
    const s = survey
    const out = await answerAside(ask, { survey: s, terrain, earthOf: plan => earthFor(JSON.stringify(earthInputs(plan, s))) }, async () => {
      await breath()
      return asides.has(id)
    })
    if (out === undefined || !asides.has(id)) return
    answer = { aside: id, answer: out }
  } catch (err) {
    answer = { aside: id, error: (err as Error)?.message || 'The preview didn’t work' }
  }
  asides.delete(id)
  post(answer)
}

self.onmessage = (e: MessageEvent<EarthJob>) => {
  const m = e.data
  if ('site' in m) {
    ground = reviveGround(m.site.ground)
    survey = m.site.survey
    terrain = { grid: ground, stats: m.site.stats, tin: undefined as unknown as Terrain['tin'] }
    earths.clear()
    return
  }
  if ('cancel' in m) {
    asides.delete(m.cancel)
    return
  }
  if ('aside' in m) {
    asides.add(m.aside)
    void aside(m.aside, m.ask)
    return
  }
  newest = m.id
  // Started a moment later, so of several changes that queued up while it was busy only the last is worked out.
  setTimeout(() => {
    if (newest === m.id) void work(m)
  }, 0)
}
