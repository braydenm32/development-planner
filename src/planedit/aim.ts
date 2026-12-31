// Where the pointer aims: what it snaps to with the tool that is out, the wall it is near, and where a
// side, a stair or a piece of furniture would go from there.

import type { Vec2 } from '../lib/geom'
import { fitFurniture, furnitureContains, newFurniture } from '../plan/furniture'
import { closestOnSegment } from '../plan/geometry'
import { houseWalls, wallLength, type Wall } from '../plan/model'
import { snap, typedLengthEnd, type Guides, type SnapResult } from '../plan/snap'
import { bodySide, startSide, type Side } from '../plan/wallFace'
import type { Drafting } from './useDraft'
import type { Hand } from './useHand'
import type { PlanScene } from './usePlanScene'
import type { PlanState } from './usePlanState'
import type { PlanScreen } from './useViewport'
import { typedPoint } from '../pointer/typedEntry'

export type Aim = ReturnType<typeof planAim>

export function planAim(now: PlanState, hand: Hand, draft: Drafting, scene: PlanScene, screen: PlanScreen) {
  const { byFace, faceFlipped, furnitureDefaults, level, tool, wallFace } = now
  const { cursor, dragKind, shift } = hand
  const { typed } = draft
  const { faceSnaps, faintWalls, guides, selFurniture, snapWalls, walls } = scene
  const { S, v } = screen
  const tol = 10 / v.k
  // Furniture snaps to a wall when its edge comes within a few pixels, but never from far off.
  const furnTol = Math.min(14 / v.k, 0.25)

  /** The piece the Furniture tool would place with the pointer there (not over the selected piece, which drags instead). */
  const ghostAt = (at: SnapResult | null) => {
    if (tool !== 'furniture' || !at || dragKind) return null
    if (selFurniture && furnitureContains(selFurniture, at.p)) return null
    const f = newFurniture(furnitureDefaults.kind, level, at.p, furnitureDefaults.rotation)
    if (!f) return null
    const fit = fitFurniture(f, at.p, walls, { tol: furnTol, free: at.kind === 'free' })
    return { item: { ...f, at: fit.at, rotation: fit.rotation }, fit }
  }

  /**
   * Where the side being drawn from `a` ends: at the pointer, or where what's typed puts it (src/pointer/typedEntry.ts).
   * A plain length runs square to the nearest step (snap.ts typedLengthEnd) unless snapping is held off; a typed angle or offset is exact.
   */
  function typedEnd(a: Vec2, toward: Vec2): Vec2 | null {
    if (!typed) return Math.hypot(toward[0] - a[0], toward[1] - a[1]) > 1e-6 ? toward : null
    const p = typedPoint(a, toward, typed)
    if (!p || typed.includes('<') || typed.startsWith('@')) return p
    return typedLengthEnd(a, toward, Math.hypot(p[0] - a[0], p[1] - a[1]), cursor.now?.kind === 'free')
  }

  /** Which side a wall drawn by a face goes from the face points so far: the run's turn, else the marker. */
  const faceSide = (pts: Vec2[]): Side => {
    // The house frame's side that looks right on screen (the plan is drawn with its y axis flipped).
    const o = S([0, 0])
    const x = S([1, 0])
    const y = S([0, 1])
    const screenRight: Side = (x[0] - o[0]) * (y[1] - o[1]) - (x[1] - o[1]) * (y[0] - o[0]) > 0 ? 1 : -1
    return bodySide(wallFace, pts, startSide(wallFace, screenRight, faceFlipped))
  }

  /** Direction from the stair's start towards the cursor: square to the house unless snapping is off. */
  const stairAngle = (from: Vec2, to: Vec2, free: boolean): number | null => {
    const dx = to[0] - from[0]
    const dy = to[1] - from[1]
    if (Math.hypot(dx, dy) < 0.05) return null
    const a = (Math.atan2(dy, dx) * 180) / Math.PI
    return free ? Math.round(a) : ((Math.round(a / 90) * 90) % 360 + 360) % 360
  }

  const nearestWall = (p: Vec2): { wall: Wall; offset: number } | null => {
    let best: { wall: Wall; offset: number } | null = null
    let bestD = Infinity
    // Doors and windows go in the house's walls, not retaining walls.
    for (const w of houseWalls(walls)) {
      const c = closestOnSegment(p, w.a, w.b)
      if (c.dist < w.thickness / 2 + tol && c.dist < bestD) {
        bestD = c.dist
        best = { wall: w, offset: Math.round(c.t * wallLength(w) * 100) / 100 }
      }
    }
    return best
  }

  /**
   * What every drawing tool snaps a point to: the walls it can see and the sketch layer; for Measure and
   * Sketch, wall faces too. Shift (kept in `shift` as the pointer moves) holds the line square.
   * `o.guides` takes the sketch's place: a sketch point being dragged snaps to the rest of it.
   */
  const snapHere = (raw: Vec2, o: { anchor?: Vec2 | null; points?: Vec2[]; free: boolean; guides?: Guides }) =>
    snap(raw, { walls: snapWalls, faint: faintWalls, guides: tool === 'measure' || tool === 'sketch' || byFace ? faceSnaps : guides, tol, ortho: shift.current, ...o })
  return { tol, furnTol, ghostAt, typedEnd, faceSide, stairAngle, nearestWall, snapHere }
}
