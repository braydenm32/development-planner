// Each level's rooms, outdoor areas and floor area, kept while the levels, walls, rooms and
// outdoor areas are the same: a change to anything else gives the same summaries back, and a
// change to one of them is worked out afresh, the same as for a copy of the plan. The example project.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { parseProjectFile } from '../../share/project'
import { levelSummaries } from '../keyNumbers'
import { earthworksOf, type Plan } from '../model'

const plan = parseProjectFile(exampleProjectText()).plan
/** The same plan drawn anew: nothing kept fits it, so it is worked out afresh. */
const copy = (p: Plan): Plan => structuredClone(p)

describe('level summaries, kept', () => {
  it('are the same for a change that leaves the levels, walls, rooms and areas alone', () => {
    const first = levelSummaries(plan)
    expect(first.length).toBeGreaterThan(0)
    const changes = [
      { ...plan, earthworks: { ...earthworksOf(plan), fillBatter: earthworksOf(plan).fillBatter + 1 } },
      { ...plan, placement: { ...plan.placement, ffl: plan.placement.ffl + 0.3 } },
      { ...plan, furniture: [] },
    ]
    for (const next of changes) expect(levelSummaries(next)).toBe(first)
    for (const next of changes) expect(levelSummaries(copy(next))).toEqual(first)
  })

  it('are worked out afresh when a room, a wall, a level or an area changes', () => {
    const first = levelSummaries(plan)
    const room = plan.rooms[0]
    for (const next of [
      { ...plan, rooms: plan.rooms.map(r => (r === room ? { ...r, name: 'Snug' } : r)) },
      { ...plan, walls: plan.walls.slice(1) },
      { ...plan, levels: plan.levels.map((l, i) => (i === 0 ? { ...l, name: 'Lower' } : l)) },
      { ...plan, areas: [] },
    ]) {
      const got = levelSummaries(next)
      expect(got).not.toBe(first)
      expect(got).toEqual(levelSummaries(copy(next)))
    }
  })
})
