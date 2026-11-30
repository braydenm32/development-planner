// The site feature picked on the plan (a tree, an easement, a fence), whose card is the plan's one
// inspector (R3, src/shell/CanvasChrome.tsx).

import { useMemo } from 'react'
import type { SiteFeature } from './model'
import { allFeatures, removeFeature, useSiteStore } from './store'

/** The site feature picked (a tree, an easement, a fence), if it's still there. */
export function useSelectedFeature(): SiteFeature | undefined {
  const selected = useSiteStore(s => s.selected)
  const data = useSiteStore(s => s.data)
  const main = useSiteStore(s => s.main)
  const extraDxfText = useSiteStore(s => s.extraDxfText)
  return useMemo(() => (selected ? allFeatures({ data, main, extraDxfText }).find(x => x.id === selected) : undefined), [selected, data, main, extraDxfText])
}

/** Remove a site feature from the inspector's header, saying Undo brings it back. */
export function removePickedFeature(f: SiteFeature) {
  removeFeature(f.id)
  useSiteStore.getState().notify('Removed. Undo brings it back.')
}

