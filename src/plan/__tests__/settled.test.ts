// The plan the slow working-out reads (src/plan/settled.ts): the plan itself, but during a drag
// the plan as it last rested, so a drag doesn't work everything out again on every pointer move.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizePlan } from '../model'
import { markPointer, STILL_CAP_MS, STILL_MS } from '../../pointer/still'
import { setCalcMode } from '../../speed/mode'
import { catchUpNow, SETTLE_MS, settledPlanNow, useRested } from '../settled'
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

  it('stays as it was while a drag moves, and catches up when the pointer rests a metre or more on', () => {
    const before = usePlan.getState().plan
    usePlan.getState().beginGesture()
    moved(0.6)
    expect(usePlan.getState().plan).not.toBe(before)
    expect(settledPlanNow()).toBe(before)
    // Under a metre: a rest doesn't work it all out again.
    vi.advanceTimersByTime(SETTLE_MS * 2)
    expect(settledPlanNow()).toBe(before)
    // Still moving: each move puts the catch-up off.
    moved(0.6)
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

  // Design › More › Speed: when the numbers follow (src/speed/mode.ts).
  describe('with the numbers set to follow at another time', () => {
    afterEach(() => {
      markPointer(false)
      setCalcMode('pause')
    })

    it('Only when I ask: nothing catches up until asked, however long the pointer rests', () => {
      setCalcMode('ask')
      const before = usePlan.getState().plan
      usePlan.getState().commit(p => ({ ...p, name: 'A wall placed' }))
      usePlan.getState().commit(p => ({ ...p, name: 'And another' }))
      vi.advanceTimersByTime(STILL_CAP_MS * 3)
      expect(settledPlanNow()).toBe(before)
      expect(useRested.getState().behind).toBe(true)
      // A drag is the same.
      usePlan.getState().beginGesture()
      moved(0.1)
      vi.advanceTimersByTime(SETTLE_MS * 4)
      usePlan.getState().endGesture()
      expect(settledPlanNow()).toBe(before)
      catchUpNow()
      expect(settledPlanNow()).toBe(usePlan.getState().plan)
      expect(useRested.getState().behind).toBe(false)
    })

    it('Only when I ask: another project still shows at once, and Undo back to the numbers’ plan needs no asking', () => {
      setCalcMode('ask')
      const before = usePlan.getState().plan
      usePlan.getState().commit(p => ({ ...p, name: 'Changed' }))
      expect(settledPlanNow()).toBe(before)
      usePlan.getState().undo()
      expect(useRested.getState().behind).toBe(false)
      expect(settledPlanNow()).toBe(usePlan.getState().plan)
      usePlan.getState().commit(p => ({ ...p, name: 'Changed again' }))
      usePlan.getState().load(normalizePlan({ ...garageFloor(), name: 'Another project' }))
      expect(settledPlanNow()?.name).toBe('Another project')
    })

    it('Only when I ask: going back to the usual setting catches up', () => {
      setCalcMode('ask')
      usePlan.getState().commit(p => ({ ...p, name: 'Changed' }))
      expect(settledPlanNow()?.name).not.toBe('Changed')
      setCalcMode('pause')
      expect(settledPlanNow()?.name).toBe('Changed')
    })

    it('Live: a change shows at once with the pointer on the move, and a drag follows each metre', () => {
      setCalcMode('live')
      markPointer()
      usePlan.getState().commit(p => ({ ...p, name: 'A wall placed' }))
      expect(settledPlanNow()).toBe(usePlan.getState().plan)
      usePlan.getState().beginGesture()
      // Each metre the drag carries a wall, not every step of it (DRAG_STEP).
      const was = useRested.getState().plan
      moved(0.4)
      vi.advanceTimersByTime(1)
      expect(useRested.getState().plan).toBe(was)
      moved(0.7)
      vi.advanceTimersByTime(1)
      expect(useRested.getState().plan).toBe(usePlan.getState().plan)
    })
  })
})
