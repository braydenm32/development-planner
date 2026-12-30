// The library's fixtures and outdoor pieces as the rest of the app reads them: what a rainwater
// tank holds (for Review › Stormwater and BASIX), whether an outdoor unit is outside the house, and
// what the estimate counts (tanks, hot water, air conditioners, alfrescos and pergolas). The pieces
// themselves are in ./furnitureCatalog.ts.

import { pointInPolygon } from '../lib/geom'
import { catalogItem, optionsOf, TANK_FULL } from './furnitureCatalog'
import { buildingOutline, planarFaces } from './geometry'
import { houseWalls, type Furniture, type Plan } from './model'

/** Whether a piece is a rainwater tank (round or slimline). */
export const isTank = (kind: string) => catalogItem(kind)?.family === 'tank'

/** Pieces that only go outside: a pool, a rainwater tank, a pergola or an alfresco roof. They are placed in the yard, never offered for a room. */
export const goesInYard = (kind: string) => isTank(kind) || kind === 'pool' || kind === 'pergola' || kind === 'alfresco'

/** The share of a tank's outside size that holds water. */
const fullShare = (kind: string) => (kind === 'tank-slimline' ? TANK_FULL.slimline : TANK_FULL.round)

/** Its footprint's area: a round tank's circle (or ellipse), a slimline's box (m²). */
const tankFloor = (f: Pick<Furniture, 'kind' | 'width' | 'depth'>) => (f.kind === 'tank-slimline' ? f.width * f.depth : (Math.PI * f.width * f.depth) / 4)

/** What a tank holds from its size, to the nearest 100 L, as a tank is sold. */
export function tankLitres(f: Pick<Furniture, 'kind' | 'width' | 'depth' | 'height'>): number {
  if (!isTank(f.kind)) return 0
  return Math.round((tankFloor(f) * f.height * fullShare(f.kind) * 1000) / 100) * 100
}

/** The height a tank this wide and deep is to hold `litres` (m). */
export const tankHeightFor = (f: Pick<Furniture, 'kind' | 'width' | 'depth'>, litres: number) => litres / 1000 / (tankFloor(f) * fullShare(f.kind))

/** The plan's rainwater tanks, every level, and what they hold together. */
export function planTanks(plan: Pick<Plan, 'furniture'>): { count: number; litres: number; ids: string[] } {
  const tanks = plan.furniture.filter(f => isTank(f.kind))
  return { count: tanks.length, litres: tanks.reduce((t, f) => t + tankLitres(f), 0), ids: tanks.map(f => f.id) }
}

/** What the plan's tanks say in a few words: "a 5,000 L tank", "2 tanks, 8,000 L together". */
export const tanksText = (t: { count: number; litres: number }) => (t.count === 1 ? `a ${t.litres.toLocaleString()} L tank` : `${t.count} tanks, ${t.litres.toLocaleString()} L together`)

/** Whether a piece's middle is inside the house's walls on its own level. */
export function insideHouse(plan: Plan, f: Pick<Furniture, 'level' | 'at'>): boolean {
  const outlines = buildingOutline(planarFaces(houseWalls(plan.walls.filter(w => w.level === f.level)))).outlines
  return outlines.some(r => pointInPolygon(f.at[0], f.at[1], r))
}

/** The kind of hot water the plan draws, when it draws one: the BASIX answer it stands for. */
export function planHotWater(plan: Pick<Plan, 'furniture'>): 'heat-pump' | 'electric-storage' | null {
  if (plan.furniture.some(f => f.kind === 'hwu-heat-pump')) return 'heat-pump'
  if (plan.furniture.some(f => f.kind === 'hwu-storage')) return 'electric-storage'
  return null
}

/** Pieces of a kind counted for the estimate, with their ids to point out on the plan. */
export interface PiecesCounted {
  count: number
  /** Their plan area together (m²), where a rate is per m². */
  area: number
  ids: string[]
}

/** What the estimate prices from the library (src/costs/estimate.ts). */
export interface LibraryQuantities {
  tanks: PiecesCounted & { litres: number }
  heatPumps: PiecesCounted
  airCon: PiecesCounted
  alfresco: PiecesCounted & { lined: PiecesCounted }
  pergola: PiecesCounted & { clear: PiecesCounted }
}

const none = (): PiecesCounted => ({ count: 0, area: 0, ids: [] })

/** Counts the library's priced pieces. Kitchens, bathrooms and laundries are priced by the room, so their pieces aren't. */
export function libraryQuantities(plan: Pick<Plan, 'furniture'>): LibraryQuantities {
  const q: LibraryQuantities = { tanks: { ...none(), litres: 0 }, heatPumps: none(), airCon: none(), alfresco: { ...none(), lined: none() }, pergola: { ...none(), clear: none() } }
  const add = (c: PiecesCounted, f: Furniture) => {
    c.count++
    c.area += f.width * f.depth
    c.ids.push(f.id)
  }
  for (const f of plan.furniture) {
    const o = optionsOf(catalogItem(f.kind), f.opts)
    if (isTank(f.kind)) {
      add(q.tanks, f)
      q.tanks.litres += tankLitres(f)
    } else if (f.kind === 'hwu-heat-pump') add(q.heatPumps, f)
    else if (f.kind === 'ac-outdoor') add(q.airCon, f)
    else if (f.kind === 'alfresco') {
      add(q.alfresco, f)
      if (o.ceiling === true) add(q.alfresco.lined, f)
    } else if (f.kind === 'pergola') {
      add(q.pergola, f)
      if (o.cover === 'clear') add(q.pergola.clear, f)
    }
  }
  return q
}
