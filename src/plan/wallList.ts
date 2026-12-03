// Design › Ground › Retaining walls: one list of every retaining wall, drawn and suggested together, tallest first,
// each named by where it is (the names Checks use too), and the way to add one by typing (AP-02).
// Worked out here, without a page, for the tests.

import { pointInPolygon, type Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { bearingName } from '../lib/terrain'
import type { WallSuggestion } from '../grading/suggest'
import { suggestedWalls } from '../grading/walls'
import { fromSite, toSite, wallLength, type Plan, type Wall } from './model'
import { ringsCentre } from './placement'
import type { RetainingProfile, Side } from './retaining'
import { houseRings } from './retaining'
import { retainingNames } from './wallNames'
import { runsById, wallCopies } from './retainJoin'

/** One row of the list: a wall that's drawn, or one suggested (or implied by the earthworks) that Add would draw. */
export type WallRow =
  | {
      kind: 'drawn'
      /** Its tallest stretch: the one a click picks. */
      id: string
      name: string
      height: number
      length: number
      profile: RetainingProfile
      /** Every stretch of it, in order: a wall turning corners is one wall (src/plan/retainJoin.ts). */
      ids: string[]
      /** How many corners it turns. */
      corners: number
      /** A stretch of it lies along another wall for most of its length (drawn twice): which, and that wall's id. */
      copy?: { id: string; of: string }
    }
  | {
      kind: 'suggested' | 'implied'
      id: string
      name: string
      height: number
      /** Its longest piece (m), and the returns Add also draws (m each). */
      length: number
      returns: number[]
      suggestion: WallSuggestion
    }

/**
 * Every wall in one list, tallest first: the drawn ones (measured on the finished ground), the
 * suggested ones and the ones the earthworks imply. Suggested walls are named as they will be once
 * added, by the same scheme as the drawn ones.
 */
export function wallRows(plan: Plan, survey: Pick<Survey, 'origin' | 'boundary'>, drawn: RetainingProfile[], suggested: WallSuggestion[], implied: WallSuggestion[]): WallRow[] {
  const extra = [...suggested.map(s => ({ s, kind: 'suggested' as const })), ...implied.map(s => ({ s, kind: 'implied' as const }))].map(x => {
    const pieces = suggestedWalls(plan, x.s, survey.origin)
    const main = pieces.reduce<Wall | null>((a, b) => (!a || wallLength(b) > wallLength(a) ? b : a), null)
    return { ...x, pieces, main }
  })
  // Named with the drawn walls, as they would be once added.
  const temp = extra.flatMap(x => (x.main ? [x.main] : []))
  const names = retainingNames({ ...plan, walls: [...plan.walls, ...temp] }, survey)
  // The drawn walls, one row for each wall however many corners it turns.
  const runs = runsById(plan)
  const copies = new Map(wallCopies(plan).map(c => [c.copy, c.of]))
  const byId = new Map(drawn.map(p => [p.wall.id, p]))
  const done = new Set<string>()
  const drawnRows: WallRow[] = []
  for (const p of drawn) {
    if (done.has(p.wall.id)) continue
    const run = (runs.get(p.wall.id) ?? [p.wall.id]).filter(id => byId.has(id))
    for (const id of run) done.add(id)
    const profs = run.map(id => byId.get(id)!)
    const top = profs.reduce((a, b) => (b.maxHeight > a.maxHeight ? b : a))
    const first = profs[0].wall
    const last = profs[profs.length - 1].wall
    const closed = profs.length > 2 && Math.hypot(first.a[0] - last.b[0], first.a[1] - last.b[1]) < 0.01
    const copyId = run.find(id => copies.has(id))
    drawnRows.push({
      kind: 'drawn',
      id: top.wall.id,
      name: names.get(top.wall.id) ?? 'Retaining wall',
      height: top.maxHeight,
      length: profs.reduce((t, x) => t + x.length, 0),
      profile: top,
      ids: run,
      corners: closed ? profs.length : profs.length - 1,
      ...(copyId ? { copy: { id: copyId, of: copies.get(copyId)! } } : {}),
    })
  }
  const rows: WallRow[] = [
    ...drawnRows,
    ...extra.map(
      (x): WallRow => ({
        kind: x.kind,
        id: x.s.key,
        name: (x.main && names.get(x.main.id)) || 'Retaining wall',
        height: x.s.height,
        length: x.main ? wallLength(x.main) : 0,
        returns: x.pieces.filter(w => w !== x.main).map(wallLength),
        suggestion: x.s,
      }),
    ),
  ]
  return rows.sort((a, b) => b.height - a.height)
}

/** What the list's head counts: drawn, suggested and implied walls side by side (FL-08). A wall turning corners counts once. */
export function wallCounts(rows: WallRow[], over: (h: number) => boolean) {
  // An open edge (the level ground beside a retaining wall, its slopes not asked for) is flagged on its own, not counted as a wall.
  const isOpen = (r: WallRow) => r.kind !== 'drawn' && r.suggestion.edge === 'open'
  const of = (k: WallRow['kind'] | 'open') => rows.filter(r => (k === 'open' ? isOpen(r) : r.kind === k && !isOpen(r)))
  const count = (k: WallRow['kind'] | 'open') => ({ n: of(k).length, length: of(k).reduce((t, r) => t + r.length + (r.kind === 'drawn' ? 0 : r.returns.reduce((u, v) => u + v, 0)), 0), tall: of(k).filter(r => over(r.height)).length })
  return { drawn: count('drawn'), suggested: count('suggested'), implied: count('implied'), open: count('open') }
}

// ---------------------------------------------------------------------------
// Adding a retaining wall by typing.

/** A place a typed wall can start: a corner of the house, or the end of a wall already drawn. */
export interface TypedStart {
  id: string
  label: string
  at: Vec2
}

/** The compass ways a typed wall can run, from north round. */
export const TYPED_DIRECTIONS = [0, 45, 90, 135, 180, 225, 270, 315].map(deg => ({ id: deg, label: `Towards the ${bearingName(deg)}` }))

/** Where a typed retaining wall can start: each outside corner of the house, named by compass, then the free ends of the retaining walls. */
export function typedStarts(plan: Plan, survey: Pick<Survey, 'origin' | 'boundary'>, level: string): TypedStart[] {
  const rings = houseRings(plan, level)
  const centre = ringsCentre(rings)
  const site = (p: Vec2) => toSite(p, plan.placement, survey.origin)
  const out: TypedStart[] = []
  rings.forEach((r, ri) =>
    r.forEach((p, i) => {
      const c = centre ? site(centre) : site(p)
      const q = site(p)
      const way = bearingName((Math.atan2(q[0] - c[0], q[1] - c[1]) * 180) / Math.PI)
      out.push({ id: `corner:${ri}:${i}`, label: `The house’s ${way} corner`, at: p })
    }),
  )
  // Corners that would read the same are numbered.
  const same = new Map<string, number>()
  for (const s of out) same.set(s.label, (same.get(s.label) ?? 0) + 1)
  const seen = new Map<string, number>()
  for (const s of out)
    if ((same.get(s.label) ?? 0) > 1) {
      const k = (seen.get(s.label) ?? 0) + 1
      seen.set(s.label, k)
      s.label = `${s.label} (${k})`
    }
  const names = retainingNames(plan, survey)
  const near = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01
  const retaining = plan.walls.filter(w => w.kind === 'retaining')
  for (const w of retaining) {
    for (const end of ['b', 'a'] as const) {
      const p = w[end]
      // A free end: no other retaining wall carries on from it.
      if (retaining.some(v => v.id !== w.id && (near(v.a, p) || near(v.b, p)))) continue
      if (rings.some(r => pointInPolygon(p[0], p[1], r))) continue
      out.push({ id: `end:${w.id}:${end}`, label: `The ${end === 'b' ? 'end' : 'start'} of ${names.get(w.id) ?? 'a retaining wall'}`, at: p })
    }
  }
  return out
}

/** The far end (house frame) of a wall `length` m long from `at`, running towards compass bearing `deg`. */
export function typedEnd(plan: Plan, survey: Pick<Survey, 'origin'>, at: Vec2, length: number, deg: number): Vec2 {
  const t = (deg * Math.PI) / 180
  const s = toSite(at, plan.placement, survey.origin)
  const r3 = (v: number) => Math.round(v * 1000) / 1000
  const end = fromSite([s[0] + Math.sin(t) * length, s[1] + Math.cos(t) * length], plan.placement, survey.origin)
  return [r3(end[0]), r3(end[1])]
}

/**
 * The inside of a run's bend, as a side of its pieces (they all run the same way, end to end): left
 * when it turns left overall. Null for one piece, or a run whose turns cancel out.
 */
export function runBend(pieces: Pick<Wall, 'a' | 'b'>[]): Side | null {
  if (pieces.length < 2) return null
  let turn = 0
  for (let i = 1; i < pieces.length; i++) {
    const p = pieces[i - 1]
    const q = pieces[i]
    turn += (p.b[0] - p.a[0]) * (q.b[1] - q.a[1]) - (p.b[1] - p.a[1]) * (q.b[0] - q.a[0])
  }
  return Math.abs(turn) < 1e-6 ? null : turn > 0 ? 'left' : 'right'
}
