// The aerial photo for the 3D ground and the PDF site plan of the open project, as the owner's app shows them. The shared
// view never calls this: it has no placement (src/map/model.ts), so it has no photo either.

import { useEffect, useMemo, useState } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Heightfield } from '../lib/terrain'
import { useOnline } from '../offline/state'
import { projectsNow } from '../projects/session'
import type { SheetAerial } from '../share/plans'
import { boxOfGrid, ensureGroundPhoto, fadedJpeg, photoPlan, useGroundPhoto, type ShownPhoto } from './groundPhoto'
import { useMap } from './store'

/** The photo to lay on the ground, once it has come; null while it hasn't, when `on` is false, or with the block not on the map. */
export function useAerialGround(origin: Vec2 | undefined, grid: Heightfield | undefined, on: boolean): ShownPhoto | null {
  const place = useMap(s => s.place)
  const photo = useGroundPhoto(s => s.photo)
  const want = useMemo(() => (on && place && origin && grid ? { place, origin, box: boxOfGrid(grid), key: photoPlan(place, origin, boxOfGrid(grid)).key } : null), [on, place, origin, grid])
  // Asked again when the browser comes back online, in case it failed while offline.
  const online = useOnline()
  useEffect(() => {
    const id = projectsNow().currentId
    if (want && id) void ensureGroundPhoto(id, want.place, want.origin, want.box)
  }, [want, online])
  return want && photo?.key === want.key ? photo : null
}

/** Whether the open project has a placement, so there could be a photo (the Show menu's switch). */
export const useHasAerial = () => useMap(s => !!s.place)

/** How far the photo is faded towards white under the PDF's lines. */
const SHEET_FADE = 0.55

/** The photo faded for under the PDF site plan; null until it's ready, or with `on` false. */
export function useSheetAerial(origin: Vec2 | undefined, grid: Heightfield | undefined, on: boolean): SheetAerial | null {
  const photo = useAerialGround(origin, grid, on)
  const [sheet, setSheet] = useState<{ key: string; a: SheetAerial } | null>(null)
  useEffect(() => {
    if (!photo) return
    let live = true
    fadedJpeg(photo.blob, SHEET_FADE)
      .then(f => live && setSheet({ key: photo.key, a: { jpeg: f.bytes, width: f.width, height: f.height, box: photo.box } }))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [photo])
  return photo && sheet?.key === photo.key ? sheet.a : null
}
