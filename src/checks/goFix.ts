// Go to fix (Review › Checks, and a check's step in the steps list): the tab where the row is
// fixed, with the wall, tree or driveway it's about picked there, so its card opens and its row in
// the list comes into view (src/shell/tabs/RetainingWallsTab.tsx, src/site/SiteFeaturesPanel.tsx).

import { navigate } from '../nav/router'
import { usePlan } from '../plan/store'
import { useSiteStore } from '../site/store'
import type { FixLink } from './targets'

export function goToFix(fix: FixLink) {
  const st = usePlan.getState()
  // Picked with Select, so its card opens and its handles show.
  if (fix.sel && st.tool !== 'select') st.setTool('select')
  navigate({ kind: 'app', area: fix.area, tab: fix.tab, item: fix.item, view: 'plan', ...(fix.sel ? { sel: fix.sel } : {}) })
  if (fix.feature) useSiteStore.getState().select(fix.feature)
}
