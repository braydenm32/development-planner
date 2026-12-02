import { create } from 'zustand'
import type { SiteFeature } from './model'

/**
 * A corner of a site feature being dragged (src/site/SitePlanLayer.tsx): the feature with that
 * corner at the pointer, in the local frame. It's drawn on the plan's top sheet and goes into the
 * site data once, when the corner is let go, so a pointer move redraws that sheet alone: the plan,
 * the features on it and the site warnings stay as they were until then.
 */
export const useCornerDrag = create<{ drag: { f: SiteFeature; index: number } | null }>(() => ({ drag: null }))
