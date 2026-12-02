// Small helpers the tests read the earthworks and retaining walls with: the app works these out
// inside other functions, so it has no use for them on their own.

import type { Barrier } from '../../lib/earthworks'
import type { Vec2 } from '../../lib/geom'
import type { Plan } from '../model'
import { retainingStrips } from '../platforms'
import { sideBearing, type RetainingProfile } from '../retaining'

/** Retaining walls, as lines in the survey's local frame that cut and fill stops at: the barriers earthFrom makes. */
export const earthworksBarriers = (plan: Plan, origin: Vec2): Barrier[] => retainingStrips(plan, origin).map((s): Barrier => [s.a, s.b])

/** Compass bearing (degrees from north) of the side holding back the higher ground, or null when level. */
export const highSideBearing = (p: RetainingProfile, plan: Plan): number | null => (p.high ? sideBearing(p.wall, p.high, plan) : null)
