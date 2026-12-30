// No retaining wall across the front of a garage that's still waiting for its driveway: with the
// walls added first and the driveway drawn after, the car used to run into the wall.

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { doorFronts } from '../../plan/driveway'
import { fromSite, type Plan } from '../../plan/model'
import { withEdge } from '../../plan/edges'
import { impliedWalls } from '../implied'
import { levelledThings } from '../things'
import { planWallSuggestions } from '../walls'
import type { WallSuggestion } from '../suggest'
import { boxHouse, driveFor, earthOf, survey } from './boxOnSample'

/** The stretches of the walls in front of the door (house frame): within its width and 5 m out. */
const across = (plan: Plan, door: number, list: WallSuggestion[]) =>
  list
    .flatMap(s => s.path.slice(1).map((b, i): [Vec2, Vec2] => [fromSite(s.path[i], plan.placement, survey.origin), fromSite(b, plan.placement, survey.origin)]))
    .filter(([a, b]) => {
      const ends = [Math.min(a[0], b[0]), Math.max(a[0], b[0])]
      return Math.max(a[1], b[1]) < 0 && Math.min(a[1], b[1]) > -5 && Math.min(ends[1], door + 2.4) - Math.max(ends[0], door - 2.4) > 0.05
    })

describe('the ground in front of a garage door', () => {
  it('has no suggested wall across it while there’s no driveway', () => {
    for (const x of [3, 4, 6]) {
      const plan = boxHouse(x, 10, { door: 3 })
      const list = planWallSuggestions(plan, survey, earthOf(plan))
      expect(list.length, `${x} m in`).toBeGreaterThan(0)
      expect(across(plan, 3, list), `${x} m in`).toEqual([])
    }
  })

  it('has no needed wall across it either, where the edges are set to walls', () => {
    const open = boxHouse(4, 10, { door: 3 })
    const pad = levelledThings(open, earthOf(open)).find(t => t.kind === 'pad')!
    const plan = withEdge(open, pad.id, 'walls')
    const list = impliedWalls(survey, earthOf(plan))
    expect(list.length).toBeGreaterThan(0)
    expect(across(plan, 3, list)).toEqual([])
  })

  it('is the driveway’s to say once there is one, and moves no earth', () => {
    const plan = boxHouse(4, 10, { door: 3 })
    expect(doorFronts(plan, survey.origin)).toHaveLength(1)
    const [front] = doorFronts(plan, survey.origin)
    // The door's width, 5.5 m out from the south wall.
    expect(front.map(p => fromSite(p, plan.placement, survey.origin).map(v => +v.toFixed(6)))).toEqual([[0.6, 0], [5.4, 0], [5.4, -5.5], [0.6, -5.5]])
    expect(doorFronts({ ...plan, areas: [driveFor(3, 10)] }, survey.origin)).toEqual([])
    const noDoor = { ...plan, openings: [] }
    expect(earthOf(plan).result.cut).toBe(earthOf(noDoor).result.cut)
  })
})
