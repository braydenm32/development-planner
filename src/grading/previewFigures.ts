// What a change to the ground would do, before it's made (NU-02, NU-06), and the edge choices side by
// side (FL-04, NU-07): cut and fill, the earth to take away, the walls (drawn and those the edges
// make), the tallest, what the earthworks cost and the checks that fail. Every number comes from
// the helper that shows it elsewhere (Cut and fill's totals, Retaining walls, Review › Costs,
// Review › Checks), worked out for the plan as it is and as the change would leave it, as Balance
// does (./balance.ts).

import type { CostsData } from '../costs/model'
import { estimate } from '../costs/estimate'
import { money } from '../costs/format'
import { feeContextOf } from '../costs/govFees'
import { landQuantities } from '../landscape/calc'
import { landFactsOf } from '../landscape/facts'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { EDGE_CHOICES, withEdge } from '../plan/edges'
import { crossedBoundaries } from '../plan/keyNumbers'
import type { EdgeChoice, Plan } from '../plan/model'
import { designQuantities } from '../plan/quantities'
import { retainingProfiles } from '../plan/retaining'
import { offSite, topsoilStrip } from '../plan/topsoil'
import { earthFrom, earthInputs, type Earth } from '../plan/useEarthworks'
import type { CountFails } from './balance'
import { boundaryCrossings } from './counted'
import { impliedTotals, impliedWalls } from './implied'
import { earthworksCost } from './verdict'
import { pathLength } from '../lib/geom'

export interface ChangeFacts {
  cut: number
  fill: number
  /** Cut less fill (m³). */
  net: number
  /** Earth to cart away, the topsoil with it when it goes (m³ in the ground). */
  away: number
  /** Fill to bring in, with the topsoil's place filled back when it goes (m³ in the ground). */
  bringIn: number
  /** Retaining walls, drawn and implied: how many, how long (m) and the tallest (m held back). */
  walls: number
  wallLength: number
  tallestWall: number
  /** The earthworks' and walls' cost in the estimate ($). */
  cost: number
  /** The boundaries the batters run over, in words; null when none. */
  batters: string | null
  /** Checks that fail; null when they aren't counted here. */
  fails: number | null
}

/** The numbers a change to the ground moves, for a plan and its earthworks. */
export function changeFacts(plan: Plan, survey: Survey, earth: Earth, costs: CostsData, fails?: CountFails): ChangeFacts {
  const r = earth.result
  const drawn = retainingProfiles(plan, survey.origin, r.grid)
  // An open edge is flagged, not built: it isn't one of the walls, here or in Costs and the strip.
  const implied = impliedWalls(survey, earth).filter(w => w.edge !== 'open')
  // Paths, steps, beds and fences too: the estimate counts their earth with the house's.
  const land = plan.landscape?.length ? landFactsOf({ landscape: plan.landscape }, survey, r.grid) : []
  const est = estimate({ ...designQuantities(plan, r, drawn, impliedTotals(implied)), landscape: landQuantities(land) }, costs, feeContextOf(plan))
  const net = r.cut - r.fill
  const { away, bringIn } = offSite(net, topsoilStrip(plan, r))
  return {
    cut: r.cut,
    fill: r.fill,
    net,
    away,
    bringIn,
    walls: drawn.length + implied.length,
    wallLength: drawn.reduce((t, w) => t + w.length, 0) + implied.reduce((t, w) => t + pathLength(w.path), 0),
    tallestWall: Math.max(0, ...drawn.map(w => w.maxHeight), ...implied.map(w => w.height)),
    cost: earthworksCost(est)?.total ?? 0,
    batters: crossedBoundaries(boundaryCrossings(plan, earth, survey).counted, survey),
    fails: fails ? fails(plan, earth) : null,
  }
}

export interface ChangeColumn {
  key: string
  label: string
  /** The plan this column is: the open plan for the one that's now. */
  plan: Plan
  facts: ChangeFacts
  /** It's the plan as it is. */
  now: boolean
}

/** Columns worked out, with the plan and the key (what else they're of, such as a painted area's new level) they were worked out for. */
export interface Worked {
  plan: Plan
  key: unknown
  cols: ChangeColumn[]
}

/** The columns to show: only those worked out for this plan and key; null while the right ones are worked out. */
export const columnsFor = (worked: Worked | null, open: boolean, plan: Plan, key: unknown): ChangeColumn[] | null =>
  open && worked?.plan === plan && Object.is(worked.key, key) ? worked.cols : null

/** A change worked out: the plan as it is, and as it would be. */
export function previewChange(plan: Plan, next: Plan, survey: Survey, terrain: Terrain, earth: Earth, costs: CostsData, fails?: CountFails): [ChangeColumn, ChangeColumn] {
  const after = earthFrom(terrain.grid, survey.boundary, earthInputs(next, survey))
  return [
    { key: 'now', label: 'Now', plan, facts: changeFacts(plan, survey, earth, costs, fails), now: true },
    { key: 'after', label: 'After', plan: next, facts: changeFacts(next, survey, after, costs, fails), now: false },
  ]
}

/**
 * A change already made, before and after: the plan as it was (worked out again) beside the plan
 * as it is now, with what got worse than before flagged on the after column.
 */
export function changeMade(
  before: Plan,
  after: Plan,
  labels: { before: string; after: string },
  survey: Survey,
  terrain: Terrain,
  earth: Earth,
  costs: CostsData,
  fails?: CountFails,
): [ChangeColumn, ChangeColumn] {
  const was = earthFrom(terrain.grid, survey.boundary, earthInputs(before, survey))
  return [
    { key: 'before', label: labels.before, plan: before, facts: changeFacts(before, survey, was, costs, fails), now: true },
    { key: 'after', label: labels.after, plan: after, facts: changeFacts(after, survey, earth, costs, fails), now: false },
  ]
}

/** Each edge choice for one levelled thing, side by side: the one it has now, and what each other would do. */
export function compareEdges(plan: Plan, id: string, current: EdgeChoice, survey: Survey, terrain: Terrain, earth: Earth, costs: CostsData, fails?: CountFails): ChangeColumn[] {
  return EDGE_CHOICES.map(c => edgeColumn(plan, id, c, current, survey, terrain, earth, costs, fails))
}

/** One edge choice's column: the plan as it is for the one it has now, otherwise with that choice. */
export function edgeColumn(
  plan: Plan,
  id: string,
  c: { id: EdgeChoice; label: string },
  current: EdgeChoice,
  survey: Survey,
  terrain: Terrain,
  earth: Earth,
  costs: CostsData,
  fails?: CountFails,
): ChangeColumn {
  if (c.id === current) return { key: c.id, label: c.label, plan, facts: changeFacts(plan, survey, earth, costs, fails), now: true }
  const p = withEdge(plan, id, c.id)
  return { key: c.id, label: c.label, plan: p, facts: changeFacts(p, survey, earthFrom(terrain.grid, survey.boundary, earthInputs(p, survey)), costs, fails), now: false }
}

export interface ChangeRow {
  label: string
  /** Each column's value, in the columns' order. */
  values: string[]
  /** For each column, whether it's worse than the one that's now. */
  worse: boolean[]
  /** Whether the columns differ at all. */
  changed: boolean
}

const m3 = (v: number) => `${v.toFixed(1)} m³`
const sides = (t: string | null) => (!t ? 0 : /all|every/.test(t) ? 9 : t.split(/,| and /).length)

/** The columns as rows to show: each value, and which got worse than now. */
export function changeRows(cols: ChangeColumn[]): ChangeRow[] {
  const now = cols.find(c => c.now)?.facts ?? cols[0].facts
  const row = (label: string, value: (f: ChangeFacts) => string, worse: (f: ChangeFacts) => boolean): ChangeRow => {
    const values = cols.map(c => value(c.facts))
    return { label, values, worse: cols.map(c => !c.now && worse(c.facts) && value(c.facts) !== value(now)), changed: values.some(v => v !== values[0]) }
  }
  const rows = [
    row('Cut · fill', f => `${f.cut.toFixed(1)} · ${f.fill.toFixed(1)} m³`, f => f.cut + f.fill > now.cut + now.fill + 0.5),
    row('Earth to take away', f => (f.away < 0.05 ? 'none' : m3(f.away)), f => f.away > now.away + 0.05),
    row('Fill to bring in', f => (f.bringIn < 0.05 ? 'none' : m3(f.bringIn)), f => f.bringIn > now.bringIn + 0.05),
    row('Retaining walls', f => (f.walls ? `${f.walls} · ${f.wallLength.toFixed(1)} m` : 'none'), f => f.wallLength > now.wallLength + 0.05),
    row('Tallest wall', f => (f.tallestWall > 0 ? `${f.tallestWall.toFixed(2)} m` : 'none'), f => f.tallestWall > now.tallestWall + 0.005),
    row('Digging and walls cost', f => money(f.cost), f => f.cost > now.cost + 1),
  ]
  if (cols.some(c => c.facts.batters)) rows.push(row('Earth slopes (batters) cross', f => f.batters ?? 'none', f => sides(f.batters) > sides(now.batters)))
  if (cols.every(c => c.facts.fails !== null)) rows.push(row('Checks that fail', f => String(f.fails), f => (f.fails ?? 0) > (now.fails ?? 0)))
  return rows
}
