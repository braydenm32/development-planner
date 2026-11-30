// Every piece of landscaping's facts on the finished ground, worked out once per change, for the
// cards, the levelling list, the totals and the estimate.

import { useMemo } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import type { Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import { groundOf, landFacts, type LandFacts, type Volumes } from './calc'
import { landOf } from './model'

/** Every piece's facts on the finished ground (the natural ground before anything's levelled). */
export function landFactsOf(plan: Pick<Plan, 'landscape'>, survey: Pick<Survey, 'origin' | 'boundary'>, grid: { sample: (x: number, y: number) => number }): LandFacts[] {
  const pieces = landOf(plan)
  if (!pieces.length) return []
  const ground = groundOf(grid, survey.origin)
  const boundary = survey.boundary.map(b => [b[0] + survey.origin[0], b[1] + survey.origin[1]] as Vec2)
  return pieces.map(p => landFacts(p, ground, boundary))
}

export function useLandFacts(plan: Plan, survey: Pick<Survey, 'origin' | 'boundary'>, terrain: Terrain | null, earth: Earth | null | undefined): LandFacts[] {
  const pieces = plan.landscape
  const grid = earth?.result.grid ?? terrain?.grid
  return useMemo(() => (grid && pieces?.length ? landFactsOf({ landscape: pieces }, survey, grid) : []), [pieces, grid, survey])
}

/** The landscaping's cut, fill and soil added up. */
export const landTotals = (facts: LandFacts[]): Volumes =>
  facts.reduce((t, f) => ({ cut: t.cut + f.facts.volumes.cut, fill: t.fill + f.facts.volumes.fill, soil: t.soil + f.facts.volumes.soil }), { cut: 0, fill: 0, soil: 0 })

