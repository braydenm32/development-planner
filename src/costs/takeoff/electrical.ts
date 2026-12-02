// What the electrical line needs counted: points, room by room, by what each room is and how big,
// from the rooms the plan names (a space with no room in it yet is counted as an "other" room);
// then what the house has once: smoke alarms on each storey and outside the bedrooms, circuits of
// their own for the oven, cooktop, hot water and air conditioning, lights and power outside, the
// switchboard and the mains from the street. Worked out for the estimate only, from the settled plan.

import { levelSummaries } from '../../plan/keyNumbers'
import type { Plan, Room } from '../../plan/model'
import type { DesignQuantities } from '../../plan/quantities'
import { isGarageRoom, roomTypeInfo, wetRoomOf, type RoomTypeId } from '../../plan/roomTypes'

/** What a room is, as the electrician counts its points. */
export type PointsRoom = 'bedroom' | 'living' | 'kitchen' | 'open' | 'bathroom' | 'toilet' | 'laundry' | 'study' | 'hall' | 'small' | 'garage' | 'other'

/** The points a room of a kind gets. */
export interface RoomPoints {
  /** Double power points: `power`, and one more each `every` m² over `over` m². */
  power: number
  over: number
  every: number
  /** Downlights: one each `lightEach` m², at least `lightsMin`. */
  lightEach: number
  lightsMin: number
  switches: number
  data: number
  tv: number
  /** Exhaust fans, ducted out. */
  fans: number
}

const r = (power: number, over: number, every: number, lightEach: number, lightsMin: number, switches: number, data = 0, tv = 0, fans = 0): RoomPoints => ({ power, over, every, lightEach, lightsMin, switches, data, tv, fans })

/** What is assumed for each kind of room. A garage's power includes one for the door's motor. */
export const ROOM_POINTS: Record<PointsRoom, RoomPoints> = {
  bedroom: r(3, 12, 10, 4, 1, 1, 1),
  living: r(4, 15, 10, 4, 2, 2, 1, 1),
  kitchen: r(8, 15, 10, 3, 2, 2),
  open: r(12, 30, 10, 4, 3, 3, 1, 1),
  bathroom: r(2, 0, 0, 3, 2, 2, 0, 0, 1),
  toilet: r(0, 0, 0, 4, 1, 1, 0, 0, 1),
  laundry: r(3, 0, 0, 4, 1, 1),
  study: r(4, 12, 10, 4, 1, 1, 2),
  hall: r(1, 10, 10, 4, 1, 2),
  small: r(0, 0, 0, 6, 1, 1),
  garage: r(4, 40, 10, 8, 2, 1),
  other: r(2, 10, 10, 4, 1, 1),
}

/** What the house has once, whatever its rooms. */
export const HOUSE = { outsidePower: 2, hotWater: 1, airConAllowance: 1, bedroomsPerAlarm: 3 }

const BY_TYPE: Record<RoomTypeId, PointsRoom> = {
  bedroom: 'bedroom',
  robe: 'small',
  living: 'living',
  rumpus: 'living',
  kitchen: 'kitchen',
  pantry: 'small',
  open: 'open',
  dining: 'living',
  bathroom: 'bathroom',
  ensuite: 'bathroom',
  toilet: 'toilet',
  laundry: 'laundry',
  study: 'study',
  hall: 'hall',
  stair: 'hall',
  garage: 'garage',
  other: 'other',
}

/** What a room is: its type's kind, or, with none, what its name reads as. */
export function pointsRoom(room: Pick<Room, 'name' | 'type'>): PointsRoom {
  const t = roomTypeInfo(room)
  if (t) return BY_TYPE[t.id]
  const n = room.name
  const wet = wetRoomOf(n)
  if (wet) return wet
  if (isGarageRoom(n)) return 'garage'
  if (/\bbed/i.test(n)) return 'bedroom'
  if (/living|lounge|family|rumpus|dining|media|theatre/i.test(n)) return 'living'
  if (/study|office/i.test(n)) return 'study'
  if (/hall|entry|stair|landing|corridor|foyer/i.test(n)) return 'hall'
  if (/robe|\bwir\b|pantry|store|linen/i.test(n)) return 'small'
  return 'other'
}

/** The points one room of a kind and size gets. */
export function roomPoints(kind: PointsRoom, area: number) {
  const p = ROOM_POINTS[kind]
  const extra = p.every > 0 ? Math.floor(Math.max(0, area - p.over) / p.every) : 0
  return { power: p.power + extra, lights: Math.max(p.lightsMin, Math.round(area / p.lightEach)), switches: p.switches, data: p.data, tv: p.tv, fans: p.fans }
}

/** A space with no room in it, or an "other" room, smaller than this is counted as a robe or pantry (m²). */
export const SMALL_SPACE = 6

export interface ElectricalTakeoff {
  /** The rooms counted, by kind: how many and their area (m²). */
  rooms: Partial<Record<PointsRoom, { count: number; area: number }>>
  power: number
  lights: number
  switches: number
  data: number
  tv: number
  fans: number
  /** An outside light at each outside doorway (doors, glass sliders, the garage door). */
  outsideLights: number
  outsidePower: number
  /** One on each storey; on a storey with bedrooms, one outside each group of up to three bedrooms, and one more where it has living rooms too. */
  smokeAlarms: number
  storeys: number
  circuits: { oven: number; cooktop: number; hotWater: number; airCon: number }
}

export function electricalTakeoff(plan: Plan, q: DesignQuantities): ElectricalTakeoff | null {
  if (!(q.floorArea > 0)) return null
  const out: ElectricalTakeoff = {
    rooms: {},
    power: 0,
    lights: 0,
    switches: 0,
    data: 0,
    tv: 0,
    fans: 0,
    outsideLights: q.externalDoors.count + (q.stackers?.count ?? 0) + q.garageDoors.count,
    outsidePower: HOUSE.outsidePower,
    smokeAlarms: 0,
    storeys: 0,
    circuits: { oven: 0, cooktop: 0, hotWater: HOUSE.hotWater, airCon: q.library?.airCon.count || HOUSE.airConAllowance },
  }
  const count = (kind: PointsRoom, area: number) => {
    const c = (out.rooms[kind] ??= { count: 0, area: 0 })
    c.count++
    c.area += area
    const p = roomPoints(kind, area)
    out.power += p.power
    out.lights += p.lights
    out.switches += p.switches
    out.data += p.data
    out.tv += p.tv
    out.fans += p.fans
  }
  for (const s of levelSummaries(plan)) {
    let bedrooms = 0
    let living = false
    let rooms = 0
    for (const x of s.rooms) {
      // A second label in a space already named adds nothing.
      if (x.area === null || x.sameAs) continue
      const named = pointsRoom(x.room)
      const kind = named === 'other' && x.area < SMALL_SPACE ? 'small' : named
      count(kind, x.area)
      rooms++
      if (kind === 'bedroom') bedrooms++
      if (kind === 'living' || kind === 'kitchen' || kind === 'open') living = true
      if (kind === 'kitchen' || kind === 'open') {
        out.circuits.oven++
        out.circuits.cooktop++
      }
    }
    if (!(s.gross.area > 0) && !rooms) continue
    out.storeys++
    out.smokeAlarms += bedrooms ? Math.ceil(bedrooms / HOUSE.bedroomsPerAlarm) + (living ? 1 : 0) : 1
  }
  // Spaces with no room in them yet, each as an "other" room of their average size (a cupboard's
  // size and under as a robe or pantry).
  const spare = q.unroomed
  if (spare?.count)
    for (let i = 0; i < spare.count; i++) {
      const a = spare.area / spare.count
      count(a < SMALL_SPACE ? 'small' : 'other', a)
    }
  return out
}
