// Undo's words match what was done (pre-publish audit, journey-34).

import { expect, it } from 'vitest'
import type { Plan, Wall } from '../../plan/model'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { namePlanStep } from '../undoSteps'

const wall = (id: string, a: [number, number], b: [number, number]): Wall => ({ id, level: garageFloor().levels[0].id, a, b, thickness: 0.2, kind: 'retaining' })
const step = (change: (p: Plan) => Plan) => {
  const a = garageFloor()
  return namePlanStep(a, change(a)).what
}

it('counts a retaining wall and its piece round the corner as one, as the message does', () => {
  const two = [wall('r1', [50, 0], [55, 0]), wall('r2', [55, 0], [55, 2]), wall('r3', [70, 0], [75, 0]), wall('r4', [75, 0], [75, 2])]
  expect(step(p => ({ ...p, walls: [...p.walls, ...two] }))).toBe('draw 2 retaining walls')
  expect(step(p => ({ ...p, walls: [...p.walls, ...two.slice(0, 2)] }))).toBe('draw retaining wall')
})

it('names the driveway and the street side', () => {
  const level = garageFloor().levels[0].id
  expect(step(p => ({ ...p, areas: [...p.areas, { id: 'd1', level, kind: 'driveway', polygon: [[0, 0], [3, 0], [3, 6]] } as unknown as Plan['areas'][number]] }))).toBe('add driveway')
  expect(step(p => ({ ...p, checks: { ...p.checks, frontEdge: 2 } as Plan['checks'] }))).toBe('change the street side')
})
