// Each trade's take-off: what it counts in the plan for its build-up (../buildup). Worked out with
// the design's quantities, for the estimate only (src/costs/useEstimate.ts quantitiesFor), so it
// follows the settled plan and the calc modes as the rest of the estimate does.

import type { Plan } from '../../plan/model'
import type { DesignQuantities } from '../../plan/quantities'
import { TRADES } from '../buildup'
import type { TradeId } from '../prices'

/** Each trade's take-off, by trade; null where it has nothing to count. */
export type Takeoffs = Partial<Record<TradeId, unknown>>

export function takeoffsFor(plan: Plan, q: DesignQuantities): Takeoffs {
  const out: Takeoffs = {}
  for (const t of TRADES) out[t.id] = t.takeoff(plan, q)
  return out
}
