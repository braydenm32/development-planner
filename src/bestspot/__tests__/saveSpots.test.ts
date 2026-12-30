// Saving the best spots as design options, and taking them back with Undo: the open design never
// moves, and each saved option is the plan with the house at its spot.

import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, guessRoles } from '../../lib/survey'
import { garageFloor } from '../../plan/__tests__/fixtures'
import type { Plan } from '../../plan/model'
import type { OptionsRecord } from '../../options/model'
import type { SpotScore } from '../score'

// Synthetic data only: the tilted-plane test block and the test garage.
const survey = () => {
  const dxfText = planeSurvey()
  return { fileName: 'plane.dxf', dxfText, roles: guessRoles(analyzeLayers(parseDxf(dxfText))) }
}

async function load() {
  vi.resetModules()
  const session = await import('../../projects/session')
  const history = await import('../../projects/undoHistory')
  const options = await import('../../options/store')
  const best = await import('../store')
  const safety = await import('../../safety/store')
  const { usePlan } = await import('../../plan/store')
  await session.ensureProjects()
  const settle = async () => {
    await history.flushHistory()
    await session.projectActions.flush()
  }
  return { best, safety, st: () => usePlan.getState(), settle, actions: session.projectActions, rec: () => options.useOptions.getState().rec }
}

const spot = (e: number, n: number, rotation: number, floor: number): SpotScore => ({
  at: [0, 0],
  rotation,
  placement: { e, n, rotation, ffl: floor },
  floor,
  total: 80,
  parts: [],
  cut: 0,
  fill: 0,
  fails: 0,
})

describe('saving the best spots', () => {
  it('adds them as options named Best spot 1 to 3, leaves the open one as it was, and Undo takes them out', async () => {
    const app = await load()
    const { id } = await app.actions.create({ survey: survey(), plan: garageFloor() })
    const open = app.st().plan!
    const spots = [spot(1010, 1012, 0, 83), spot(1014, 1010, 90, 83.5), spot(1008, 1020, -15, 84)]
    const { ids, undo } = await app.best.saveSpots(open, spots.map((s, index) => ({ spot: s, index })))
    expect(ids).toHaveLength(3)
    expect(app.rec().items.map(i => i.name)).toEqual(['Version 1', 'Best spot 1', 'Best spot 2', 'Best spot 3'])
    // The design open now hasn't moved, and nothing is on its undo.
    expect(app.st().plan).toBe(open)
    expect(app.rec().current).toBe(app.rec().items[0].id)
    const saved = app.rec().items[2].plan as Plan
    expect(saved.placement).toMatchObject({ e: 1014, n: 1010, rotation: 90, ffl: 83.5 })
    expect(saved.walls).toEqual(open.walls)
    // Kept with the project.
    await app.settle()
    expect(((await app.actions.read(id))!.options as OptionsRecord).items).toHaveLength(4)
    // The toast offers Undo, as the returned function does.
    const toast = app.safety.useSafety.getState().toast
    expect(toast?.text).toMatch(/Saved 3 versions.*Design › Versions/)
    expect(toast?.undo).toBeTypeOf('function')
    await undo()
    expect(app.rec().items.map(i => i.name)).toEqual(['Version 1'])
    await app.settle()
    expect(((await app.actions.read(id))!.options as OptionsRecord).items).toHaveLength(1)
  })

  it('moving the house to a spot is one undoable step', async () => {
    const app = await load()
    await app.actions.create({ survey: survey(), plan: garageFloor() })
    const before = app.st().plan!
    app.best.moveToSpot(spot(1010, 1012, 90, 83), { origin: [1000, 1000], boundary: [] })
    expect(app.st().plan!.placement).toMatchObject({ e: 1010, n: 1012, rotation: 90, ffl: 83 })
    app.st().undo()
    expect(app.st().plan!.placement).toEqual(before.placement)
  })
})
