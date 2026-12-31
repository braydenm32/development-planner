// The ground's tint under a floor: where it is above the floor or below it, near the house.

import { useCallback, useMemo } from 'react'
import { GroundOverlay } from '../components/GroundOverlay'
import { useRestedWhile } from '../components/restedWhile'
import { pointInPolygon, type Vec2 } from '../lib/geom'
import { buildingOutline, planarFaces } from '../plan/geometry'
import { isNear, NEAR_FADE, NEAR_HOUSE, nearRings, nearShapes, type NearShapes } from '../plan/groundOverlay'
import { fromSite } from '../plan/model'
import type { PlanEnv } from './env'

export function FloorTint({ env, ids }: { env: PlanEnv; ids?: string }) {
  const { level, plan, survey, tool } = env.now
  const { areaPts, chain } = env.draft
  const { faces, gesturing, ground, isLowest } = env.scene
  const { S, along, path, size, viewSig } = env.screen

  // The tint keeps to the house and what's being drawn, fading out NEAR_HOUSE metres past them.
  // What's being drawn is its clicked corners, not the line to the pointer: the tint is part of the
  // plan's own drawing, and nothing in that changes while the pointer only moves (or rests).
  // (Worked out, and written out to compare, when one of those changes: not on every pointer move, lag-06.)
  const nearHouse = useMemo(() => {
    const drafts: Vec2[][] = tool === 'wall' ? [chain] : tool === 'area' || tool === 'roof' ? [areaPts] : []
    return nearShapes(plan, level, id => (id === level ? buildingOutline(faces).outlines : buildingOutline(planarFaces(plan.walls.filter(w => w.level === id))).outlines), drafts)
  }, [plan, level, faces, tool, chain, areaPts])
  const nearJson = useMemo(() => (nearHouse ? JSON.stringify(nearHouse) : ''), [nearHouse])
  // Each step of the fade, as rings in the plan frame: worked out again only when what the tint keeps near changes.
  const nearKey = useRestedWhile(nearJson, gesturing)
  const nearFade = useMemo(
    () => (nearKey ? nearRings(JSON.parse(nearKey) as NearShapes, NEAR_FADE.map(f => f.to * NEAR_HOUSE)) : null),
    [nearKey],
  )

  // The fade as path data, the same until the view or the fade itself changes.
  const nearPaths = useMemo(
    () => nearFade && nearFade.map(rings => rings.map(r => path(r)).join('')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nearFade, viewSig],
  )

  // What the ground tint is handed, the same from one drawing to the next while the view, the
  // house and the block stay as they are, so the tint and its label aren't worked out again as
  // the pointer moves (lag-06). S reads only the view.
  const placement = plan.placement
  const origin = survey.origin
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tintToScreen = useCallback((p: Vec2) => S(fromSite(p, placement, origin)), [viewSig, placement, origin])
  const tintWithin = useCallback((p: Vec2) => !nearHouse || isNear(fromSite(p, placement, origin), nearHouse, NEAR_HOUSE * 0.8), [nearHouse, placement, origin])
  const tintAvoid = useCallback(
    (p: Vec2) => {
      const q = fromSite(p, placement, origin)
      return [...faces.filter(f => f.area > 0), ...plan.areas].some(f => pointInPolygon(q[0], q[1], f.pts))
    },
    [faces, plan.areas, placement, origin],
  )

  if (!ground) return null
  return <GroundOverlay ids={ids} along={along} near={nearPaths} within={tintWithin} overlay={ground} toScreen={tintToScreen} size={size} subtle={!isLowest} avoid={tintAvoid} />
}
