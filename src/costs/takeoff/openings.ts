// What the windows and doors lines need counted: each window by its kind and size (the glass in
// its wall, as the windows line's area has it), and each door by its kind, inside and out.
// Garage doors and glass sliding doors stay at their flat rates, so they aren't counted here.
// Worked out for the estimate only, from the settled plan.

import type { Opening, Plan } from '../../plan/model'
import { NEW_WINDOW_STYLE, openingStyle, type DoorStyle, type WindowStyle } from '../../plan/openingStyles'
import { openingArea, type DesignQuantities } from '../../plan/quantities'

export interface WindowCount {
  /** Its kind; a window drawn with none is priced as the commonest (sliding). */
  style: WindowStyle
  /** Whether the plan said its kind, or it is priced as sliding for want of one. */
  styled: boolean
  /** As drawn (m). */
  width: number
  height: number
  /** The glass in its wall: what the windows line's area adds up (m²). */
  area: number
  /** Round its edges, sides, head and sill (m). */
  edge: number
}

export interface DoorCount {
  style: DoorStyle
  width: number
}

export interface OpeningsTakeoff {
  windows: WindowCount[]
  /** Hinged and double doors in outside walls (the external doors line). */
  external: DoorCount[]
  /** Doors inside the house (the internal doors line): hinged, cavity sliders, double, bifold. */
  internal: DoorCount[]
}

export function openingsTakeoff(plan: Plan, q: DesignQuantities): OpeningsTakeoff | null {
  const ids = [...q.windows.ids, ...q.externalDoors.ids, ...q.internalDoors.ids]
  if (!ids.length) return null
  const byId = new Map(plan.openings.map(o => [o.id, o]))
  const wallLevel = new Map(plan.walls.map(w => [w.id, w.level]))
  const heightOf = new Map(plan.levels.map(l => [l.id, l.height]))
  const found = (list: string[]) => list.map(id => byId.get(id)).filter((o): o is Opening => !!o)
  const windows = found(q.windows.ids).map(o => {
    const style = openingStyle(o) as WindowStyle | undefined
    return {
      style: style ?? NEW_WINDOW_STYLE,
      styled: !!style,
      width: o.width,
      height: o.height,
      area: openingArea(o, heightOf.get(wallLevel.get(o.wall) ?? '') ?? 0),
      edge: 2 * (o.width + o.height),
    }
  })
  const door = (o: Opening): DoorCount => ({ style: (openingStyle(o) ?? 'hinged') as DoorStyle, width: o.width })
  return { windows, external: found(q.externalDoors.ids).map(door), internal: found(q.internalDoors.ids).map(door) }
}
