// What the linings and fix-out trade counts in the plan, for its build-up (../buildup/linings.ts):
// every enclosed space on every level (a room, or a space with no room in it yet), measured to the
// inside face of its walls: its ceiling, the walls round it (split into the inside face of outside
// walls and the faces of inside walls), its cornice and skirting, and the doors and windows in its
// walls. Worked out for the estimate only, from the settled plan.

import { centroidOf, perimeter as ringLength, pointInPolygon, signedArea, type Vec2 } from '../../lib/geom'
import { faceAround, offsetPolygon, planarFaces, type Face } from '../../plan/geometry'
import { levelSummaries } from '../../plan/keyNumbers'
import type { Opening, Plan, Room, Wall } from '../../plan/model'
import { openingArea, type DesignQuantities } from '../../plan/quantities'
import { roomIsGarage, roomTypeInfo, roomWet } from '../../plan/roomTypes'
import { claddingTakeoff, type CladdingTakeoff } from './cladding'

/** An opening this big or bigger (m², in its wall) is taken off the board; smaller ones are boarded over and cut out, as plasterers price it. */
const OPENING_DEDUCTED = 2

/** What a space is, for what goes in it. */
export type SpaceKind = 'garage' | 'wet' | 'bedroom' | 'robe' | 'room'

/** Board, by where it goes (m²), openings of OPENING_DEDUCTED and over taken out. */
export interface Boarded {
  /** The inside face of the outside walls. */
  outside: number
  /** Both faces of the inside walls (each face counted with the space it faces). */
  inside: number
  ceiling: number
}

export interface LiningsTakeoff {
  /** Dry rooms and garages: plain plasterboard. */
  dry: Boarded
  /** Bathrooms, ensuites, toilets and laundries: wet-area board. */
  wet: Boarded
  /** The garages' share of `dry`, painted and lined but with a plain cornice and no ceiling insulation. */
  garage: Boarded
  /** Round the ceilings, every space but the garages (m). */
  cornice: number
  /** Round the garages' ceilings (m). */
  garageCornice: number
  /** Ceiling with a roof over it, not another floor, garages left out (m²). */
  insulated: number
  /** Round the floors of rooms that are neither a garage nor wet, less the doorways (m). */
  skirting: number
  /** Architraves: how many sets (one each side a door faces a space, one inside each window) and their length (m). */
  architraves: { sets: number; length: number }
  /** Doors that get painted, both sides with their frames: internal and outside hinged doors. */
  doors: number
  bedrooms: number
  /** Walk-in robes: how many, and the length fitted with shelves and rails (half of each one's walls, m). */
  robes: { count: number; fitted: number }
  /** Enclosed spaces, rooms or not. */
  spaces: number
  /** The outside walls, for the part whose inside face is rendered masonry (masonryInsideFace). */
  cladding: CladdingTakeoff | null
  /** The walls between split levels (q.walls.between, m²): in the `outside` faces above, not in `cladding`. Missing with none. */
  between?: number
}

const BEDROOM = /\bbed/i
const ROBE = /\brobe|\bwir\b/i

/** What a space with this room in it is; a space with no room is a room. */
export function spaceKind(room: Pick<Room, 'name' | 'type'> | null): SpaceKind {
  if (!room) return 'room'
  if (roomIsGarage(room)) return 'garage'
  const wet = roomWet(room)
  if (wet && wet !== 'kitchen') return 'wet'
  const t = roomTypeInfo(room)
  if (t) return t.id === 'bedroom' ? 'bedroom' : t.id === 'robe' ? 'robe' : 'room'
  return ROBE.test(room.name) ? 'robe' : BEDROOM.test(room.name) ? 'bedroom' : 'room'
}

/** Whether an opening's centre is on a face's edge from p to q (along the wall's centre). */
function onEdge(o: Opening, w: Wall, p: Vec2, q: Vec2): boolean {
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  if (len < 1e-9) return false
  const c: Vec2 = [w.a[0] + ((w.b[0] - w.a[0]) * o.offset) / len, w.a[1] + ((w.b[1] - w.a[1]) * o.offset) / len]
  const ex = q[0] - p[0]
  const ey = q[1] - p[1]
  const el = Math.hypot(ex, ey)
  if (el < 1e-9) return false
  const t = ((c[0] - p[0]) * ex + (c[1] - p[1]) * ey) / el
  const off = Math.abs((c[0] - p[0]) * ey - (c[1] - p[1]) * ex) / el
  return t >= 0 && t < el && off < 0.05
}

const boarded = (): Boarded => ({ outside: 0, inside: 0, ceiling: 0 })

export function liningsTakeoff(plan: Plan, q: DesignQuantities): LiningsTakeoff | null {
  const out: LiningsTakeoff = {
    dry: boarded(),
    wet: boarded(),
    garage: boarded(),
    cornice: 0,
    garageCornice: 0,
    insulated: 0,
    skirting: 0,
    architraves: { sets: 0, length: 0 },
    doors: q.internalDoors.count + q.externalDoors.count,
    bedrooms: 0,
    robes: { count: 0, fitted: 0 },
    spaces: 0,
    cladding: null,
  }
  const summaries = levelSummaries(plan)
  const wallById = new Map(plan.walls.map(w => [w.id, w]))
  const openingsOn = new Map<string, Opening[]>()
  for (const o of plan.openings) openingsOn.set(o.wall, [...(openingsOn.get(o.wall) ?? []), o])
  for (const s of summaries) {
    const l = s.level
    const faces = planarFaces(plan.walls.filter(w => w.level === l.id))
    // The first room named in each space says what it is (a second label in the same space adds nothing).
    const named = new Map<Face, Room>()
    for (const r of s.rooms) {
      const f = faceAround(r.room.at, faces)
      if (f && !named.has(f)) named.set(f, r.room)
    }
    // Levels whose floor is over this one's ceiling: a space under one of them has no roof over it.
    const over = summaries.filter(o => o.level.elevation > l.elevation + l.height / 2).flatMap(o => o.gross.outlines)
    for (const f of faces) {
      if (f.area <= 0) continue
      const inner = offsetPolygon(
        f.pts,
        f.thickness.map(t => t / 2),
      )
      const ceiling = Math.abs(signedArea(inner))
      if (!(ceiling > 0)) continue
      const kind = spaceKind(named.get(f) ?? null)
      const into = kind === 'wet' ? out.wet : out.dry
      out.spaces++
      // Round the inside faces; each edge's share of it goes by its length along the walls' centres.
      const perimeter = ringLength(inner)
      const centre = ringLength(f.pts)
      const scale = centre > 0 ? perimeter / centre : 0
      let doorways = 0
      const n = f.pts.length
      for (let i = 0; i < n; i++) {
        const p = f.pts[i]
        const q2 = f.pts[(i + 1) % n]
        const len = Math.hypot(q2[0] - p[0], q2[1] - p[1]) * scale
        const w = wallById.get(f.walls[i])
        if (!w) continue
        let face = len * l.height
        for (const o of openingsOn.get(w.id) ?? []) {
          if (!onEdge(o, w, p, q2)) continue
          const area = openingArea(o, l.height)
          if (area >= OPENING_DEDUCTED) face -= area
          if (o.kind !== 'window') doorways += o.width
          if (o.kind === 'door' || o.kind === 'window') {
            out.architraves.sets++
            out.architraves.length += o.kind === 'window' ? 2 * (o.width + o.height) : o.width + 2 * o.height
          }
        }
        face = Math.max(0, face)
        if (w.kind === 'external') into.outside += face
        else into.inside += face
        if (kind === 'garage') {
          if (w.kind === 'external') out.garage.outside += face
          else out.garage.inside += face
        }
      }
      into.ceiling += ceiling
      const c = centroidOf(inner)
      const roofed = !over.some(r => pointInPolygon(c[0], c[1], r))
      if (kind === 'garage') {
        out.garage.ceiling += ceiling
        out.garageCornice += perimeter
      } else {
        out.cornice += perimeter
        if (roofed) out.insulated += ceiling
      }
      if (kind !== 'garage' && kind !== 'wet') out.skirting += Math.max(0, perimeter - doorways)
      if (kind === 'bedroom') out.bedrooms++
      if (kind === 'robe') {
        out.robes.count++
        out.robes.fitted += perimeter / 2
      }
    }
  }
  if (!out.spaces) return null
  out.cladding = claddingTakeoff(plan, q)
  if (q.walls.between) out.between = q.walls.between
  return out
}
