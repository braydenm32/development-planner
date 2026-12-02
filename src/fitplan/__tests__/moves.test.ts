// The fit card's Move the house here, Save as options and Rotate 90° move the house as every other
// move does (src/plan/moveHouse.ts): the driveway keeps its street end, what touches the house goes
// with it, and what's out in the yard stays. Made-up 20 m by 40 m block and house.

import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { landOf, type LandPiece } from '../../landscape/model'
import { driveEndPoints } from '../../plan/driveway'
import { emptyPlan, toSite, type Area, type Opening, type Plan } from '../../plan/model'
import { addRoom, addWall } from '../../plan/ops'
import { usePlan } from '../../plan/store'
import { useSafety } from '../../safety/store'
import type { FitSpot } from '../spots'
import { flipFitted, moveToFitSpot, saveFitSpots, turnFitted } from '../store'

const saved: Plan[] = []
vi.mock('../../options/store', async importOriginal => ({
  ...(await importOriginal<typeof import('../../options/store')>()),
  addOptions: async (xs: { name: string; plan: Plan }[]) => {
    saved.push(...xs.map(x => x.plan))
    return xs.map((_, i) => `option-${i}`)
  },
}))

// The street along the south side; the survey origin at (1000, 2000).
const origin: Vec2 = [1000, 2000]
const boundary: Vec2[] = [
  [0, 0],
  [20, 0],
  [20, 40],
  [0, 40],
]
const site = { origin, boundary }
const L = 'level_ground'
const abs = (x: number, y: number): Vec2 => [1005 + x, 2010 + y]

/**
 * A 10 m by 8 m house 10 m back from the street (x 5..15, y 10..18 of the block) with a garage door
 * and a 4 m wide driveway to the street, a lawn out in the yard (x 2..12, y 30..35), a path from the
 * back wall and a fence on the west boundary.
 */
function house(): Plan {
  let plan = emptyPlan({ e: 1005, n: 2010, rotation: 0, ffl: 84 })
  const c: Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 8],
    [0, 8],
  ]
  for (let i = 0; i < 4; i++) plan = addWall(plan, L, c[i], c[(i + 1) % 4], { kind: 'external', thickness: 0.27 })
  plan = addRoom(plan, L, [5, 4], 'Garage')
  const door: Opening = { id: 'door', wall: plan.walls[0].id, kind: 'garage', offset: 4, width: 2.7, height: 2.1, sill: 0, flipHinge: false, flipSwing: false }
  const drive: Area = { id: 'drive', level: L, name: 'Driveway', kind: 'driveway', pts: [[2, -10], [6, -10], [6, 0], [2, 0]] }
  const lawn: Area = { id: 'lawn', level: L, name: 'Lawn', kind: 'garden', site: true, rl: 85, pts: [[-3, 20], [7, 20], [7, 25], [-3, 25]] }
  const path: LandPiece = { id: 'path', kind: 'path', pts: [abs(5, 8.3), abs(5, 14)], width: 1, paving: 'pavers' }
  const fence: LandPiece = { id: 'fence', kind: 'fence', pts: [abs(-5, 0), abs(-5, 30)], height: 1.8, type: 'colorbond' }
  return { ...plan, openings: [door], areas: [drive, lawn], landscape: [path, fence] }
}

const onSite = (plan: Plan, p: Vec2): Vec2 => toSite(p, plan.placement, origin)
const streetEnd = (plan: Plan) => driveEndPoints(plan, plan.areas.find(a => a.id === 'drive')!, origin, boundary)!.street
const lawnOnBlock = (plan: Plan) => plan.areas.find(a => a.id === 'lawn')!.pts.map(p => onSite(plan, p))
const piece = (plan: Plan, id: string) => landOf(plan).find(p => p.id === id)!
const close = (a: Vec2, b: Vec2) => {
  expect(a[0]).toBeCloseTo(b[0], 3)
  expect(a[1]).toBeCloseTo(b[1], 3)
}

/** A spot 3 m east and 6 m north of where the house is, as drawn. */
const spot: FitSpot = {
  flipped: false,
  spot: { at: [13, 20], rotation: 0, placement: { e: 1008, n: 2016, rotation: 0, ffl: 84 }, floor: 84, total: 80, parts: [], cut: 0, fill: 0, fails: 0 },
}

afterEach(() => {
  saved.length = 0
  useSafety.setState({ toast: null })
})

describe('the fit card moves the house as every other move does', () => {
  it('Move the house here: the driveway keeps its street end, the lawn stays, the path goes with the house', () => {
    const plan = house()
    usePlan.getState().load(plan)
    close(streetEnd(plan), [9, 0])
    moveToFitSpot(spot, site)
    const after = usePlan.getState().plan!
    expect(after.placement).toMatchObject({ e: 1008, n: 2016, rotation: 0 })
    // Before, the street end went to [12, 6] and the lawn to x 5..15, y 36..41, past the back boundary.
    close(streetEnd(after), [9, 0])
    lawnOnBlock(after).forEach((p, i) => close(p, lawnOnBlock(plan)[i]))
    piece(after, 'path').pts.forEach((q, i) => close(q, [piece(plan, 'path').pts[i][0] + 3, piece(plan, 'path').pts[i][1] + 6]))
    expect(piece(after, 'fence')).toEqual(piece(plan, 'fence'))
    // One undo step.
    usePlan.getState().undo()
    expect(usePlan.getState().plan).toBe(plan)
  })

  it('Save as options saves the house moved the same way', async () => {
    const plan = house()
    await saveFitSpots(plan, [spot], site)
    expect(saved).toHaveLength(1)
    close(streetEnd(saved[0]), [9, 0])
    lawnOnBlock(saved[0]).forEach((p, i) => close(p, lawnOnBlock(plan)[i]))
  })

  it('Rotate 90° leaves a driveway that would run through the house where it was, and says so', () => {
    const plan = house()
    usePlan.getState().load(plan)
    const before = plan.areas[0].pts.map(p => onSite(plan, p))
    turnFitted(site)
    const after = usePlan.getState().plan!
    expect(after.placement.rotation).toBe(-90)
    // Before, it swung round with the house to x -4..6, y 13..17, off the block behind it.
    after.areas[0].pts.map(p => onSite(after, p)).forEach((p, i) => close(p, before[i]))
    expect(useSafety.getState().toast?.text).toMatch(/^Driveway stayed where it was: it would run through the house/)
    lawnOnBlock(after).forEach((p, i) => close(p, lawnOnBlock(plan)[i]))
  })
})

describe('the Undo on the fit card’s Flip and Rotate 90° messages', () => {
  /** A house with no driveway, so a turn has nothing to leave behind. */
  const bare = () => ({ ...house(), areas: [] })
  const later = () => usePlan.getState().commit(p => ({ ...p, rooms: p.rooms.map(r => ({ ...r, at: [r.at[0] + 1, r.at[1]] as Vec2 })) }))

  for (const [name, act, text] of [
    ['Flip', () => flipFitted(), /^Flipped the house/],
    ['Rotate 90°', () => turnFitted(site), /^Turned the house/],
  ] as const) {
    it(`${name}: undoes it while it is the last change`, () => {
      const plan = bare()
      usePlan.getState().load(plan)
      act()
      const toast = useSafety.getState().toast!
      expect(toast.text).toMatch(text)
      toast.undo!()
      expect(usePlan.getState().plan).toBe(plan)
    })

    it(`${name}: goes once something else changes the plan, so it never undoes that`, () => {
      usePlan.getState().load(bare())
      act()
      const toast = useSafety.getState().toast!
      later()
      const edited = usePlan.getState().plan
      // Before, the toast stayed, and its Undo took the later edit back and left the house turned.
      expect(useSafety.getState().toast).toBeNull()
      toast.undo!()
      expect(usePlan.getState().plan).toBe(edited)
    })
  }
})
