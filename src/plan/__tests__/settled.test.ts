// The plan the slow working-out reads (src/plan/settled.ts): the plan itself, but during a drag
// the plan as it last rested, so a drag doesn't work everything out again on every pointer move.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizePlan } from '../model'
import { markPointer, STILL_CAP_MS, STILL_MS } from '../../pointer/still'
import { SETTLE_MS, settledPlanNow } from '../settled'
import { usePlan } from '../store'
import { garageFloor } from './fixtures'

const moved = (dx: number) => usePlan.getState().preview(p => ({ ...p, walls: p.walls.map((w, i) => (i === 0 ? { ...w, a: [w.a[0] + dx, w.a[1]] as [number, number] } : w)) }))

describe('the settled plan', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    usePlan.getState().load(normalizePlan(garageFloor()))
  })
  afterEach(() => {
    usePlan.getState().endGesture()
    vi.useRealTimers()
  })

  it('is the plan itself when nothing is being dragged', () => {
    expect(settledPlanNow()).toBe(usePlan.getState().plan)
    usePlan.getState().commit(p => ({ ...p, name: 'Changed' }))
    expect(settledPlanNow()).toBe(usePlan.getState().plan)
    expect(settledPlanNow()?.name).toBe('Changed')
  })

  it('stays as it was while a drag moves, and catches up when the pointer rests', () => {
    const before = usePlan.getState().plan
    usePlan.getState().beginGesture()
    moved(0.1)
    expect(usePlan.getState().plan).not.toBe(before)
    expect(settledPlanNow()).toBe(before)
    // Still moving: each move puts the catch-up off.
    vi.advanceTimersByTime(SETTLE_MS - 10)
    moved(0.1)
    vi.advanceTimersByTime(SETTLE_MS - 10)
    expect(settledPlanNow()).toBe(before)
    // Resting: it catches up, mid-drag.
    vi.advanceTimersByTime(20)
    expect(settledPlanNow()).toBe(usePlan.getState().plan)
  })

  it('is the plan again the moment the drag ends', () => {
    usePlan.getState().beginGesture()
    moved(0.2)
    usePlan.getState().endGesture()
    expect(settledPlanNow()).toBe(usePlan.getState().plan)
    // And nothing is left waiting to change it later.
    const now = settledPlanNow()
    vi.advanceTimersByTime(SETTLE_MS * 2)
    expect(settledPlanNow()).toBe(now)
  })
})

describe('a change made with the pointer on the move', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    markPointer(false)
    usePlan.getState().load(normalizePlan(garageFloor()))
  })
  afterEach(() => {
    markPointer(false)
    vi.useRealTimers()
  })

  it('waits for the pointer to rest before the numbers catch up', () => {
    const before = usePlan.getState().plan
    markPointer()
    usePlan.getState().commit(p => ({ ...p, name: 'A wall placed' }))
    expect(settledPlanNow()).toBe(before)
    vi.advanceTimersByTime(STILL_MS + 5)
    expect(settledPlanNow()).toBe(usePlan.getState().plan)
    expect(settledPlanNow()?.name).toBe('A wall placed')
  })

  it('keeps waiting while the pointer keeps moving, but not for ever', () => {
    const before = usePlan.getState().plan
    markPointer()
    usePlan.getState().commit(p => ({ ...p, name: 'A wall placed' }))
    for (let t = 0; t < STILL_CAP_MS - 200; t += 50) {
      vi.advanceTimersByTime(50)
      markPointer()
      expect(settledPlanNow()).toBe(before)
    }
    for (let t = 0; t < 400; t += 50) {
      vi.advanceTimersByTime(50)
      markPointer()
    }
    expect(settledPlanNow()).toBe(usePlan.getState().plan)
  })

  it('undo is the same, and another project never waits', () => {
    usePlan.getState().commit(p => ({ ...p, name: 'Changed' }))
    const changed = usePlan.getState().plan
    markPointer()
    usePlan.getState().undo()
    expect(settledPlanNow()).toBe(changed)
    vi.advanceTimersByTime(STILL_MS + 5)
    expect(settledPlanNow()).toBe(usePlan.getState().plan)
    markPointer()
    usePlan.getState().load(normalizePlan({ ...garageFloor(), name: 'Another project' }))
    expect(settledPlanNow()?.name).toBe('Another project')
  })
})
