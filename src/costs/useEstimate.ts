import { useMemo, useSyncExternalStore } from 'react'
import { impliedTotals, impliedWalls } from '../grading/implied'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { useSettledPlan } from '../plan/settled'
import type { Plan } from '../plan/model'
import { designQuantities, type DesignQuantities } from '../plan/quantities'
import { retainingProfiles } from '../plan/retaining'
import type { Earth } from '../plan/useEarthworks'
import { landQuantities } from '../landscape/calc'
import { landFactsOf } from '../landscape/facts'
import type { Loaded } from '../shell/useSite'
import { useSiteFeatures } from '../site/store'
import { estimate, siteWorksOf, type Estimate, type SiteWorks } from './estimate'
import { takeoffsFor } from './takeoff'
import { feeContextOf, type FeeContext } from './govFees'
import { useCosts } from './store'

/** The design's quantities, from the same helpers as the panels that show them. */
export function useQuantities(d: Loaded): DesignQuantities {
  // The plan the earthworks were worked out from: a beat behind a drag (src/plan/settled.ts).
  const plan = useSettledPlan(d.plan)
  return useMemo(() => quantitiesFor(plan, d.survey, d.terrain, d.earth), [plan, d.survey, d.terrain, d.earth])
}

/** The last quantities, by what they're worked out from: the strip, Costs and the Ground panel all ask. */
let lastQuantities: { plan: Plan; survey: Survey; terrain: Terrain; earth: Earth | null; out: DesignQuantities } | null = null

/** The design's quantities for a plan and the earthworks worked out from it. */
export function quantitiesFor(plan: Plan, survey: Survey, terrain: Terrain, earth: Earth | null): DesignQuantities {
  const l = lastQuantities
  if (l && l.plan === plan && l.survey === survey && l.terrain === terrain && l.earth === earth) return l.out
  const grid = earth?.result.grid ?? terrain.grid
  // Retaining walls against the finished ground, as Design › Ground › Retaining walls measures them.
  const walls = retainingProfiles(plan, survey.origin, grid)
  // Cut and fill only once something is levelled, as the strip shows them.
  const result = earth && earth.platforms.length > 0 ? earth.result : null
  // With them, the walls the cut and fill imply, while those are counted (src/grading/implied.ts).
  const implied = impliedTotals(impliedWalls(survey, earth))
  // Paths, steps, beds and fences on the finished ground, each with lines of its own (src/landscape).
  const land = plan.landscape?.length ? landFactsOf({ landscape: plan.landscape }, survey, grid) : []
  const q = { ...designQuantities(plan, result, walls, implied, { grid, origin: survey.origin }), landscape: landQuantities(land) }
  // What each trade's build-up counts, for the lines priced from what they are made of.
  const out = { ...q, takeoff: takeoffsFor(plan, q) }
  lastQuantities = { plan, survey, terrain, earth, out }
  return out
}

/** The council and pathway the council and government fees go by (Review › Checks). */
export function useFeeContext(d: Loaded): FeeContext {
  const checks = d.plan.checks
  return useMemo(() => feeContextOf({ checks }), [checks])
}

/** What the estimate prices from Site › Features: the trees marked for removal, hidden or not. */
export function useSiteWorks(): SiteWorks {
  const features = useSiteFeatures({ includeHidden: true })
  // Keyed by the trees' ids, so an edit to some other feature leaves the estimate as it was.
  const key = useMemo(() => siteWorksOf(features).trees.ids.join('\n'), [features])
  return useMemo(() => siteWorksOf(key ? key.split('\n').map(id => ({ id, type: 'tree', remove: true })) : []), [key])
}

/** The open project's estimate. */
export function useEstimate(d: Loaded): Estimate {
  const q = useQuantities(d)
  const fees = useFeeContext(d)
  const site = useSiteWorks()
  const data = useCosts(s => s.data)
  return useMemo(() => estimate(q, data, fees, site), [q, data, fees, site])
}

/** Wide enough for the materials card beside the plan (px of window). */
export const ASIDE_MIN_WIDTH = 1300

const wideQuery = `(min-width: ${ASIDE_MIN_WIDTH}px)`

/** Whether the window is wide enough for the estimate's materials card beside the plan. */
export function useWideForAside(): boolean {
  return useSyncExternalStore(
    cb => {
      const m = typeof matchMedia === 'function' ? matchMedia(wideQuery) : null
      m?.addEventListener('change', cb)
      return () => m?.removeEventListener('change', cb)
    },
    () => (typeof matchMedia === 'function' ? matchMedia(wideQuery).matches : true),
    () => true,
  )
}
