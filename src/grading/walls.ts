// The plan's side of the retaining wall suggestions: what suggestWalls looks along and what blocks
// a batter, read from the plan, and Add and Dismiss.

import { tpzRadius } from '../checks/trees'
import { checkSettingsOf } from '../checks/councils'
import type { CheckTree } from '../checks/types'
import type { PreparedPlatform } from '../lib/earthworks'
import { pathLength, pointInPolygon, segmentDistance, type Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { BLOCK_WALL_THICKNESS, proposedWallThickness } from '../plan/builderDefaults'
import { fromSite, newId, sortedLevels, type Plan, type Wall } from '../plan/model'
import { BENCH_PREFIX, isPadId, isPiersId, padSteps } from '../plan/platforms'
import type { Earth } from '../plan/useEarthworks'
import { GRADE_CELL } from './model'
import { needsEngineer } from '../checks/engineer'
import { lineDir, MIN_WALL_LENGTH, segmentsOf, stepWhy, suggestWalls, type WallSuggestion } from './suggest'

/** Thickness of a suggested wall of unknown height: concrete block, as the retaining wall offer uses (m). */
export const SUGGESTED_THICKNESS = BLOCK_WALL_THICKNESS

const isHouse = (id: string | undefined) => isPadId(id) || isPiersId(id) || !!id?.startsWith('slab:')

/** The house pad, its piers and its slabs are one family; the ground beside retaining walls is already held. */
export function edgeWallFamily(p: PreparedPlatform): string | null {
  if (isHouse(p.id)) return 'house'
  if (p.id?.startsWith(BENCH_PREFIX)) return null
  return p.id ?? 'other'
}

export function edgeWallLabel(p: PreparedPlatform): string {
  if (isPadId(p.id) || isPiersId(p.id)) return 'the house'
  if (p.id?.startsWith('slab:')) return 'a slab'
  if (p.id?.startsWith('grade:')) return 'other painted ground'
  if (p.id?.startsWith(BENCH_PREFIX)) return 'the level ground beside a retaining wall'
  if (p.isRamp) return 'the driveway'
  return 'other levelled ground'
}

/** The side and rear boundary edges: every edge but the street side, once it's known (and not on a battle-axe lot). */
export function sideAndRear(plan: Plan, boundary: Vec2[]): number[] {
  const s = checkSettingsOf(plan.checks)
  const front = !s.battleAxe && s.frontEdge !== undefined && s.frontEdge < boundary.length ? s.frontEdge : undefined
  return boundary.map((_, i) => i).filter(i => i !== front)
}

const cache = new WeakMap<Earth, { key: string; value: WallSuggestion[] }>()

/**
 * The one suggester's setting (Suggest retaining walls, at the foot of Design › Ground › Retaining walls): on or
 * off, and how high earth may stand before a wall is suggested (m). The same switch and height
 * decide the card that offers a wall while rooms are drawn (src/flow/store.ts).
 */
export interface SuggesterSettings {
  offers: boolean
  offerAt: number
}

/**
 * Where the plan's earthworks would be better with a retaining wall, worked out once for each
 * earthworks result. With the suggester switched off, only the steps between the house's pads
 * (walls the design already has) come back.
 */
export function planWallSuggestions(plan: Plan, survey: Pick<Survey, 'origin' | 'boundary'>, earth: Earth | null, trees: CheckTree[] = [], settings?: SuggesterSettings): WallSuggestion[] {
  if (!earth || !earth.platforms.length) return []
  if (settings && !settings.offers) return [...stepWalls(earth), ...openEdges(survey, earth)]
  const o = survey.origin
  const counted = sideAndRear(plan, survey.boundary)
  const zones = trees.filter(t => !t.remove).map(t => ({ at: t.at, r: tpzRadius(t.trunk) }))
  const dismissed = (plan.grading?.dismissed ?? []).map(d => ({ at: [d.at[0] - o[0], d.at[1] - o[1]] as Vec2, dir: d.dir }))
  const tall = settings?.offerAt
  const key = JSON.stringify([counted, zones, dismissed, tall ?? null])
  const hit = cache.get(earth)
  if (hit && hit.key === key) return hit.value
  const house = earth.platforms.filter(p => isPadId(p.id) || isPiersId(p.id)).flatMap(p => p.include)
  // The steps between the house's own pads come first: they're in the design whatever the slopes are.
  const found = suggestWalls({ ...inputs(survey, earth), counted, trees: zones, dismissed, house, ...(tall !== undefined ? { tall } : {}) })
  // The open edges of retaining walls' level ground are flagged on the plan with the rest.
  const value = [...stepWalls(earth), ...openEdges(survey, earth), ...clipSuggestions(found, keepOutOf(earth))]
  cache.set(earth, { key, value })
  return value
}

/** What suggestWalls looks along and what stops a batter, from the earthworks. */
const inputs = (survey: Pick<Survey, 'boundary'>, earth: Earth) => ({
  prep: earth.prep,
  boundary: survey.boundary,
  // A pool's shell only holds its own hole: retaining walls are what stop a batter.
  barriers: earth.strips.filter(s => !s.shell).map(s => [s.a, s.b] as [Vec2, Vec2]),
  sources: earth.prep.platforms.flatMap(p => (p.id && (isPadId(p.id) || p.id.startsWith('slab:') || p.id.startsWith('grade:')) ? [p.id] : [])),
  family: edgeWallFamily,
  label: edgeWallLabel,
  thickness: SUGGESTED_THICKNESS,
})

const impliedCache = new WeakMap<Earth, WallSuggestion[]>()

/**
 * Only the implied walls (src/grading/implied.ts): the vertical edges, which don't depend on the
 * trees, the boundary's sides or what was dismissed, so the strip and Costs can have them without
 * those. Worked out once for each earthworks result.
 */
export function planImpliedWalls(survey: Pick<Survey, 'boundary'>, earth: Earth | null): WallSuggestion[] {
  if (!earth || !earth.platforms.length) return []
  const hit = impliedCache.get(earth)
  if (hit) return hit
  const house = earth.platforms.filter(p => isPadId(p.id)).flatMap(p => p.include)
  const framed = earth.platforms.filter(p => isPiersId(p.id)).flatMap(p => p.include)
  const base = inputs(survey, earth)
  // The level ground beside a retaining wall whose slopes weren't asked for stops in an open edge: flagged here too.
  const open = earth.prep.platforms.flatMap(p => (p.id?.startsWith(BENCH_PREFIX) && (p.wallCut || p.wallFill) ? [p.id] : []))
  const value = clipSuggestions(suggestWalls({ ...base, sources: [...base.sources, ...open], counted: [], trees: [], impliedOnly: true, house, framed }), keepOutOf(earth))
  impliedCache.set(earth, value)
  return value
}

/** An open edge's one line: what it is, and what can be done about it. */
const openEdgeWhy = (kind: 'cut' | 'fill', height: number) =>
  `The level ground beside a retaining wall ${kind === 'cut' ? 'is cut' : 'is filled'} ${height.toFixed(1)} m ${kind === 'cut' ? 'below' : 'above'} the natural ground here, and nothing is done past its edge yet. Slope it from the wall's panel, or draw a wall along it`

/** A vertical edge of a retaining wall's level ground, as the open edge it is (WallSuggestion.edge). */
export const asOpenEdge = (s: WallSuggestion): WallSuggestion => ({ ...s, edge: 'open', why: openEdgeWhy(s.kind, s.height) })

/** The open edges of the level ground beside retaining walls whose slopes weren't asked for (Retain.slopes). */
function openEdges(survey: Pick<Survey, 'boundary'>, earth: Earth): WallSuggestion[] {
  return planImpliedWalls(survey, earth)
    .filter(s => s.rule === 'implied' && s.source.startsWith(BENCH_PREFIX))
    .map(asOpenEdge)
}

// ---------------------------------------------------------------------------
// Where a wall can't be: across a driveway (or in front of a garage door still waiting for one), inside the house, or along a wall already drawn.

/** Where the suggested and implied walls can't stand, from the earthworks (survey frame). */
export interface KeepOut {
  /** The house's pads' outlines. */
  house: Vec2[][]
  /** The driveways with levels, and each one's level where the grid has it. */
  drives: { ring: Vec2[]; level: (p: Vec2) => number | null }[]
  /** The ground in front of garage doors with no driveway yet, kept clear as a driveway would be. */
  fronts?: Vec2[][]
  /** The retaining walls already drawn. */
  drawn: [Vec2, Vec2][]
}

/** A wall's face this deep inside the house's outline is inside the house, not along its wall (m). */
const IN_HOUSE = 0.3
/** Looking this far out from a wall's line (m) for a driveway it would stand across the end of. */
const DRIVE_LOOK = 0.6
/** A driveway within this of the levelled ground's level (m) runs on from it: a wall there would block it. */
const DRIVE_MEETS = 0.3
/** A suggestion within this of a drawn wall's line (m), running the same way, repeats it. */
const ALONG_DRAWN = 0.6
/** Sampled this often along a suggestion (m). */
const CLIP_STEP = 0.1

const keepOutCache = new WeakMap<Earth, KeepOut>()

/** What the suggestions must stay out of, for an earthworks result. */
export function keepOutOf(earth: Earth): KeepOut {
  const hit = keepOutCache.get(earth)
  if (hit) return hit
  const f = earth.prep.natural
  const nodeAt = (p: Vec2) => {
    const i = Math.round((p[0] - f.x0) / f.cell)
    const j = Math.round((p[1] - f.y0) / f.cell)
    return i < 0 || j < 0 || i >= f.nx || j >= f.ny ? -1 : j * f.nx + i
  }
  const drives = earth.platforms
    .filter(p => p.ramp)
    .flatMap(p => {
      const prep = earth.prep.platforms.find(q => q.id === p.id && q.isRamp)
      const level = (q: Vec2) => {
        const k = nodeAt(q)
        if (!prep || k < 0 || prep.dist[k] !== 0) return null
        return prep.levels ? prep.levels[k] : prep.level
      }
      return p.include.map(ring => ({ ring, level }))
    })
  const lineKey = (a: Vec2, b: Vec2) => `${a[0]},${a[1]},${b[0]},${b[1]}`
  const edge = new Set((earth.edgeWalls ?? []).flatMap(w => segmentsOf(w.path).map(([a, b]) => lineKey(a, b))))
  const value: KeepOut = {
    // The house's pads: a floor on piers stands over open ground, where a wall can be.
    house: earth.platforms.filter(p => isPadId(p.id)).flatMap(p => p.include),
    drives,
    fronts: earth.fronts,
    // Walls where needed's own lines are strips too; they aren't drawn walls.
    drawn: earth.strips.filter(s => !s.shell && !edge.has(lineKey(s.a, s.b))).map(s => [s.a, s.b] as [Vec2, Vec2]),
  }
  keepOutCache.set(earth, value)
  return value
}

/**
 * Whether a point on a suggested wall's line is somewhere a wall can't be. `out` is the way the
 * batter runs (to the right of the line, the levelled ground on its left), `level` the levelled
 * ground's RL, `dir` the line's direction (degrees, 0 to 180).
 */
function blocked(k: KeepOut, p: Vec2, out: Vec2, level: number, dir: number): boolean {
  // Across a driveway: on it, or where it runs on from the levelled ground at about its level.
  const q: Vec2 = [p[0] + out[0] * DRIVE_LOOK, p[1] + out[1] * DRIVE_LOOK]
  for (const d of k.drives) {
    if (pointInPolygon(p[0], p[1], d.ring)) return true
    if (pointInPolygon(q[0], q[1], d.ring)) {
      const l = d.level(q)
      if (l !== null && Math.abs(l - level) < DRIVE_MEETS) return true
    }
  }
  if (k.fronts?.some(r => pointInPolygon(p[0], p[1], r))) return true
  // Inside the house, clear of its outside walls.
  for (const r of k.house) if (pointInPolygon(p[0], p[1], r) && r.every((a, i) => segmentDistance(p, a, r[(i + 1) % r.length]) > IN_HOUSE)) return true
  // Along a wall already drawn.
  for (const [a, b] of k.drawn) {
    const d = Math.abs(dir - lineDir(a, b)) % 180
    if (Math.min(d, 180 - d) < 25 && segmentDistance(p, a, b) < ALONG_DRAWN) return true
  }
  return false
}

/**
 * The suggestions (and implied walls) with what's somewhere a wall can't be taken out: a gap
 * where a driveway runs through (or the wall stops at its edge), nothing inside the house, nothing
 * repeating a wall already drawn along the same line. A suggestion that loses a stretch in the
 * middle becomes two; what's left shorter than MIN_WALL_LENGTH goes. The steps between the house's
 * own pads are left as they are: they're the house's own, under it. Untouched suggestions come
 * back as they were.
 */
export function clipSuggestions(list: WallSuggestion[], k: KeepOut): WallSuggestion[] {
  if (!k.drives.length && !k.fronts?.length && !k.house.length && !k.drawn.length) return list
  const out: WallSuggestion[] = []
  for (const s of list) {
    if (s.step) {
      out.push(s)
      continue
    }
    // Points along the path, each kept or not; the runs' ends are its corners.
    const pts: { p: Vec2; ok: boolean; corner: boolean }[] = []
    for (const [a, b] of segmentsOf(s.path)) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (L < 1e-9) continue
      const u: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]
      const outward: Vec2 = [u[1], -u[0]]
      const dir = lineDir(a, b)
      const n = Math.max(1, Math.ceil(L / CLIP_STEP))
      // Each run after the first starts at the corner the one before ended on.
      for (let i = pts.length ? 1 : 0; i <= n; i++) {
        const p: Vec2 = [a[0] + (b[0] - a[0]) * (i / n), a[1] + (b[1] - a[1]) * (i / n)]
        pts.push({ p, ok: !blocked(k, p, outward, s.level, dir), corner: i === 0 || i === n })
      }
    }
    const cut = pts.some(x => !x.ok)
    // The stretches kept: where each starts, its corners, and where it stops.
    const pieces: Vec2[][] = []
    let cur: Vec2[] | null = null
    pts.forEach((x, i) => {
      if (!x.ok) {
        cur = null
        return
      }
      const end = i === pts.length - 1 || !pts[i + 1].ok
      if (!cur) {
        cur = [x.p]
        pieces.push(cur)
      } else if (x.corner || end) cur.push(x.p)
    })
    if (!cut) {
      out.push(s)
      continue
    }
    const total = pathLength(s.path)
    const r3 = (v: Vec2): Vec2 => [Math.round(v[0] * 1000) / 1000, Math.round(v[1] * 1000) / 1000]
    let k2 = 0
    for (const raw of pieces) {
      const path = raw.map(r3).filter((v, i, all) => i === 0 || Math.hypot(v[0] - all[i - 1][0], v[1] - all[i - 1][1]) > 1e-3)
      const L = pathLength(path)
      if (path.length < 2 || L < MIN_WALL_LENGTH) continue
      let main: [Vec2, Vec2] = [path[0], path[1]]
      for (const [a, b] of segmentsOf(path)) if (Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.hypot(main[1][0] - main[0][0], main[1][1] - main[0][1])) main = [a, b]
      k2++
      out.push({ ...s, key: k2 === 1 ? s.key : `${s.key}~${k2}`, path, a: main[0], b: main[1], face: total > 0 ? (s.face * L) / total : s.face })
    }
  }
  return out
}

const stepCache = new WeakMap<Earth, WallSuggestion[]>()

/** A drawn retaining wall within this of a step's line, running the same way, is the wall that holds it (m). */
const STEP_HELD = 0.6

/**
 * The steps between the house's own pads (a split level's slab beside a lower one) as implied
 * walls: the earthworks stop each pad at the line between them, so the step is a wall (or a
 * deepened slab edge) someone has to build, whatever the slopes are set to. A step with a
 * retaining wall already drawn along it is that wall's, and isn't listed again.
 */
export function stepWalls(earth: Earth | null): WallSuggestion[] {
  if (!earth) return []
  const hit = stepCache.get(earth)
  if (hit) return hit
  const r3 = (p: Vec2): Vec2 => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]
  const apart = (p: number, q: number) => {
    const d = Math.abs(p - q) % 180
    return Math.min(d, 180 - d)
  }
  const toLine = (p: Vec2, a: Vec2, b: Vec2) => {
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
  }
  const value: WallSuggestion[] = []
  for (const s of padSteps(earth.platforms)) {
    const a = r3(s.a)
    const b = r3(s.b)
    const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const dir = lineDir(a, b)
    if (earth.strips.some(w => !w.shell && apart(dir, lineDir(w.a, w.b)) < 25 && toLine(mid, w.a, w.b) < STEP_HELD)) continue
    const height = s.high - s.low
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    value.push({
      key: `step|${s.lowId}|${s.highId}|${Math.round(a[0])}|${Math.round(a[1])}|${Math.round(dir / 10)}`,
      source: s.lowId,
      kind: 'cut',
      rule: 'implied',
      path: [a, b],
      a,
      b,
      level: s.low,
      height,
      face: length * height,
      why: stepWhy(height),
      engineer: needsEngineer(height),
      step: true,
    })
  }
  stepCache.set(earth, value)
  return value
}

/**
 * The suggestion as real retaining walls on the lowest floor, in the house frame: one for each
 * straight run, end to end. The levelled area is on their left (as the suggestion runs), so for
 * cut the earth is held on the right and for fill on the left. Neither side is given a level: the
 * levelled area is already levelled on its side, and the other side stays natural ground now the
 * walls stop the batter.
 */
export function suggestedWalls(plan: Plan, s: Pick<WallSuggestion, 'path' | 'kind'> & Partial<Pick<WallSuggestion, 'height' | 'step'>>, origin: Vec2): Wall[] {
  // Sleepers for a low wall away from the house, block for a taller one or the step between the house's pads (builderDefaults).
  const thickness = s.height === undefined || s.step ? SUGGESTED_THICKNESS : proposedWallThickness(s.height)
  const r3 = (p: Vec2): Vec2 => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]
  const level = sortedLevels(plan)[0]?.id ?? plan.levels[0]?.id ?? 'level_ground'
  const pts = s.path.map(p => r3(fromSite(p, plan.placement, origin)))
  return segmentsOf(pts).map(([a, b]) => ({
    id: newId('wall'),
    level,
    a,
    b,
    thickness,
    kind: 'retaining',
    retain: { high: s.kind === 'cut' ? 'right' : 'left' },
  }))
}

/** The plan with the suggested walls added: one undo step. */
export function addSuggestedWall(plan: Plan, s: Pick<WallSuggestion, 'path' | 'kind'> & Partial<Pick<WallSuggestion, 'height' | 'step'>>, origin: Vec2): { plan: Plan; walls: Wall[] } {
  const walls = suggestedWalls(plan, s, origin)
  return { plan: { ...plan, walls: [...plan.walls, ...walls] }, walls }
}

/** The plan with a suggestion turned down: remembered with the grading, by where it ran (survey coordinates). */
export function dismissSuggestion(plan: Plan, s: Pick<WallSuggestion, 'a' | 'b'>, origin: Vec2): Plan {
  const g = plan.grading ?? { cell: GRADE_CELL, areas: [] }
  const at: Vec2 = [Math.round(((s.a[0] + s.b[0]) / 2 + origin[0]) * 1000) / 1000, Math.round(((s.a[1] + s.b[1]) / 2 + origin[1]) * 1000) / 1000]
  return { ...plan, grading: { ...g, dismissed: [...(g.dismissed ?? []), { at, dir: Math.round(lineDir(s.a, s.b) * 10) / 10 }] } }
}

/** The plan with every turned-down suggestion back. */
export function undismissAll(plan: Plan): Plan {
  const g = plan.grading
  if (!g?.dismissed?.length) return plan
  const rest = { ...g }
  delete rest.dismissed
  if (!rest.areas.length) {
    const p = { ...plan }
    delete p.grading
    return p
  }
  return { ...plan, grading: rest }
}

/**
 * The suggestions, the implied walls and the steps as they were worked out for an earthworks result
 * (with the key the suggestions were asked with): the earthworks worker works them out with the
 * earthworks (src/plan/earthSeeds.ts) and the page keeps them for its own copy, so it needn't.
 */
export function keptWalls(earth: Earth): { suggested?: { key: string; value: WallSuggestion[] }; implied?: WallSuggestion[]; steps?: WallSuggestion[] } {
  return { suggested: cache.get(earth), implied: impliedCache.get(earth), steps: stepCache.get(earth) }
}

/** Keep those for this earthworks result, as if worked out here. */
export function seedWalls(earth: Earth, kept: ReturnType<typeof keptWalls>): void {
  if (kept.suggested) cache.set(earth, kept.suggested)
  if (kept.implied) impliedCache.set(earth, kept.implied)
  if (kept.steps) stepCache.set(earth, kept.steps)
}
