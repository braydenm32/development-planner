// What the bathrooms, toilets and laundries are made of needs counted, room by room: each one's
// floor area (as the estimate's wet room lines have it), the length of wall round it, and the
// fixtures drawn in it from the library (Design › Interior › Furniture). Worked out for the
// estimate only, from the settled plan (../buildup/wetrooms.ts prices them).

import { perimeter, pointInPolygon } from '../../lib/geom'
import { catalogItem, optionsOf } from '../../plan/furnitureCatalog'
import { planarFaces, roomShape } from '../../plan/geometry'
import { levelSummaries } from '../../plan/keyNumbers'
import type { Plan } from '../../plan/model'
import type { DesignQuantities } from '../../plan/quantities'
import { roomWet } from '../../plan/roomTypes'

/** The wet rooms this trade fits out (a kitchen is priced flat, on its own line). */
export type FitOutKind = 'bathroom' | 'toilet' | 'laundry'
export const FIT_OUT_KINDS: readonly FitOutKind[] = ['bathroom', 'toilet', 'laundry']

/** A shower drawn from the library: its tray's size (m) and its screen. */
export interface ShowerDrawn {
  width: number
  depth: number
  screen: 'front' | 'corner' | 'none'
}

/** The fixtures drawn in a room, by what they are. */
export interface FixturesDrawn {
  baths: number
  freestandingBaths: number
  showers: ShowerDrawn[]
  vanities: number
  doubleVanities: number
  toilets: number
  /** A tub in its own cabinet. */
  tubs: number
  /** A laundry bench with its tub. */
  tubBenches: number
  /** The tubs' and benches' widths added up (m): the splashback behind them. */
  tubWidth: number
}

export interface WetRoomCount {
  id: string
  name: string
  kind: FitOutKind
  /** Its floor area, inside the walls (m²): the wet room lines' own. */
  area: number
  /** Round the inside face of its walls (m). */
  perimeter: number
  /** Its level's wall height (m). */
  height: number
  /** It also has a floor finish line entry (it is not a garage). */
  finished: boolean
  fixtures: FixturesDrawn
  /** Any fixture of its own drawn in it: if none, a default set for its kind is priced. */
  drawn: boolean
}

export interface WetroomsTakeoff {
  rooms: WetRoomCount[]
}

const none = (): FixturesDrawn => ({ baths: 0, freestandingBaths: 0, showers: [], vanities: 0, doubleVanities: 0, toilets: 0, tubs: 0, tubBenches: 0, tubWidth: 0 })

export function wetroomsTakeoff(plan: Plan, q: DesignQuantities): WetroomsTakeoff | null {
  if (!FIT_OUT_KINDS.some(k => q.wet[k].count > 0)) return null
  const rooms: WetRoomCount[] = []
  const finished = new Set(q.finishes.ids)
  for (const s of levelSummaries(plan)) {
    let faces: ReturnType<typeof planarFaces> | null = null
    for (const r of s.rooms) {
      // As the wet room lines count them: one label to a space, enclosed by walls.
      if (r.area === null || r.sameAs) continue
      const kind = roomWet(r.room)
      if (kind !== 'bathroom' && kind !== 'toilet' && kind !== 'laundry') continue
      faces ??= planarFaces(plan.walls.filter(w => w.level === s.level.id))
      const shape = roomShape(r.room, faces)
      const inner = shape?.inner ?? []
      const f = none()
      for (const piece of plan.furniture) {
        if (piece.level !== s.level.id || !inner.length || !pointInPolygon(piece.at[0], piece.at[1], inner)) continue
        switch (piece.kind) {
          case 'bath':
            f.baths++
            break
          case 'bath-freestanding':
            f.freestandingBaths++
            break
          case 'shower':
          case 'shower-1200': {
            const screen = optionsOf(catalogItem(piece.kind), piece.opts).screen
            f.showers.push({ width: piece.width, depth: piece.depth, screen: screen === 'corner' || screen === 'none' ? screen : 'front' })
            break
          }
          case 'vanity':
            f.vanities++
            break
          case 'vanity-double':
            f.doubleVanities++
            break
          case 'toilet':
            f.toilets++
            break
          case 'tub':
            f.tubs++
            f.tubWidth += piece.width
            break
          case 'tub-bench':
            f.tubBenches++
            f.tubWidth += piece.width
            break
        }
      }
      const drawn = f.baths + f.freestandingBaths + f.showers.length + f.vanities + f.doubleVanities + f.toilets + f.tubs + f.tubBenches > 0
      rooms.push({ id: r.room.id, name: r.room.name, kind, area: r.area, perimeter: inner.length ? perimeter(inner) : 0, height: s.level.height, finished: finished.has(r.room.id), fixtures: f, drawn })
    }
  }
  return rooms.length ? { rooms } : null
}
