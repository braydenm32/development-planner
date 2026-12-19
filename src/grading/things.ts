// Every levelled thing in the earthworks, with its own share of the cut and fill: the house pad
// of each level on the ground, the dig under a floor on piers, each concrete slab, each driveway,
// each painted area, each pool or tank and a pool's level paving, and the level ground beside
// retaining walls. What Design › Ground › Cut and fill lists, each with its edge choice
// (src/plan/edges.ts), and what the Driveway tab says of its own cut and fill.
//
// Each node of the ground is counted once, for the thing that sets the finished ground there (its
// level ground or one of its batters), so the shares add up to the totals.

import { groundSourceAt, prepWithout, type PreparedEarthworks } from '../lib/earthworks'
import { BENCH_PREFIX, housePadRL, isPadId, isPiersId, PAD_ID, PIERS_ID, slabPlatformId } from '../plan/platforms'
import { isPieceId, pieceIdOf, SURROUND_SUFFIX } from '../plan/groundPieces'
import { areaKind, floorRL, levelById, sortedLevels, toSite, type Plan, type Wall } from '../plan/model'
import { earthAgainstWall } from '../plan/keyNumbers'
import { levelBuildsAs } from '../plan/floorTypes'
import type { Vec2 } from '../lib/geom'
import type { Earth } from '../plan/useEarthworks'
import { takesEdgeChoice } from '../plan/edges'
import { areaName, gradePlatformId } from './model'
import { isTank } from '../plan/library'

export type ThingKind = 'pad' | 'piers' | 'slab' | 'driveway' | 'painted' | 'piece' | 'surround' | 'bench' | 'other'

export interface LevelledThing {
  /** Its platform id, the key its edge choice is kept under. */
  id: string
  kind: ThingKind
  /** "Living level pad", "Slab “Patio”", "Driveway “Drive”", "Cut to RL 45.04", "Pool’s hole", "Level paving round the pool". */
  name: string
  /** Its level (RL), when it has one level. */
  rl: number | null
  cut: number
  fill: number
  /** It takes an edge choice (src/plan/edges.ts). */
  choice: boolean
  /** The plan's own id for it: a level's, an outdoor area's, a painted area's or a piece of furniture's. */
  of?: string
}

const levelOfPad = (plan: Plan, id: string, prefix: string) => (id === prefix ? sortedLevels(plan)[0] : levelById(plan, id.slice(prefix.length + 1)))

/** A level's name with "pad" after it: "Living level pad", "Ground floor pad". */
const padName = (name: string) => `${name} pad`

function describe(plan: Plan, id: string, level: number): Omit<LevelledThing, 'cut' | 'fill'> {
  if (isPadId(id)) {
    const lv = levelOfPad(plan, id, PAD_ID)
    return { id, kind: 'pad', name: padName(lv?.name ?? 'House'), rl: lv ? housePadRL(plan, lv.id) : level, choice: true, ...(lv ? { of: lv.id } : {}) }
  }
  if (isPiersId(id)) {
    const lv = levelOfPad(plan, id, PIERS_ID)
    return { id, kind: 'piers', name: `Dug out under the ${lv?.name ?? 'floor'} on piers`, rl: level, choice: false, ...(lv ? { of: lv.id } : {}) }
  }
  if (id.startsWith('slab:')) {
    const a = plan.areas.find(x => slabPlatformId(x.id) === id)
    // A levelled lawn or garden bed is levelled as a slab is, named as what it is.
    const name = !a ? 'Slab' : areaKind(a) === 'garden' ? `Levelled “${a.name}”` : `Slab “${a.name}”`
    return { id, kind: 'slab', name, rl: level, choice: true, ...(a ? { of: a.id } : {}) }
  }
  // Each wall's side apart, with its level: on a split level the upper floor's ground is often one of these.
  if (id.startsWith(BENCH_PREFIX)) return { id, kind: 'bench', name: 'Level ground beside a retaining wall', rl: level, choice: false }
  if (id.startsWith('grade:')) {
    const a = plan.grading?.areas.find(x => gradePlatformId(x.id) === id)
    return { id, kind: 'painted', name: a ? `Painted: ${areaName(a)}` : 'Painted ground', rl: a?.rl ?? level, choice: true, ...(a ? { of: a.id } : {}) }
  }
  if (isPieceId(id)) {
    const f = plan.furniture.find(x => x.id === pieceIdOf(id))
    const what = f && isTank(f.kind) ? 'Tank' : 'Pool'
    const of = f ? { of: f.id } : {}
    // A pool's level paving round its coping: cut, filled and battered, not dug straight down.
    if (id.endsWith(SURROUND_SUFFIX)) return { id, kind: 'surround', name: `Level paving round the ${what.toLowerCase()}`, rl: level, choice: false, ...of }
    return { id, kind: 'piece', name: f?.ground?.sits === 'above' ? `${what}’s level base` : `${what}’s hole`, rl: level, choice: false, ...of }
  }
  const d = plan.areas.find(a => a.id === id && areaKind(a) === 'driveway')
  if (d) return { id, kind: 'driveway', name: `Driveway “${d.name}”`, rl: null, choice: false, of: d.id }
  return { id, kind: 'other', name: 'Other levelled ground', rl: level, choice: takesEdgeChoice(id) }
}

const ORDER: ThingKind[] = ['pad', 'piers', 'slab', 'painted', 'driveway', 'piece', 'bench', 'other']
/** Where a kind goes in the list: a pool's paving straight after its hole. */
const rank = (k: ThingKind) => ORDER.indexOf(k === 'surround' ? 'piece' : k)

const cache = new WeakMap<Earth, { plan: Plan; value: LevelledThing[] }>()

/** The levelled things, the house first, each with its own cut and fill (m³). */
export function levelledThings(plan: Plan, earth: Earth | null): LevelledThing[] {
  if (!earth || !earth.platforms.length) return []
  const hit = cache.get(earth)
  if (hit && hit.plan === plan) return hit.value
  const { prep, result } = earth
  const n = prep.natural
  const a = n.cell * n.cell
  const cut = new Float64Array(prep.platforms.length)
  const fill = new Float64Array(prep.platforms.length)
  const without = new Map<number, PreparedEarthworks>()
  for (let k = 0; k < n.z.length; k++) {
    if (!prep.inside[k]) continue
    const dz = result.grid.z[k] - n.z[k]
    if (Math.abs(dz) < 1e-6) continue
    let src = groundSourceAt(prep, k)
    if (!src) continue
    // Fill where a dig-only platform (under a floor on piers) caps someone else's fill: that's the other's.
    if (dz > 0 && !prep.platforms[src.platform].fill) {
      const at = src.platform
      const rest = without.get(at) ?? without.set(at, prepWithout(prep, p => p === prep.platforms[at])).get(at)!
      const other = groundSourceAt(rest, k)
      src = other ? { ...other, platform: prep.platforms.indexOf(rest.platforms[other.platform]) } : src
    }
    if (dz < 0) cut[src.platform] -= dz * a
    else fill[src.platform] += dz * a
  }
  const things = new Map<string, LevelledThing>()
  prep.platforms.forEach((p, i) => {
    if (!p.id) return
    const d = describe(plan, p.id, p.level)
    // Earth dug and put back that the finished ground doesn't show (a pool's working room) is in both totals: its own too.
    const extra = p.extra ?? 0
    const had = things.get(d.id)
    if (had) {
      had.cut += cut[i] + extra
      had.fill += fill[i] + extra
    } else things.set(d.id, { ...d, cut: cut[i] + extra, fill: fill[i] + extra })
  })
  const value = [...things.values()].sort((x, y) => rank(x.kind) - rank(y.kind))
  cache.set(earth, { plan, value })
  return value
}

export { removePainted } from '../plan/ops'

/**
 * The house's outside walls with earth standing above their floor against them, on the finished
 * ground (src/plan/keyNumbers.ts earthAgainstWall): most, with the wall, for each level. A wall
 * drawn hard against the house (as older plans' "Retain the edges" put them) leaves the earth
 * outside it against the house; the edge choice Walls keeps a level gap instead.
 */
export function earthAgainstHouse(plan: Plan, origin: Vec2, earth: Earth | null): { wall: Wall; above: number }[] {
  if (!earth) return []
  const ground = (p: Vec2) => {
    const q = toSite(p, plan.placement, origin)
    return earth.result.grid.sample(q[0], q[1])
  }
  const out: { wall: Wall; above: number }[] = []
  for (const w of plan.walls) {
    if (w.kind !== 'external' || levelBuildsAs(plan, w.level) === 'framed') continue
    const above = earthAgainstWall(w, floorRL(plan, w.level), ground)
    if (above > 0.05) out.push({ wall: w, above })
  }
  return out.sort((a, b) => b.above - a.above)
}

/** The levelled things for this plan, worked out elsewhere (src/plan/earthSeeds.ts) on the same earthworks: kept as if worked out here. */
export function seedLevelledThings(plan: Plan, earth: Earth, value: LevelledThing[]): void {
  cache.set(earth, { plan, value })
}
