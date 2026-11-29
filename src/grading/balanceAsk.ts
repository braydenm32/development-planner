// Balance asks first: the strip's Balance, ⌘K and the Overview open Earthworks › Place, the floor
// level's home, with Balance's preview showing what would move, and only its own button moves the floor.

import { create } from 'zustand'
import { tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'
import { usePlan } from '../plan/store'

export const useBalanceAsk = create<{ open: boolean }>(() => ({ open: false }))

/** Open Place on the plan with Balance's preview. */
export function askBalance() {
  const r = useRouter.getState().route
  if (!(r.kind === 'app' && r.area === 'earthworks' && r.tab === 'place' && r.view === 'plan')) navigate({ ...tabRoute(r, 'earthworks', 'place'), view: 'plan' })
  useBalanceAsk.setState({ open: true })
}

export const closeBalance = () => useBalanceAsk.setState({ open: false })

// Another plan (or an undo) makes the preview stale: it goes.
usePlan.subscribe((s, prev) => {
  if (s.plan !== prev.plan && useBalanceAsk.getState().open) closeBalance()
})

/** A key pressed in Balance's card: Esc is Cancel, as in the app's other cards (AP-18). True when it closed it. */
export function balanceKey(e: { key: string; preventDefault: () => void; stopPropagation: () => void }): boolean {
  if (e.key !== 'Escape' || !useBalanceAsk.getState().open) return false
  // Only the card hears it: Esc doesn't also clear the plan's selection or put the tool down.
  e.preventDefault()
  e.stopPropagation()
  closeBalance()
  return true
}
