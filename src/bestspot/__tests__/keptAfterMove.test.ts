// The best spots stay after Move the house here, or a move from the Place panel: a move rewrites
// the driveway, the landscaping, where the areas it leaves on the block are in the house's frame,
// and the tops of the ones it takes along, none of which changes what a search is for. A change to
// the house or its areas still puts them out of date. Made-up block and house only.

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { LandPiece } from '../../landscape/model'
import { emptyPlan, type Area, type Opening, type Placement, type Plan } from '../../plan/model'
import { moveHouse } from '../../plan/moveHouse'
import { addRoom, addWall } from '../../plan/ops'
import type { SearchResult } from '../search'
import { freshResult, spotKey } from '../store'

// A made-up 20 m by 40 m block, the street along its south side; its survey origin at (1000, 2000).
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]
const site = { origin: [1000, 2000] as Vec2, boundary: rect(0, 0, 20, 40) }
const L = 'level_ground'
const area = (id: string, pts: Vec2[], extra: Partial<Area> = {}): Area => ({ id, level: L, name: id, kind: 'slab', pts, ...extra })

/** A 10 m by 8 m garage 10 m back from the street, a driveway from its door to the street, and these areas and landscaping. */
function house(areas: Area[], landscape: LandPiece[]): Plan {
  let plan = emptyPlan({ e: 1005, n: 2010, rotation: 0, ffl: 84 })
  const c = rect(0, 0, 10, 8)
  for (let i = 0; i < 4; i++) plan = addWall(plan, L, c[i], c[(i + 1) % 4], { kind: 'external', thickness: 0.27 })
  plan = addRoom(plan, L, [5, 4], 'Garage')
  const door: Opening = { id: 'door', wall: plan.walls[0].id, kind: 'garage', offset: 4, width: 2.7, height: 2.1, sill: 0, flipHinge: false, flipSwing: false }
  return { ...plan, openings: [door], areas: [area('drive', rect(2, -10, 6, 0), { name: 'Driveway', kind: 'driveway' }), ...areas], landscape }
}

// A patio slab against the east wall at its own level (it goes with the house), a levelled lawn
// out the back touching nothing (it stays), and a path from the patio.
const patio = area('patio', rect(10, 2, 14, 6), { rl: 83.85 })
const lawn = area('lawn', rect(2, 22, 8, 26), { kind: 'garden', site: true, rl: 85.2 })
const path: LandPiece = { id: 'path', kind: 'path', pts: [[1019, 2014], [1019, 2020]], width: 1, paving: 'pavers' }
const plan = house([patio, lawn], [path])

const result = { top: [], heat: { step: 1, cells: [], min: 0, max: 0 }, tried: 1, fitted: 0, turns: 1, stopped: false } as unknown as SearchResult
/** The store just after a search of `p`. */
const searched = (p: Plan) => ({ result, key: spotKey(p, site) })
const byId = (p: Plan, id: string) => p.areas.find(a => a.id === id)!

describe('the best spots after the house moves', () => {
  it('stay after Move the house here: the driveway stretched, the lawn left on the block, the patio’s level with the floor', () => {
    // A spot further back and turned, its floor 1.05 m higher, as Best spot moves it.
    const to: Placement = { e: 1006.37, n: 2013.12, rotation: 7.3, ffl: 85.05 }
    const moved = moveHouse(plan, to, site).plan
    // What the move rewrote.
    expect(byId(moved, 'drive').pts).not.toEqual(byId(plan, 'drive').pts)
    expect(byId(moved, 'lawn').pts).not.toEqual(lawn.pts)
    expect(byId(moved, 'patio').rl).toBeCloseTo(84.9, 9)
    expect(moved.landscape).not.toEqual(plan.landscape)
    expect(freshResult(searched(plan), moved, site)).toBe(result)
  })

  it('stay after moves from the Place panel, with or without a floor change', () => {
    const moves: Placement[] = [
      { ...plan.placement, e: 1003.5 },
      { ...plan.placement, n: 2011.25, rotation: -12.4 },
      { e: 1004.81, n: 2009.67, rotation: 33.3, ffl: 83.4 },
    ]
    for (const to of moves) expect(freshResult(searched(plan), moveHouse(plan, to, site).plan, site), JSON.stringify(to)).toBe(result)
  })

  it('go when the house or its areas change, as before', () => {
    const was = searched(plan)
    const lawnMoved = { ...plan, areas: plan.areas.map(a => (a.id === 'lawn' ? { ...a, pts: a.pts.map(([x, y]) => [x + 0.5, y] as Vec2) } : a)) }
    const patioLower = { ...plan, areas: plan.areas.map(a => (a.id === 'patio' ? { ...a, rl: 83.7 } : a)) }
    const slabAdded = { ...plan, areas: [...plan.areas, area('shed', rect(14, 30, 18, 34), { rl: 86 })] }
    const roomAdded = addRoom(plan, L, [2, 2], 'Store')
    for (const p of [lawnMoved, patioLower, slabAdded, roomAdded]) expect(freshResult(was, p, site)).toBeNull()
  })

  it('stay after one move and then another, the driveway following each time', () => {
    const one = moveHouse(plan, { e: 1006.37, n: 2013.12, rotation: 7.3, ffl: 85.05 }, site).plan
    const two = moveHouse(one, { e: 1004.1, n: 2011.4, rotation: -4, ffl: 84.2 }, site).plan
    expect(freshResult(searched(plan), two, site)).toBe(result)
  })

  it('go when the driveway changes: its cut and fill and its checks are in each spot’s figures', () => {
    const was = searched(plan)
    const wider = { ...plan, areas: plan.areas.map(a => (a.id === 'drive' ? { ...a, pts: rect(1.5, -10, 6, 0) } : a)) }
    const levelled = { ...plan, areas: plan.areas.map(a => (a.id === 'drive' ? { ...a, drive: { street: { rl: 83.2, from: 'typed' as const } } } : a)) }
    const none = { ...plan, areas: plan.areas.filter(a => a.id !== 'drive') }
    for (const p of [wider, levelled, none]) expect(freshResult(was, p, site)).toBeNull()
  })
})
