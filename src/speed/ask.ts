// With the numbers set to wait until asked (./mode.ts), the moments they catch up without being
// asked: leaving the tab or the view, and printing. So what is read, shared or printed elsewhere
// is never worked out from a plan that has moved on. Also says where the person is, for the readout.

import type { Route } from '../nav/route'
import { useRouter } from '../nav/router'
import { catchUpNow } from '../plan/settled'
import { usePlan } from '../plan/store'
import { calcModeNow } from './mode'
import { setSpeedWhere } from './readout'

/** Bring the numbers up to date if they were waiting to be asked. */
export function updateIfAsked(): void {
  if (calcModeNow() === 'ask') catchUpNow()
}

// A change of place, not of what is selected or which level is drawn on.
const place = (r: Route) => (r.kind === 'app' ? `${r.area}/${r.tab}/${r.view}` : r.kind)
useRouter.subscribe((s, was) => {
  if (s.route !== was.route && place(s.route) !== place(was.route)) updateIfAsked()
})
if (typeof window !== 'undefined') window.addEventListener('beforeprint', updateIfAsked)

// Where the person is, for the speed readout (./readout.ts): the tab and the tool, no names.
setSpeedWhere(() => {
  const r = useRouter.getState().route
  if (r.kind !== 'app') return r.kind
  const p = usePlan.getState()
  return `${r.area}/${r.tab}${r.view === '3d' ? ' in 3D' : `, ${p.tool} tool`}`
})
