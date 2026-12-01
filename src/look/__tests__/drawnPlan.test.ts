// The 3D view keeps the house it has built for a change that doesn't show in 3D (src/look/drawnPlan.ts).

import { describe, expect, it } from 'vitest'
import { emptyPlan } from '../../plan/model'
import { drawsTheSame, NOT_DRAWN_IN_3D } from '../drawnPlan'

const plan = () => emptyPlan({ x: 0, y: 0, rotation: 0 } as never)

describe('what the 3D view draws of a plan', () => {
  it('is the same after a change to the street side, a check, a note or the name', () => {
    const a = plan()
    expect(drawsTheSame(a, { ...a, checks: { ...a.checks, frontEdge: 2 } as never })).toBe(true)
    expect(drawsTheSame(a, { ...a, name: 'Renamed' })).toBe(true)
    expect(drawsTheSame(a, { ...a, notes: [{ id: 'n1' } as never] })).toBe(true)
    for (const k of NOT_DRAWN_IN_3D) expect(drawsTheSame(a, { ...a, [k]: {} }), k).toBe(true)
  })

  it('changes with the walls, the levels, the roofs, the finishes, the garden and the placement', () => {
    const a = plan()
    expect(drawsTheSame(a, { ...a, walls: [...a.walls] })).toBe(false)
    expect(drawsTheSame(a, { ...a, levels: a.levels.map(l => ({ ...l })) })).toBe(false)
    expect(drawsTheSame(a, { ...a, roofs: [] })).toBe(false)
    expect(drawsTheSame(a, { ...a, finishes: {} as never })).toBe(false)
    expect(drawsTheSame(a, { ...a, landscape: [] })).toBe(false)
    expect(drawsTheSame(a, { ...a, placement: { ...a.placement } })).toBe(false)
    expect(drawsTheSame(a, { ...a, earthworks: {} as never })).toBe(false)
  })
})
