// One option's numbers for the Compare table. Each comes from the same helper the summary strip,
// the earthworks panels, Costs and Checks use, so the table can't disagree with the rest of
// the app (CALM 8): the only new thing here is that it runs them for a plan that isn't open.

import { impliedTotals, impliedWalls } from '../grading/implied'
import { deepestCutFill } from '../grading/deepest'
import type { CheckCounts } from '../checks/rules'
import type { CheckTree, Pathway } from '../checks/types'
import { checksFor } from '../checks/checksOf'
import { feeContextOf } from '../costs/govFees'
import { estimate, NO_SITE_WORKS, type SiteWorks } from '../costs/estimate'
import { takeoffsFor } from '../costs/takeoff'
import { landQuantities } from '../landscape/calc'
import { landFactsOf } from '../landscape/facts'
import type { CostsData } from '../costs/model'
import type { PlanningFacts } from '../map/planning'
import { retainingProfiles } from '../plan/retaining'
import { levelSummaries } from '../plan/keyNumbers'
import { floorRL, type Plan } from '../plan/model'
import { designQuantities } from '../plan/quantities'
import { earthFrom, earthInputs, type Earth } from '../plan/useEarthworks'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { groundFor, keptSunFacts, winterDay, type SunFacts } from '../sun/facts'
import type { SunDate } from '../sun/solar'

export interface OptionNumbers {
  /** m², every floor to the outside of its walls; null before any walls enclose one. */
  floorArea: number | null
  /** RL of the ground floor. */
  ffl: number
  /** Null until something is levelled (no cut and fill to show). */
  earth: { cut: number; fill: number; net: number; deepestCut: number; deepestFill: number } | null
  /** Metres of retaining wall; null with none. */
  retainingLength: number | null
  cost: { total: number; low: number; high: number; /** Some of what it needs isn't drawn yet. */ incomplete: boolean }
  /** Highest point of the house above the natural ground (m), as the height checks measure it; null before there's a house. */
  height: number | null
  /** Levels with walls, and storeys as the Codes SEPP counts them (split levels side by side are one). */
  levels: number
  storeys: number
  /**
   * The counts Review › Checks shows, and what they were checked against: the pathway, and the
   * council on a DA. With the titles of the checks to fix and to confirm, each option's own list.
   */
  checks: { counts: CheckCounts; pathway: Pathway; council: string | null; fix: string[]; confirm: string[] }
}

/** What Review › Checks knows besides the plan: the planning maps' facts, and whether the ground is the state's elevation data. */
export interface CheckContext {
  planning?: PlanningFacts | null
  dem?: boolean
  /** The sun facts, when they're already worked out; otherwise they're worked out here as the Checks panel does. */
  sun?: SunFacts | null
  /** The day the sun is worked out for when it is: 21 June this year unless said. */
  date?: SunDate
  /**
   * The trees marked for removal, as the estimate counts them (siteWorksOf on the site features,
   * src/costs/useEstimate.ts useSiteWorks): one rule, so the two totals agree. None unless given.
   */
  site?: SiteWorks
}

/** What the estimate says it still lacks: any line with a `missing` note. */
export const isIncomplete = (lines: { missing: string | null }[]) => lines.some(l => l.missing)

/** Cut and fill for a plan on this survey, as the open plan's are worked out. */
export function earthOfPlan(plan: Plan, survey: Survey, terrain: Terrain): Earth {
  return earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
}

export function optionNumbers(
  plan: Plan,
  survey: Survey,
  terrain: Terrain,
  costs: CostsData,
  trees: CheckTree[],
  earth: Earth = earthOfPlan(plan, survey, terrain),
  ctx: CheckContext = {},
): OptionNumbers {
  const total = levelSummaries(plan).reduce((t, l) => t + l.gross.area, 0)
  const r = earth.platforms.length > 0 ? earth.result : null
  // Deepest from the ground beside the walls too, as Levelling says it (NU-13).
  const deepest = r ? deepestCutFill(plan, survey, earth) : null
  const walls = retainingProfiles(plan, survey.origin, earth.result.grid ?? terrain.grid)
  // With the walls the cut and fill imply, as Costs counts them.
  // Paths, steps, beds and fences too, as the estimate counts them (src/costs/useEstimate.ts): the two totals are one figure.
  const land = plan.landscape?.length ? landFactsOf({ landscape: plan.landscape }, survey, earth.result.grid ?? terrain.grid) : []
  // The trees marked for removal too; the decks' height over the same finished ground.
  const grid = earth.result.grid ?? terrain.grid
  const q = { ...designQuantities(plan, r, walls, impliedTotals(impliedWalls(survey, earth)), { grid, origin: survey.origin }), landscape: landQuantities(land) }
  // With each trade's take-off, as the estimate has them (src/costs/useEstimate.ts quantitiesFor).
  const est = estimate(
    { ...q, takeoff: takeoffsFor(plan, q) },
    costs,
    feeContextOf(plan),
    ctx.site ?? NO_SITE_WORKS,
  )
  // The inputs the Checks panel gives its checks, so the sun and the planning maps' rows are counted here too.
  const sun = ctx.sun ?? keptSunFacts({ plan, boundary: survey.boundary, origin: survey.origin, ground: groundFor(terrain, earth), date: ctx.date ?? winterDay() })
  const c = checksFor({ plan, survey, terrain, earth, trees, sun, dem: ctx.dem ?? false, planning: ctx.planning ?? null })
  return {
    floorArea: total > 0 ? total : null,
    ffl: floorRL(plan),
    earth: r ? { cut: r.cut, fill: r.fill, net: r.cut - r.fill, deepestCut: deepest!.cut, deepestFill: deepest!.fill } : null,
    retainingLength: walls.length ? walls.reduce((t, w) => t + w.length, 0) : null,
    cost: { total: est.total, low: est.low, high: est.high, incomplete: isIncomplete(est.lines) },
    height: c.measures.hasHouse ? c.measures.height : null,
    levels: c.measures.levels,
    storeys: c.measures.storeys,
    checks: {
      counts: c.counts,
      pathway: c.pathway,
      council: c.pathway === 'da' ? (c.council?.name ?? null) : null,
      fix: c.results.filter(r => r.status === 'fail').map(r => r.title),
      confirm: c.results.filter(r => r.status === 'warn').map(r => r.title),
    },
  }
}
