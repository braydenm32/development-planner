// The Door and Window tools remember the last size used (src/components/OpeningKind.tsx shows it on their cards).

import { stylesFor } from '../plan/openingStyles'
import { usePlan } from '../plan/store'

/**
 * The tool draws the next door or window the way the last one was left: its size, sill and kind.
 * Called after a door's or window's size or kind is changed on its card.
 */
export function rememberOpening(id: string) {
  const st = usePlan.getState()
  const o = st.plan?.openings.find(x => x.id === id)
  if (!o) return
  // A window of no kind (drawn before new windows were sliding ones) leaves the tool's kind as it is.
  const style = stylesFor(o.kind).find(s => s.id === o.style)?.id ?? (o.kind === 'window' ? st.openingDefaults.window.style : undefined)
  st.setOpeningDefaults(o.kind, { width: o.width, height: o.height, sill: o.kind === 'window' ? o.sill : 0, ...(style ? { style } : {}) })
}
