// The aerial photo for the 3D ground of the open project, as the owner's app shows it. The shared
// view never calls this: it has no placement (src/map/model.ts), so it has no photo either.

import { useEffect, useMemo } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Heightfield } from '../lib/terrain'
import { projectsNow } from '../projects/session'
import { boxOfGrid, ensureGroundPhoto, photoPlan, useGroundPhoto, type ShownPhoto } from './groundPhoto'
import { useMap } from './store'

/** The photo to lay on the ground, once it has come; null while it hasn't, when `on` is false, or with the block not on the map. */
export function useAerialGround(origin: Vec2 | undefined, grid: Heightfield | undefined, on: boolean): ShownPhoto | null {
  const place = useMap(s => s.place)
  const photo = useGroundPhoto(s => s.photo)
  const want = useMemo(() => (on && place && origin && grid ? { place, origin, box: boxOfGrid(grid), key: photoPlan(place, origin, boxOfGrid(grid)).key } : null), [on, place, origin, grid])
  useEffect(() => {
    const id = projectsNow().currentId
    if (want && id) void ensureGroundPhoto(id, want.place, want.origin, want.box)
  }, [want])
  return want && photo?.key === want.key ? photo : null
}

/** Whether the open project has a placement, so there could be a photo (the Show menu's switch). */
export const useHasAerial = () => useMap(s => !!s.place)
