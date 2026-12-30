// Work the page hands the earthworks worker (./earth.worker.ts) besides the plan's own cut and
// fill: the trials and previews that work the ground out again for a plan that isn't the one
// open. The height a suggested wall will have once added (src/grading/addHeights.ts), the edge
// choices side by side and a painted area's new level (src/grading/ChangePreview.tsx), Balance's
// before and after (src/grading/BalanceBlock.tsx), a floor that passes the checks
// (src/grading/floorSearch.ts) and each option's numbers for Compare
// (src/options/OptionsTab.tsx), and Best spot's finalists (src/bestspot/finalists.ts). The worker runs the page's own helpers on the same plans, ground
// and settings, so each answer is the one the page would have worked out; where there is no
// worker, the page works it out itself as it always did (src/plan/earthAway.ts, workAside).
//
// Plans don't come back: a column or a preview says which plan it is for, and the page makes that
// plan itself from the one it asked about.

import { onPlan, type SpotAsk } from '../bestspot/finalists'
import type { SpotScore } from '../bestspot/score'
import type { CheckTree } from '../checks/types'
import type { CostsData } from '../costs/model'
import type { SiteWorks } from '../costs/estimate'
import { measureAddOn, worth, type AddedWall } from '../grading/addMeasure'
import { balancedFloorRL } from './keyNumbers'
import { balanceFacts, balancedPlan, failsCounter, type BalanceFacts, type FailsContext } from '../grading/balance'
import { tryBoundary, type BoundaryAsk, type BoundaryTry } from '../grading/boundaryTry'
import { tryFloors, type FloorAsk, type FloorFound } from '../grading/floorSearch'
import { changeFacts, edgeColumn, type ChangeColumn, type ChangeFacts } from '../grading/previewFigures'
import type { WallSuggestion } from '../grading/suggest'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import type { PlanningFacts } from '../map/planning'
import { optionNumbers, type OptionNumbers } from '../options/numbers'
import type { SunFacts } from '../sun/facts'
import { setMapNorth, type MapNorth } from '../sun/mapNorth'
import type { SunDate } from '../sun/solar'
import { EDGE_CHOICES } from './edges'
import type { EdgeChoice, Plan } from './model'
import { earthFrom, earthInputs, type Earth } from './useEarthworks'

export type AsideAsk =
  /** The height and lengths Add gives each suggestion worth measuring. */
  | { kind: 'addHeights'; plan: Plan; list: WallSuggestion[] }
  /** The walls suggested to keep earth off a boundary, tried out, and their ends run on until they do. */
  | { kind: 'boundary'; ask: BoundaryAsk }
  /** One levelled thing's edge choices, side by side. */
  | { kind: 'edges'; plan: Plan; id: string; current: EdgeChoice; costs: CostsData; fails: FailsContext }
  /** A change to the plan, before and after (a painted area's new level). */
  | { kind: 'change'; plan: Plan; next: Plan; costs: CostsData; fails: FailsContext }
  /** What Balance would do. */
  | { kind: 'balance'; plan: Plan; fails: FailsContext }
  /** The house's floor tried at about 40 levels, for one that passes the checks. */
  | { kind: 'floor'; ask: FloorAsk; north: MapNorth | null }
  /** One of Best spot's finalists, or where the house is now, on the whole plan. */
  | { kind: 'spot'; ask: SpotAsk }
  /** Each option's numbers for Compare; `open` is the one open now (its earthworks are the plan's own), or -1. */
  | {
      kind: 'options'
      plans: Plan[]
      open: number
      /** The open one's sun, where the page has it already. */
      openSun?: SunFacts
      costs: CostsData
      trees: CheckTree[]
      /** The trees marked for removal, as the estimate counts them. */
      site: SiteWorks
      planning: PlanningFacts | null
      dem: boolean
      north: MapNorth | null
      date: SunDate
    }

/** A column without its plan. */
export type PlainColumn = Omit<ChangeColumn, 'plan'>

export interface AsideAnswers {
  addHeights: [string, AddedWall | null][]
  boundary: BoundaryTry
  edges: PlainColumn[]
  change: [ChangeFacts, ChangeFacts]
  /** 'none' when moving the floor can't balance cut and fill. */
  balance: { to: number; before: BalanceFacts; after: BalanceFacts } | 'none'
  floor: FloorFound
  spot: SpotScore
  options: OptionNumbers[]
}

export type AsideKind = AsideAsk['kind']
export type AsideAnswer<K extends AsideKind> = AsideAnswers[K]

/** What the worker has: the block, and the earthworks for a plan as the page would show them. */
export interface AsideSite {
  survey: Survey
  terrain: Terrain
  /** The plan's own earthworks, from the same inputs the page's come from (kept between asks). */
  earthOf: (plan: Plan) => Earth
}

/**
 * Work one ask out (on the worker). `go` takes a breath between the pieces, so a newer change's
 * earthworks can go first, and says whether the ask still stands; undefined when it was called off.
 */
export async function answerAside(ask: AsideAsk, site: AsideSite, go: () => Promise<boolean>): Promise<AsideAnswers[AsideKind] | undefined> {
  const { survey, terrain } = site
  switch (ask.kind) {
    case 'addHeights': {
      const out: [string, AddedWall | null][] = []
      for (const s of ask.list) {
        if (!worth(s)) continue
        if (!(await go())) return undefined
        out.push([s.key, measureAddOn(ask.plan, s, survey, terrain.grid)])
      }
      return out
    }
    case 'boundary':
    case 'floor': {
      if (!(await go())) return undefined
      const earth = site.earthOf(ask.ask.plan)
      const tries: Generator<void, BoundaryTry | FloorFound, void> = ask.kind === 'floor' ? tryFloors(ask.ask, survey, terrain, earth) : tryBoundary(ask.ask, survey, terrain.grid, earth)
      for (;;) {
        // The sun is worked out with the map's north the page has.
        if (ask.kind === 'floor') setMapNorth(ask.north)
        const r = tries.next()
        if (r.done) return r.value
        if (!(await go())) return undefined
      }
    }
    case 'edges': {
      const earth = site.earthOf(ask.plan)
      const fails = failsCounter(ask.fails, survey, terrain)
      const out: PlainColumn[] = []
      for (const c of EDGE_CHOICES) {
        if (!(await go())) return undefined
        const { plan: _plan, ...col } = edgeColumn(ask.plan, ask.id, c, ask.current, survey, terrain, earth, ask.costs, fails)
        out.push(col)
      }
      return out
    }
    case 'change': {
      const fails = failsCounter(ask.fails, survey, terrain)
      if (!(await go())) return undefined
      const now = changeFacts(ask.plan, survey, site.earthOf(ask.plan), ask.costs, fails)
      if (!(await go())) return undefined
      const after = changeFacts(ask.next, survey, earthFrom(terrain.grid, survey.boundary, earthInputs(ask.next, survey)), ask.costs, fails)
      return [now, after]
    }
    case 'balance': {
      // As balancePreview, with a breath between the plan as it is and as Balance would leave it.
      const earth = site.earthOf(ask.plan)
      if (!earth.platforms.length) return 'none'
      const to = balancedFloorRL(ask.plan, earth.prep)
      if (to === null) return 'none'
      const fails = failsCounter(ask.fails, survey, terrain)
      if (!(await go())) return undefined
      const before = balanceFacts(ask.plan, survey, terrain, earth, fails)
      if (!(await go())) return undefined
      const moved = balancedPlan(ask.plan, to)
      const after = balanceFacts(moved, survey, terrain, earthFrom(terrain.grid, survey.boundary, earthInputs(moved, survey)), fails)
      return { to, before, after }
    }
    case 'spot': {
      if (!(await go())) return undefined
      // The sun is worked out with the map's north the page has.
      setMapNorth(ask.ask.mapNorth)
      return onPlan(ask.ask, survey, terrain, site.earthOf)
    }
    case 'options': {
      const out: OptionNumbers[] = []
      for (const [i, plan] of ask.plans.entries()) {
        if (!(await go())) return undefined
        // The sun is worked out with the map's north the page has.
        setMapNorth(ask.north)
        out.push(optionNumbers(plan, survey, terrain, ask.costs, ask.trees, i === ask.open ? site.earthOf(plan) : undefined, { planning: ask.planning, dem: ask.dem, date: ask.date, sun: i === ask.open ? ask.openSun : undefined, site: ask.site }))
      }
      return out
    }
  }
}
