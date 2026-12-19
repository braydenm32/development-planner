// What the earthworks warnings count, as the checks do: the owner's call is that a driveway's
// own cut and fill, and a pool's or tank's, never fail or warn a check (they still count in the
// volumes and costs). So "Earth slopes (batters) cross the south boundary" in the strip, the
// Overview and Design › Ground › Cut and fill speaks only of the rest, and a driveway or pool that reaches a
// boundary is said separately and plainly: a driveway meets the street by design.

import { boundaryEdgesOf, prepWithout, type EarthworksResult } from '../lib/earthworks'
import type { Survey } from '../lib/survey'
import { worksNearBoundary, type NearBoundary } from '../checks/earthSources'
import { isPieceId } from '../plan/groundPieces'
import { areaKind, type Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'

/** Whether a platform (by id) is one the checks leave out: a driveway, or a pool or tank. */
export function leftOutOfChecks(plan: Pick<Plan, 'areas'>): (id: string | undefined) => boolean {
  const drives = new Set(plan.areas.filter(a => areaKind(a) === 'driveway').map(a => a.id))
  return id => id !== undefined && (drives.has(id) || isPieceId(id))
}

export interface BoundaryCrossings {
  /** The boundary edges (by index) the counted earthworks run into: what the warning says. */
  counted: EarthworksResult
  /** Edges only a driveway's or a pool's or tank's works reach, and those works, closest first. */
  leftOut: { boundaryEdges: number[]; works: NearBoundary[] }
}

const cache = new WeakMap<Earth, { key: string; value: BoundaryCrossings }>()

/**
 * Which boundaries the earthworks cross, split as the checks count them. `counted` has the shape
 * of an earthworks result's boundaryEdges, so crossedBoundaries and boundarySides read it as they
 * read the whole result.
 */
export function boundaryCrossings(plan: Plan, earth: Earth, survey: Pick<Survey, 'boundary'>): BoundaryCrossings {
  const out = leftOutOfChecks(plan)
  const ids = earth.prep.platforms.filter(p => out(p.id)).map(p => p.id!)
  const key = ids.join('|')
  const hit = cache.get(earth)
  if (hit && hit.key === key) return hit.value
  const all = earth.result.boundaryEdges
  let value: BoundaryCrossings
  if (!ids.length || !all.length) value = { counted: earth.result, leftOut: { boundaryEdges: [], works: [] } }
  else {
    const edges = boundaryEdgesOf(prepWithout(earth.prep, p => out(p.id)))
    const only = all.filter(e => !edges.includes(e))
    const works = only.length ? worksNearBoundary(plan, earth.prep, earth.result, survey.boundary, earth.prep.natural.cell * 1.5, only).filter(w => out(w.source.id)) : []
    value = { counted: { ...earth.result, boundaryEdges: edges }, leftOut: { boundaryEdges: only, works } }
  }
  cache.set(earth, { key, value })
  return value
}

/** Which boundaries the earthworks cross, as kept for an earthworks result (and the key it was kept by). */
export const keptCrossings = (earth: Earth): { key: string; value: BoundaryCrossings } | undefined => cache.get(earth)

/** Keep that for this earthworks result, as if worked out here (src/plan/earthSeeds.ts). */
export function seedCrossings(earth: Earth, kept: { key: string; value: BoundaryCrossings }): void {
  cache.set(earth, kept)
}
