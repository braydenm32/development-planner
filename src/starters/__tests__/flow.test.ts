// What is asked and said when a starter goes on a block that has a house already: the question
// names the house properly, a retaining wall that was kept and now runs through the new house is
// named with a link that picks it, and a second house over the boundary says so. The example's block.

import 'fake-indexeddb/auto'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { openExample } from '../../example/open'
import { isRetaining } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { ensureProjects } from '../../projects/session'
import { useSafety } from '../../safety/store'
import { houseOverBoundary, wallsThroughHouse } from '../after'
import { startFromHouse } from '../flow'
import { starterById, starters } from '../houses'
import { placeStarter } from '../place'
import { currentSite } from '../../safety/flows'

const plan = () => usePlan.getState().plan!
const toast = () => useSafety.getState().toast!

/** Start from a house, answering the question; returns what was asked. */
async function start(id: string, answer: 'replace' | 'beside') {
  const done = startFromHouse(id)
  await vi.waitFor(() => expect(useSafety.getState().review).not.toBeNull())
  const { title } = useSafety.getState().review!
  useSafety.getState().review!.answer(answer)
  await done
  return title
}

beforeAll(async () => {
  vi.stubGlobal('location', { hash: '' })
  vi.stubGlobal('history', { state: null, pushState: () => {}, replaceState: () => {} })
  await ensureProjects()
})
beforeEach(async () => {
  vi.stubGlobal('location', { hash: '' })
  vi.stubGlobal('history', { state: null, pushState: () => {}, replaceState: () => {} })
  await openExample({ fresh: true })
  await vi.waitFor(() => expect(usePlan.getState().plan?.walls.length).toBeGreaterThan(5))
  useSafety.setState({ review: null, toast: null })
})

describe('starting from a house where there is one already', () => {
  it('asks about the house by what it is (roofs-interior-43)', async () => {
    expect(await start('split-3', 'replace')).toBe('Put this split-level house on your block?')
    expect(starters().map(s => s.noun)).toHaveLength(starters().length)
    for (const s of starters()) expect(s.noun, s.id).toMatch(/^[a-z][^.?]*(house|home|flat|garage)$/)
  })

  it('says a retaining wall that was kept runs through it, with a link that picks the wall (roofs-interior-26)', async () => {
    const wall = plan().walls.find(isRetaining)!
    await start('family-4', 'replace')
    expect(plan().walls.some(w => w.id === wall.id)).toBe(true)
    expect(toast().text).toContain('A retaining wall you kept runs through it.')
    expect(toast().link?.label).toBe('Pick the wall')
    toast().link!.go()
    expect(usePlan.getState().selection).toEqual({ type: 'wall', id: wall.id })
    expect(usePlan.getState().tool).toBe('select')
  })

  it('says nothing of a wall clear of the house', () => {
    const before = plan()
    const far = { ...before, walls: before.walls.map(w => (isRetaining(w) ? { ...w, a: [-3, 0] as [number, number], b: [-3, 12] as [number, number] } : w)) }
    const house = starterById('studio-1')!.plan
    expect(wallsThroughHouse(far, placeStarter(far, house, currentSite(), 'replace').plan)).toEqual([])
  })

  it('says a second house is over the boundary, and only then (roofs-interior-35)', async () => {
    const before = plan()
    await start('narrow-3', 'beside')
    expect(toast().text).toContain('It’s over the boundary: move it before you go on.')
    expect(houseOverBoundary(before, plan(), currentSite())).toBe(true)
    // The same house in the middle of the block is not.
    expect(houseOverBoundary(before, placeStarter(before, starterById('studio-1')!.plan, currentSite(), 'replace').plan, currentSite())).toBe(false)
  })
})
