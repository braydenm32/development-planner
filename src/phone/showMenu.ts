// The 3D view's Show menu (C18), as data: what it has switched off.

import type { ViewSettings } from '../lib/storage'

/** How many of the Show menu's switches are off, for the house's levels as they are now (the aerial photo's only when it has one). */
export function hiddenCount(view: ViewSettings, levels: { id: string }[], aerial = false): number {
  const hidden = new Set(view.hiddenLevels)
  return (
    // A hidden house takes the roof, the levels and the furniture with it, so it counts first.
    (view.showHouse ? 0 : 1) +
    (view.showRoof ? 0 : 1) +
    (view.showTrees ? 0 : 1) +
    (view.showFurniture ? 0 : 1) +
    (aerial && view.showAerial === false ? 1 : 0) +
    (levels.length > 1 ? levels.filter(l => hidden.has(l.id)).length : 0)
  )
}
