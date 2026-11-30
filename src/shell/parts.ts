// The parts of Design's two combined tabs (R1): Ground is Place, Levelling and Retaining walls
// (what was the Earthworks area), and Interior is Furniture and Finishes. A tab shows one part at
// a time. A link names the part as the route's item (#/design/ground/retaining), and so does a fold
// in it (#/design/ground/under-floor opens Levelling there); without one, the last part shown.

import { create } from 'zustand'
import { tabRoute, type AppRoute, type Route } from '../nav/route'
import { navigate, useRouter } from '../nav/router'

export type GroundPart = 'place' | 'levelling' | 'retaining'
export type InteriorPart = 'furniture' | 'finishes'

export const GROUND_PARTS: { id: GroundPart; label: string }[] = [
  { id: 'place', label: 'Place' },
  { id: 'levelling', label: 'Levelling' },
  { id: 'retaining', label: 'Retaining walls' },
]

export const INTERIOR_PARTS: { id: InteriorPart; label: string }[] = [
  { id: 'furniture', label: 'Furniture' },
  { id: 'finishes', label: 'Finishes' },
]

/** Folds in Levelling's panel: a link to one shows Levelling. */
const LEVELLING_FOLDS = ['levelling', 'brush', 'under-floor', 'how']

export const groundPartOf = (item?: string | null): GroundPart | null =>
  item === 'place' || item === 'retaining' ? item : item && LEVELLING_FOLDS.includes(item) ? 'levelling' : null

export const interiorPartOf = (item?: string | null): InteriorPart | null => (item === 'furniture' || item === 'finishes' ? item : null)

export const useParts = create<{ ground: GroundPart; interior: InteriorPart }>(() => ({ ground: 'place', interior: 'furniture' }))

// A route that names a part shows it, however it was reached (a link, Back, search).
useRouter.subscribe(s => {
  const r = s.route
  if (r.kind !== 'app' || r.area !== 'design') return
  const named = r.item ?? s.focus
  if (r.tab === 'ground') {
    const p = groundPartOf(named)
    if (p && p !== useParts.getState().ground) useParts.setState({ ground: p })
  } else if (r.tab === 'interior') {
    const p = interiorPartOf(named)
    if (p && p !== useParts.getState().interior) useParts.setState({ interior: p })
  }
})

/** Design › Ground, at a part, from wherever you are (the level and selection go with you). */
export function groundRoute(from: Route, part: GroundPart): AppRoute {
  useParts.setState({ ground: part })
  return { ...tabRoute(from, 'design', 'ground'), item: part }
}

/** Go to Design › Ground at a part, on the plan unless told otherwise. */
export function goGround(part: GroundPart, view: 'plan' | '3d' = 'plan') {
  navigate({ ...groundRoute(useRouter.getState().route, part), view })
}

/** Design › Interior, at a part. */
export function interiorRoute(from: Route, part: InteriorPart): AppRoute {
  useParts.setState({ interior: part })
  return { ...tabRoute(from, 'design', 'interior'), item: part }
}

/** Whether a route is on Design › Ground (at `part`, when given). Not a hook: read with the parts store. */
export const onGround = (r: Route, part?: GroundPart) => r.kind === 'app' && r.area === 'design' && r.tab === 'ground' && (!part || useParts.getState().ground === part)

/** The ground's own tabs: Ground and Driveway, where the plan's rail has the ground's tools and the house is held still. */
export const onGroundTabs = (r: Route) => r.kind === 'app' && r.area === 'design' && (r.tab === 'ground' || r.tab === 'driveway')

/** Hook: on Design › Ground at this part. */
export function useOnGround(part?: GroundPart): boolean {
  const here = useRouter(s => onGroundTabs(s.route) && s.route.kind === 'app' && s.route.tab === 'ground')
  const now = useParts(s => s.ground)
  return here && (!part || now === part)
}

/** Hook: on Ground or Driveway. */
export const useOnGroundTabs = () => useRouter(s => onGroundTabs(s.route))
