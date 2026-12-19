// The BASIX checklist's plain maths: what the official BASIX tool will ask for, read off the plan
// (window and glass door area by the way each wall faces, which way the living areas look, floor area, roof and
// tank). It calculates no BASIX score and no star rating: that is the tool's job.

import { fileSafe } from '../print/export'
import { pointInPolygon, type Vec2 } from '../lib/geom'
import { buildingOutline, closestOnSegment, faceAround, planarFaces, type Face } from '../plan/geometry'
import { grossFloorArea } from '../plan/keyNumbers'
import { m2 as floorM2 } from '../shell/format'
import { pointOnWall, wallDir, type Opening, type Plan, type Room, type Wall } from '../plan/model'
import { isGlassDoor } from '../plan/openingStyles'
import { roomTypeInfo } from '../plan/roomTypes'
import { stormwaterOf } from '../drainage/model'
import { roofCatchments, tankRoofs, totalCatchment } from '../drainage/stormwater'
import { basixOf, type BasixAnswers, type BasixItemId, type Cooling, type Heating, type HotWater, type Lighting } from './model'

// ---------------------------------------------------------------------------
// Sources and links (see docs/research/compliance-and-swept-path-sources.md, SEPP (Sustainable
// Buildings) 2022 row). Marks: read | secondary | unverified.

export interface BasixLink {
  label: string
  url: string
  confidence: 'read' | 'secondary' | 'unverified'
  /** What the research notes say about it. */
  note: string
}

export const BASIX_LINKS: BasixLink[] = [
  {
    label: 'BASIX standards (NSW Planning Portal)',
    url: 'https://www.planningportal.nsw.gov.au/BASIX-standards',
    confidence: 'read',
    note: 'The standards in force from 1 Oct 2023; page updated 10 Mar 2025, read 8 Nov 2026.',
  },
  {
    // The owner chose this page as the way into BASIX on the planning portal (30 Nov 2026). It
    // could not be opened from here, so it stays marked as not yet confirmed.
    label: 'BASIX on the NSW Planning Portal (the tool needs a login)',
    url: 'https://www.planningportal.nsw.gov.au/development-and-assessment/basix',
    confidence: 'unverified',
    note: 'The planning portal\'s BASIX page, which leads to the official tool. If it moves, search the portal for BASIX.',
  },
]

/**
 * When a BASIX certificate is needed, from the research notes (SEPP (Sustainable Buildings) 2022,
 * epi-2022-0521, and the BASIX standards page; read, as at 10 Mar 2025 / 8 Nov 2026): a new home,
 * renovations of $50,000 or more, or a pool or spa over 40,000 L. Those three figures are the only
 * rule numbers in this module.
 */
export const WHEN_NEEDED = 'A BASIX certificate is needed for a new home, for renovations of $50,000 or more, and for a pool or spa over 40,000 L.'
const POOL_LITRES_NEEDING_BASIX = 40_000

// ---------------------------------------------------------------------------
// From the plan

export type Facade = 'N' | 'E' | 'S' | 'W'
export const FACADES: Facade[] = ['N', 'E', 'S', 'W']
export const FACADE_NAMES: Record<Facade, string> = { N: 'North', E: 'East', S: 'South', W: 'West' }

export interface WindowFacing {
  opening: Opening
  wall: Wall
  facade: Facade
  /** Compass bearing the window looks out to. */
  bearing: number
  area: number
}

/** The compass bearing a plan-frame direction points to, given the plan's rotation on the site. */
export function compassOf(dir: Vec2, rotation: number): number {
  const east = (Math.atan2(dir[1], dir[0]) * 180) / Math.PI + rotation
  return ((90 - east) % 360 + 360) % 360
}

export const facadeOf = (bearing: number): Facade => FACADES[Math.round((((bearing % 360) + 360) % 360) / 90) % 4]

/**
 * Every opening `pick` takes on an outside wall, with the way it faces. A wall's outside is the side
 * of it that isn't inside the building's outline; a wall inside the house, or standing free, has no facade.
 */
function outsideFacings(plan: Plan, pick: (o: Opening) => boolean): WindowFacing[] {
  const out: WindowFacing[] = []
  const byLevel = new Map<string, Vec2[][]>()
  const walls = new Map(plan.walls.map(w => [w.id, w]))
  for (const o of plan.openings) {
    if (!pick(o)) continue
    const w = walls.get(o.wall)
    if (!w || w.kind === 'retaining') continue
    if (!byLevel.has(w.level)) byLevel.set(w.level, buildingOutline(planarFaces(plan.walls.filter(x => x.level === w.level))).outlines)
    const rings = byLevel.get(w.level) ?? []
    const mid = pointOnWall(w, o.offset)
    const d = wallDir(w)
    const n: Vec2 = [-d[1], d[0]]
    const reach = w.thickness / 2 + 0.05
    const inside = (s: number) => rings.some(r => pointInPolygon(mid[0] + n[0] * s * reach, mid[1] + n[1] * s * reach, r))
    const left = inside(1)
    const right = inside(-1)
    if (left === right) continue
    const outward: Vec2 = left ? [-n[0], -n[1]] : n
    const bearing = compassOf(outward, plan.placement.rotation)
    out.push({ opening: o, wall: w, facade: facadeOf(bearing), bearing, area: o.width * o.height })
  }
  return out
}

/** Every window on an outside wall, with the way it faces. */
export function windowFacings(plan: Plan): WindowFacing[] {
  return outsideFacings(plan, o => o.kind === 'window')
}

/** Every glass door on an outside wall (see isGlassDoor), with the way it faces: its whole width × height counts as glass. */
export function glassDoorFacings(plan: Plan): WindowFacing[] {
  return outsideFacings(plan, isGlassDoor)
}

/** Whether a door is in an outside wall, where its glass counts towards the glazing. */
export function onOutsideWall(plan: Plan, id: string): boolean {
  return outsideFacings(plan, o => o.id === id).length > 0
}

const byFacade = (facings: WindowFacing[]): Record<Facade, number> => {
  const t: Record<Facade, number> = { N: 0, E: 0, S: 0, W: 0 }
  for (const f of facings) t[f.facade] += f.area
  return t
}

/** Window area (m²) by facade, from the windows on the plan's outside walls. */
export function windowAreaByFacade(plan: Plan): Record<Facade, number> {
  return byFacade(windowFacings(plan))
}

const LIVING_ROOM = /living|lounge|family|dining|kitchen|rumpus|meals|open plan|great room/i

export interface LivingOrientation {
  room: string
  level: string
  /** Glass (windows and glass doors) by facade in this room's own outside walls. */
  windows: Record<Facade, number>
  /** The facade with the most glass, or null with none. */
  main: Facade | null
}

/** A living area for the orientation line: a living type, or (no type) a name that reads as one. */
export function isBasixLiving(r: Pick<Room, 'name' | 'type'>): boolean {
  const t = roomTypeInfo(r)
  return t ? !!t.basix : LIVING_ROOM.test(r.name)
}

/** Which way each living area looks: its glass (windows and glass doors) by facade. */
export function livingOrientations(plan: Plan): LivingOrientation[] {
  const facings = [...windowFacings(plan), ...glassDoorFacings(plan)]
  const facesByLevel = new Map<string, Face[]>()
  for (const l of plan.levels) facesByLevel.set(l.id, planarFaces(plan.walls.filter(w => w.level === l.id)))
  return plan.rooms
    .filter(isBasixLiving)
    .map(r => {
      const face = faceAround(r.at, facesByLevel.get(r.level) ?? [])
      const windows: Record<Facade, number> = { N: 0, E: 0, S: 0, W: 0 }
      // A wall can run past several rooms: a window counts for this one when it sits along the room's own edge.
      const onEdge = (p: Vec2) => !!face && face.pts.some((a, i) => closestOnSegment(p, a, face.pts[(i + 1) % face.pts.length]).dist < 0.05)
      if (face) for (const f of facings) if (face.walls.includes(f.wall.id) && onEdge(pointOnWall(f.wall, f.opening.offset))) windows[f.facade] += f.area
      const main = FACADES.reduce<Facade | null>((best, f) => (windows[f] > 0 && (best === null || windows[f] > windows[best]) ? f : best), null)
      return { room: r.name, level: r.level, windows, main }
    })
}

export interface FloorAreas {
  /** All floors to the inside of the outside walls (m²): the basis gross floor area is counted on (floorAreasOf). */
  inside: number
  /** Garages and carports inside their walls (m²), which BASIX leaves out of the conditioned area. */
  garages: number
  /** Roughly the conditioned floor area: inside the outside walls, less the garages. Both on the inside faces. */
  conditioned: number
}

export function floorAreas(plan: Plan): FloorAreas {
  const { inside, garages } = grossFloorArea(plan)
  return { inside, garages, conditioned: Math.max(0, inside - garages) }
}

/** Everything the checklist reads off the plan. */
export interface BasixFacts {
  living: LivingOrientation[]
  windows: Record<Facade, number>
  windowTotal: number
  /** Glass doors in outside walls (isGlassDoor), by facade and in all (m²). */
  doors: Record<Facade, number>
  doorTotal: number
  /** All the glass, windows and glass doors, by facade and in all (m²): what the glazing ratio counts. */
  glass: Record<Facade, number>
  glassTotal: number
  floor: FloorAreas
  /** Window and glass door area as a share of the conditioned floor area; null with no floor. */
  glazingRatio: number | null
  /** Roof plan area (m²), all roofs, and the part draining to the tank. */
  roofArea: number
  tankRoofArea: number
  tankLitres: number
}

export function basixFacts(plan: Plan): BasixFacts {
  const windows = windowAreaByFacade(plan)
  const windowTotal = FACADES.reduce((t, f) => t + windows[f], 0)
  const doors = byFacade(glassDoorFacings(plan))
  const doorTotal = FACADES.reduce((t, f) => t + doors[f], 0)
  const glass = { N: windows.N + doors.N, E: windows.E + doors.E, S: windows.S + doors.S, W: windows.W + doors.W }
  const glassTotal = windowTotal + doorTotal
  const floor = floorAreas(plan)
  const roofs = roofCatchments(plan)
  return {
    living: livingOrientations(plan),
    windows,
    windowTotal,
    doors,
    doorTotal,
    glass,
    glassTotal,
    floor,
    glazingRatio: floor.conditioned > 0 ? glassTotal / floor.conditioned : null,
    roofArea: totalCatchment(roofs),
    tankRoofArea: totalCatchment(tankRoofs(plan, roofs)),
    tankLitres: stormwaterOf(plan).tankLitres,
  }
}

// ---------------------------------------------------------------------------
// The checklist's items, in words

export const HOT_WATER: { id: HotWater; label: string }[] = [
  { id: 'undecided', label: 'Not decided yet' },
  { id: 'heat-pump', label: 'Electric heat pump' },
  { id: 'solar-electric', label: 'Solar, electric boosted' },
  { id: 'solar-gas', label: 'Solar, gas boosted' },
  { id: 'gas-instant', label: 'Gas instantaneous' },
  { id: 'gas-storage', label: 'Gas storage' },
  { id: 'electric-storage', label: 'Electric storage' },
]

export const HEATING: { id: Heating; label: string }[] = [
  { id: 'undecided', label: 'Not decided yet' },
  { id: 'none', label: 'None' },
  { id: 'reverse-cycle', label: 'Reverse-cycle air conditioner (split system)' },
  { id: 'ducted-reverse-cycle', label: 'Ducted reverse-cycle' },
  { id: 'gas', label: 'Gas heater' },
  { id: 'electric-other', label: 'Other electric heater' },
]

export const COOLING: { id: Cooling; label: string }[] = [
  { id: 'undecided', label: 'Not decided yet' },
  { id: 'none', label: 'None' },
  { id: 'fans', label: 'Ceiling fans only' },
  { id: 'reverse-cycle', label: 'Reverse-cycle air conditioner (split system)' },
  { id: 'ducted-reverse-cycle', label: 'Ducted reverse-cycle' },
  { id: 'evaporative', label: 'Evaporative cooler' },
]

export const LIGHTING: { id: Lighting; label: string }[] = [
  { id: 'undecided', label: 'Not decided yet' },
  { id: 'led-all', label: 'LED throughout' },
  { id: 'led-most', label: 'Mostly LED' },
  { id: 'mixed', label: 'Mixed fittings' },
]

const labelOf = <T extends string>(list: { id: T; label: string }[], id: T | undefined) => list.find(x => x.id === id)?.label ?? 'Not decided yet'

export interface ChecklistRow {
  id: BasixItemId
  item: string
  /** What the plan or the person says. */
  value: string
  /** What the BASIX tool asks for, in one plain sentence. */
  why: string
  /** Comes from the plan (true) or from the person. */
  fromPlan: boolean
}

const m2 = (n: number) => `${n.toFixed(1)} m²`
const pct = (n: number) => `${(n * 100).toFixed(0)}%`

/** The checklist as rows, from the plan's facts and the person's answers. */
export function checklistRows(facts: BasixFacts, a: BasixAnswers): ChecklistRow[] {
  const living = facts.living.length
    ? facts.living.map(l => `${l.room}: ${l.main ? `mostly ${FACADE_NAMES[l.main].toLowerCase()}` : 'no outside windows or glass doors yet'}`).join('; ')
    : 'No living, kitchen or dining room yet'
  const glass = FACADES.map(f => `${FACADE_NAMES[f]} ${m2(facts.glass[f])}`).join(', ')
  return [
    { id: 'orientation', item: 'Living areas face', value: living, why: 'The tool asks which way each living area’s glass faces; north-facing living gets winter sun.', fromPlan: true },
    {
      id: 'glazing',
      item: 'Glass area by facade',
      value: `${glass}; ${m2(facts.glassTotal)} in all (windows ${m2(facts.windowTotal)}, glass doors ${m2(facts.doorTotal)})${facts.glazingRatio !== null ? `, ${pct(facts.glazingRatio)} of the floor area` : ''}`,
      why: 'Glass area and the way it faces drive the thermal result; the tool asks for every window’s and glass door’s size and orientation.',
      fromPlan: true,
    },
    {
      id: 'floor-area',
      item: 'Conditioned floor area',
      // Floor areas to 2 decimals, as the checks and the strip write them.
      value: `${floorM2(facts.floor.conditioned)} (${floorM2(facts.floor.inside)} inside the outside walls, garages ${floorM2(facts.floor.garages)} left out)`,
      why: 'The heated and cooled floor area, which the energy and water targets are set against.',
      fromPlan: true,
    },
    {
      id: 'roof-tank',
      item: 'Roof area and rainwater tank',
      value: `${m2(facts.roofArea)} of roof seen from above, ${m2(facts.tankRoofArea)} draining to the tank; tank ${facts.tankLitres > 0 ? `${facts.tankLitres.toLocaleString()} L` : 'not set yet (Review › Stormwater)'}`,
      why: 'The water target counts rainwater collected from the roof and what the tank supplies (toilets, laundry, garden).',
      fromPlan: true,
    },
    { id: 'insulation', item: 'Insulation you intend', value: a.insulation?.trim() || 'Not decided yet', why: 'Ceiling, wall and floor insulation (R-values) go into the thermal assessment.', fromPlan: false },
    { id: 'hot-water', item: 'Hot water system', value: labelOf(HOT_WATER, a.hotWater), why: 'The hot water system is the biggest single item in the energy target.', fromPlan: false },
    { id: 'heating', item: 'Heating', value: labelOf(HEATING, a.heating), why: 'The tool asks what heats the living areas and bedrooms, and its efficiency.', fromPlan: false },
    { id: 'cooling', item: 'Cooling', value: labelOf(COOLING, a.cooling), why: 'The tool asks what cools the living areas and bedrooms, and its efficiency.', fromPlan: false },
    { id: 'lighting', item: 'Lighting', value: labelOf(LIGHTING, a.lighting), why: 'The share of efficient (LED or fluorescent) fittings counts towards the energy target.', fromPlan: false },
    {
      id: 'pool',
      item: 'Pool or spa',
      value: a.pool ? `Yes${a.poolLitres ? `, about ${a.poolLitres.toLocaleString()} L` : ''}` : 'None',
      why: `A pool or spa adds pumps and heating to the energy target, and one over ${POOL_LITRES_NEEDING_BASIX.toLocaleString()} L needs BASIX on its own.`,
      fromPlan: false,
    },
  ]
}

/** How many items are ticked ready, of all of them. */
export function readyCount(rows: ChecklistRow[], a: BasixAnswers): { done: number; of: number } {
  return { done: rows.filter(r => a.done?.[r.id]).length, of: rows.length }
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

/** The CSV's file name: the same lower-case project name every other download starts with. */
export const basixFileName = (title: string): string => `${fileSafe(title)}-basix-checklist.csv`

/** The checklist as a CSV: item, what the plan or you say, what BASIX asks for, ready. */
export function basixCsv(plan: Plan, title: string, date: string): string {
  const a = basixOf(plan)
  const rows = checklistRows(basixFacts(plan), a)
  const lines = [
    [`BASIX checklist: ${title}`, date, '', ''],
    ['This does not calculate a BASIX score or issue a certificate: it gathers what the BASIX tool will ask for.', '', '', ''],
    ['Item', 'From the plan or you', 'What BASIX asks for', 'Ready'],
    ...rows.map(r => [r.item, r.value, r.why, a.done?.[r.id] ? 'yes' : 'no']),
    ...BASIX_LINKS.map(l => [l.label, l.url, l.note, '']),
  ]
  return lines.map(l => l.map(csvCell).join(',')).join('\n') + '\n'
}
