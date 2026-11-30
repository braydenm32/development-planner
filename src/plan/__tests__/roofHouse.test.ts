import { describe, expect, it } from 'vitest'
import { roofTheHouse } from '../roofHouse'
import { garageFloor } from './fixtures'

const D = { type: 'hip' as const, pitch: 22.5, overhang: 0.45 }

describe('Roof the house (U16)', () => {
  it('puts one roof over a one-room house', () => {
    const plan = garageFloor()
    expect(plan.roofs).toHaveLength(0)
    const out = roofTheHouse(plan, D)
    expect(out.roofs).toHaveLength(1)
    expect(out.roofs[0]).toMatchObject({ type: 'hip', pitch: 22.5 })
  })

  it('gives each building one roof however many rooms it has, and is a no-op once roofed', () => {
    const plan = garageFloor()
    const two = { ...plan, rooms: [...plan.rooms, ...plan.rooms.map(r => ({ ...r, id: `${r.id}-b` }))] }
    const out = roofTheHouse(two, D)
    expect(out.roofs).toHaveLength(1)
    expect(roofTheHouse(out, D)).toBe(out)
  })

  it('leaves a plan with no rooms as it is', () => {
    const plan = { ...garageFloor(), rooms: [] }
    expect(roofTheHouse(plan, D)).toBe(plan)
  })
})
