// The brush's level and size: a new project starts from its own house's pad, and [ undoes ].

import { beforeEach, describe, expect, it } from 'vitest'
import { emptyPlan } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { setBrushLevel, setBrushRadius, stepBrushRadius, useBrush } from '../store'

const plan = (ffl: number) => emptyPlan({ e: 1000, n: 2000, rotation: 0, ffl })

describe('the grading brush', () => {
  beforeEach(() => {
    useBrush.setState({ on: false, rl: null, picking: false })
    usePlan.getState().load(plan(80))
  })

  it('forgets its level when another project opens, and keeps it through edits and Undo', () => {
    setBrushLevel(79.5)
    usePlan.getState().commit(p => ({ ...p, placement: { ...p.placement, ffl: 80.1 } }))
    expect(useBrush.getState().rl).toBe(79.5)
    usePlan.getState().undo()
    expect(useBrush.getState().rl).toBe(79.5)
    usePlan.getState().load(plan(20))
    expect(useBrush.getState().rl).toBeNull()
  })

  it('starts from the new house’s pad when it’s in hand', () => {
    setBrushLevel(79.5)
    useBrush.setState({ on: true })
    usePlan.getState().load(plan(20))
    const rl = useBrush.getState().rl!
    expect(Math.abs(rl - 20)).toBeLessThan(1)
  })

  it('comes back to its size', () => {
    setBrushRadius(1.5)
    stepBrushRadius(1)
    expect(useBrush.getState().radius).toBe(1.75)
    stepBrushRadius(1)
    stepBrushRadius(-1)
    stepBrushRadius(-1)
    expect(useBrush.getState().radius).toBe(1.5)
  })
})
