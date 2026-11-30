// The setbacks the checks hold the house to, side by side, kept where the plan can read them while
// walls go in (U4). The strip works out the checks already; it puts the setbacks here, and the plan
// draws them without working the checks out a second time.

import { create } from 'zustand'
import type { EdgeNeed } from './rules'

export const useLiveSetbacks = create<{ needs: EdgeNeed[] }>(() => ({ needs: [] }))

/** Keep these, unless they're the same as already kept (so the plan doesn't draw again for nothing). */
export function keepLiveSetbacks(needs: EdgeNeed[]) {
  const was = useLiveSetbacks.getState().needs
  if (was.length === needs.length && was.every((x, i) => x.index === needs[i].index && x.role === needs[i].role && Math.abs(x.need - needs[i].need) < 1e-9)) return
  useLiveSetbacks.setState({ needs })
}
