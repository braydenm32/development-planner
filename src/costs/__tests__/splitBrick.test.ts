// Double brick on a split-level house: the wall between the levels is inside the house, so it isn't
// priced as brick. It keeps its frame and its board, instead of being priced as nothing.
// A single-level house has no such wall, and its price is as it always was.

import { describe, expect, it } from 'vitest'
import type { Plan, Wall } from '../../plan/model'
import { emptyPlan, normalizePlan } from '../../plan/model'
import { designQuantities } from '../../plan/quantities'
import { boardAreas } from '../buildup/linings'
import { P } from '../buildup/frame'
import { estimate } from '../estimate'
import { emptyCosts } from '../model'
import { takeoffsFor } from '../takeoff'
import type { FrameTakeoff } from '../takeoff/frame'
import type { LiningsTakeoff } from '../takeoff/linings'

const t = 0.27
const box = (level: string, x0: number, x1: number): Wall[] => {
  const c: [number, number][] = [[x0, 0], [x1, 0], [x1, 8], [x0, 8]]
  return c.map((a, i) => ({ id: `${level}-${i}`, level, a, b: c[(i + 1) % 4], thickness: t, kind: 'external' }) as Wall)
}
/** Two 8 m deep halves side by side, meeting on one line, the second `up` metres higher. */
const split = (up: number): Plan => {
  const base = emptyPlan({ e: 0, n: 0, rotation: 0, ffl: 100 })
  return normalizePlan({
    ...base,
    levels: [
      { id: 'low', name: 'Lower', elevation: 0, height: 2.7 },
      { id: 'high', name: 'Upper', elevation: up, height: 2.7 },
    ],
    walls: [...box('low', 0, 6), ...box('high', 6, 12)],
    rooms: [
      { id: 'a', level: 'low', name: 'Living', at: [3, 4] },
      { id: 'b', level: 'high', name: 'Bedroom', at: [9, 4] },
    ],
  } as unknown as Plan)
}
const single = (): Plan => ({ ...split(1), levels: [split(1).levels[0]], walls: box('low', 0, 6), rooms: [split(1).rooms[0]] })
const quantities = (p: Plan) => {
  const q = designQuantities(p, null, [])
  const t = takeoffsFor(p, q)
  return { ...q, takeoff: { ...t, frame: t.frame as FrameTakeoff, linings: t.linings as LiningsTakeoff } }
}
const costs = (walls: string) => ({ ...emptyCosts(), choices: { ...emptyCosts().choices, walls } })
const qty = (p: Plan, walls: string, line: string, price: string) =>
  (estimate(quantities(p), costs(walls)).lines.find(l => l.id === line)?.parts ?? []).filter(c => c.priceId === price).reduce((s, c) => s + c.qty, 0)

describe('double brick on split levels', () => {
  it('counts the framed wall between the levels, 8 m of it, as far up as the other level covers it', () => {
    // Up 1 m: the low part's wall is covered to its ceiling (2.7 m), the high part's up to the low ceiling (1.7 m).
    expect(quantities(split(1)).walls.between).toBeCloseTo(8 * (2.7 + 1.7), 1)
  })

  it('frames and boards it, and leaves the brick to the rest', () => {
    const q = quantities(split(1))
    const between = q.walls.between!
    expect(qty(split(1), 'double-brick', 'frame', P.wallFrames.id)).toBeCloseTo(q.takeoff.frame.walls.inside + between, 6)
    const lin = q.takeoff.linings
    const board = boardAreas(costs('double-brick') as never, lin)
    expect(board.masonryShare).toBeCloseTo(q.walls.net / (q.walls.net + between), 9)
    expect(board.masonryShare).toBeLessThan(1)
    expect(estimate(q, costs('double-brick')).total).toBeGreaterThan(0)
  })

  it('changes nothing for brick veneer, or on a single level', () => {
    const q = quantities(split(1))
    const strip = { ...q, walls: { ...q.walls, between: undefined } }
    expect(estimate(q, costs('brick')).total).toBe(estimate(strip as typeof q, costs('brick')).total)
    const one = quantities(single())
    expect(one.walls.between).toBeUndefined()
    expect(one.takeoff.frame.walls.between).toBeUndefined()
    expect(one.takeoff.linings.between).toBeUndefined()
    expect(qty(single(), 'double-brick', 'frame', P.wallFrames.id)).toBe(one.takeoff.frame.walls.inside)
  })
})
