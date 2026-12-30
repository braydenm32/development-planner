// Where a check's result is on the plan, so Review › Checks can pin it there and point it out:
// the boundary a setback is measured to, the tree and its protection zone, the walls over the
// limit, the house, the cut and fill, the driveway's crossing. And where in the app it's fixed.
// Everything is in the survey's local (site) frame, as Measures has it.

import type { Vec2 } from '../lib/geom'
import type { Target } from '../costs/estimate'
import type { AreaId } from '../nav/menu'
import type { EarthSpot, Edge, Measures } from './measure'
import { activeCouncil } from './councils'
import { isDriveCheck } from './crossing'
import { cutFillSpot } from './rules'
import { topicOf } from './topics'
import { srzRadius, tpzRadius } from './trees'
import type { CheckResult } from './types'

export interface CheckTarget {
  /** Where the row's pin goes. */
  at: Vec2
  /** Lines drawn in red while the row is pointed at: a boundary, a retaining wall. */
  lines: [Vec2, Vec2][]
  /** The distance a setback measures, from the house to the boundary. */
  gaps: [Vec2, Vec2][]
  /** A tree's protection zone and root zone. */
  circles: { at: Vec2; r: number; kind: 'tpz' | 'srz' }[]
  /** What the Costs highlight points out on the plan: the house, the walls, the cut or fill. */
  plan: Target | null
}

const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

/** The middle of the house's outline (its bounding box), or null with no house. */
function houseMiddle(ms: Measures): Vec2 | null {
  const pts = ms.outlines.flat()
  if (!pts.length) return null
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

/** The edge of `es` the house comes closest to (or furthest over). */
function closestEdge(es: Edge[]): Edge | null {
  return es.reduce<Edge | null>((b, e) => (e.clearance !== null && (!b || e.clearance < (b.clearance ?? Infinity)) ? e : b), null)
}

function edgeTarget(e: Edge | null | undefined): CheckTarget | null {
  if (!e) return null
  return { at: e.near ? mid(e.near[0], e.near[1]) : mid(e.a, e.b), lines: [[e.a, e.b]], gaps: e.near ? [e.near] : [], circles: [], plan: null }
}

/** What to point out for a spot on the changed ground: the slab, driveway or retaining wall that makes it, or the cut or fill. */
function spotPlan(spot: EarthSpot): Target {
  const src = spot.source
  if (src?.areaId) return { kind: 'areas', ids: [src.areaId] }
  if (src?.wallId) return { kind: 'retaining', ids: [src.wallId] }
  return { kind: spot.dz >= 0 ? 'fill' : 'cut' }
}

/** The worst spot an earthworks check measures, if it knows one. */
function earthSpotOf(r: CheckResult, ms: Measures): { spot: EarthSpot; edge?: Edge; boundary?: Vec2 } | null {
  const e = ms.earth
  if (!e) return null
  if (r.id === 'hc-works-boundary' && e.closestAt) return { spot: e.closestAt, edge: ms.edges[e.closestAt.edge], boundary: e.closestAt.boundary }
  if (r.id === 'hc-fill' && e.fillOutsideAt) return { spot: e.fillOutsideAt }
  if (r.id === 'hc-cut') {
    const worst = [
      { c: e.cutNear, at: e.cutNearAt, limit: 1 },
      { c: e.cutMid, at: e.cutMidAt, limit: 2 },
      { c: e.cutFar, at: e.cutFarAt, limit: 3 },
    ]
      .filter(b => b.at)
      .sort((p, q) => q.c / q.limit - p.c / p.limit)[0]
    return worst?.at ? { spot: worst.at } : null
  }
  if (r.id === 'da-cut-fill') {
    // The council the DA rows are checked against: its cut near the boundary, measured as its rule says.
    const rule = activeCouncil(ms.settings)?.cutFill
    const at = rule ? cutFillSpot(e, rule) : null
    return at ? { spot: at } : null
  }
  return null
}

const SETBACK_EDGES: Record<string, (ms: Measures) => Edge[]> = {
  'hc-front': ms => ms.edges.filter(e => e.role === 'front'),
  'da-front': ms => ms.edges.filter(e => e.role === 'front'),
  'hc-second': ms => ms.edges.filter(e => e.role === 'second'),
  'da-second': ms => ms.edges.filter(e => e.role === 'second'),
  'hc-side': ms => ms.edges.filter(e => e.role === 'side'),
  'da-side': ms => ms.edges.filter(e => e.role === 'side'),
  'da-side-rear': ms => ms.edges.filter(e => e.role !== 'front' && e.role !== 'second'),
  'hc-rear': ms => ms.edges.filter(e => e.role === 'rear'),
  'da-rear': ms => ms.edges.filter(e => e.role === 'rear'),
  'da-rear-upper': ms => ms.edges.filter(e => e.role === 'rear'),
}

/** Where a result is on the plan; null for one with no place there (the zone, a fact not given yet). */
export function targetOf(r: CheckResult, ms: Measures): CheckTarget | null {
  if (r.status === 'unknown' || r.id.startsWith('map:')) return null
  // A stair, door, window or wall in the drawing (./drawing.ts): pinned where it is.
  if (r.pick) return { at: r.pick.at, lines: [], gaps: [], circles: [], plan: null }
  const house = houseMiddle(ms)
  const atHouse = (plan: Target | null): CheckTarget | null => (house ? { at: house, lines: [], gaps: [], circles: [], plan } : null)

  if (r.tree) {
    const t = ms.trees.find(x => x.id === r.tree)
    if (!t) return null
    const circles: CheckTarget['circles'] = t.remove ? [] : [
      { at: t.at, r: tpzRadius(t.trunk), kind: 'tpz' },
      { at: t.at, r: srzRadius(t.trunk), kind: 'srz' },
    ]
    return { at: t.at, lines: [], gaps: [], circles, plan: null }
  }
  if (r.walls?.length) {
    // In the row's own order, so the pin is on the wall its words and Go to fix are about: the tallest.
    const walls = r.walls.flatMap(id => ms.walls.filter(w => w.id === id))
    if (!walls.length) return null
    return { at: mid(walls[0].a, walls[0].b), lines: walls.map(w => [w.a, w.b] as [Vec2, Vec2]), gaps: [], circles: [], plan: { kind: 'retaining', ids: walls.map(w => w.id) } }
  }
  if (r.id === 'lot-inside') {
    const over = ms.edges.filter(e => e.clearance !== null && e.clearance < 0)
    if (!over.length) return null
    const worst = closestEdge(over)!
    return { ...edgeTarget(worst)!, lines: over.map(e => [e.a, e.b] as [Vec2, Vec2]), gaps: over.flatMap(e => (e.near ? [e.near] : [])) }
  }
  if (SETBACK_EDGES[r.id]) return ms.hasHouse ? edgeTarget(closestEdge(SETBACK_EDGES[r.id](ms))) : null
  if (isDriveCheck(r.id)) {
    const id = r.id.split(':')[1]
    const d = ms.drives.find(x => x.id === id) ?? ms.drives[0]
    if (!d) return null
    return { at: d.boundary ?? d.garage, lines: [], gaps: d.boundary ? [[d.garage, d.boundary]] : [], circles: [], plan: { kind: 'areas', ids: [d.id] } }
  }
  if (r.status === 'incomplete' || r.status === 'info') return null
  switch (topicOf(r.id)) {
    case 'earth': {
      // Pinned where the check's worst spot is, with the boundary it's measured to.
      const hit = r.status === 'pass' ? null : earthSpotOf(r, ms)
      if (hit) {
        const { spot, edge, boundary } = hit
        return { at: spot.at, lines: edge ? [[edge.a, edge.b]] : [], gaps: boundary ? [[spot.at, boundary]] : [], circles: [], plan: spotPlan(spot) }
      }
      return atHouse({ kind: r.id === 'hc-fill' ? 'fill' : 'cut' })
    }
    case 'size':
    case 'sun':
      return atHouse({ kind: 'ground' })
    default:
      return null
  }
}

export interface FixLink {
  area: AreaId
  tab: string
  /** A part of the tab (Design › Ground's Place, Cut and fill or Retaining walls). */
  item?: string
  /** Where it goes, as the menu names it: "Design › Ground". */
  where: string
  /** What the row is about, picked on the plan once there: a retaining wall, a driveway. */
  sel?: string
  /** A site feature (a tree) to pick in Site › Existing features. */
  feature?: string
  /** A thing to pick on the plan when it's there (a stair, a door, a wall), on its level, framed. */
  pick?: { level: string; sel: { type: 'stair' | 'opening' | 'wall'; id: string }; frame: Vec2[] }
}

const go = (area: AreaId, tab: string, where: string, item?: string): FixLink => (item ? { area, tab, where, item } : { area, tab, where })

/**
 * Where in the app a result is fixed, with the stair, door, wall, tree or driveway it's about to pick there;
 * null where the row itself is the place (a fact to type in). `ms` gives the drive a driveway row
 * is about when the row's id doesn't say.
 */
export function fixOf(r: CheckResult, ms?: Pick<Measures, 'drives'>): FixLink | null {
  // A stair, door, window or wall in the drawing: picked on the plan, on its level.
  if (r.pick) return { ...go('design', 'plan', 'Design › Plan'), pick: { level: r.pick.level, sel: r.pick.sel, frame: r.pick.frame } }
  const at = placeOf(r)
  if (!at) return null
  // The thing it's about: the first wall it names (the tallest, the closest pair, the copy), the tree, or the drive.
  if (r.walls?.length) return { ...at, sel: r.walls[0] }
  if (r.tree) return { ...at, feature: r.tree }
  if (isDriveCheck(r.id)) {
    const id = r.id.includes(':') ? r.id.split(':')[1] : ms?.drives[0]?.id
    return id ? { ...at, sel: id } : at
  }
  return at
}

function placeOf(r: CheckResult): FixLink | null {
  // The lot's LEP height or floor space ratio isn't known yet: the planning maps give it once the block is placed.
  if ((r.id === 'da-height' || r.id === 'da-fsr') && r.status === 'unknown') return go('site', 'map', 'Site › Map')
  // Works on an easement: the easement, picked in Site › Existing features' list.
  if (r.id.startsWith('easement:')) return { ...go('site', 'features', 'Site › Existing features'), feature: r.id.slice('easement:'.length) }
  if (r.id === 'hc-height' || r.id === 'da-height') return go('design', 'roofs', 'Design › Roofs')
  if (r.id === 'hc-landscaped' || r.id === 'da-landscaped' || r.id === 'da-coverage') return go('design', 'more', 'Design › More › Room sizes & floor area', 'rooms')
  if (r.fixAt === 'place') return go('design', 'ground', 'Design › Ground › Place', 'place')
  if (r.fixAt === 'driveway') return go('design', 'driveway', 'Design › Driveway')
  if (r.walls || r.fixAt === 'walls' || r.id.endsWith('-retaining')) return go('design', 'ground', 'Design › Ground › Retaining walls', 'retaining')
  switch (topicOf(r.id)) {
    case 'land':
      return go('site', 'map', 'Site › Map')
    case 'setbacks':
      return go('design', 'ground', 'Design › Ground › Place', 'place')
    case 'earth':
      return go('design', 'ground', 'Design › Ground › Cut and fill', 'levelling')
    case 'trees':
      return go('site', 'features', 'Site › Existing features')
    case 'sun':
      return go('site', 'sun', 'Site › Sun')
    case 'driveway':
      return go('design', 'driveway', 'Design › Driveway')
    case 'size':
      return go('design', 'floors', 'Design › Levels')
    case 'drawing':
      return go('design', 'plan', 'Design › Plan')
  }
}
