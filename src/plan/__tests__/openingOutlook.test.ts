// A window or glass door that can't see out: another level built against its wall (split levels
// share the wall where they meet), or the ground banked up outside it. Uses the made-up split
// level in fixtures.ts: a lower wing (y 0..6) with a middle wing 1.2 m up beside it (y 6..12).

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { normalizePlan, type Opening, type Plan } from '../model'
import { blindOpenings, openingOutlook } from '../openingOutlook'
import { splitLevels } from './fixtures'

const plan = (): Plan => normalizePlan(splitLevels())
const window = (wall: string, patch: Partial<Opening> = {}): Opening => ({ id: 'w', wall, kind: 'window', offset: 4, width: 1.2, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false, ...patch })

// low_2 runs (8,6) to (0,6): the lower wing's north wall, which the middle wing is built against.
const shared = 'low_2'
// low_0 runs (0,0) to (8,0): the lower wing's south wall, open air outside.
const open = 'low_0'

describe('a window that can’t see out', () => {
  it('is flagged in a wall another level is built against, and says which', () => {
    const v = openingOutlook(plan(), window(shared))
    expect(v?.why).toBe('level')
    expect(v?.level).toBe('level_mid')
    expect(v?.text).toBe(
      'Middle level is built against the other side of this wall (its floor is at RL 83.20), so this window would look into that level, not outside. Move it to a wall with open air outside, or use a skylight.',
    )
  })

  it('is left alone in a wall with open air outside', () => {
    expect(openingOutlook(plan(), window(open))).toBeNull()
  })

  it('names a level stacked over the one next door, when that is what the window would look into', () => {
    // The middle wing's south wall: the lower wing is beside it below, and the top level over that, from RL 85.00.
    const p = plan()
    const midSouth = p.walls.find(w => w.level === 'level_mid' && w.a[1] === 6 && w.b[1] === 6)!
    expect(openingOutlook(p, window(midSouth.id, { sill: 1.6, height: 1 }))?.level).toBe('level_top')
  })

  it('counts a glass door, but not a solid door or a plain opening', () => {
    expect(openingOutlook(plan(), window(shared, { kind: 'door', sill: 0, height: 2.1, style: 'sliding' }))?.why).toBe('level')
    expect(openingOutlook(plan(), window(shared, { kind: 'door', sill: 0, height: 2.1 }))).toBeNull()
    expect(openingOutlook(plan(), window(shared, { kind: 'opening', sill: 0, height: 2.1 }))).toBeNull()
  })

  it('is flagged where the ground outside comes up over its sill', () => {
    // The ground 1.5 m above the lower floor everywhere south of the house, below it elsewhere.
    const floor = 82
    const at = (p: Vec2) => (p[1] < 0 ? floor + 1.5 : floor - 0.3)
    const v = openingOutlook(plan(), window(open), { at })
    expect(v?.why).toBe('ground')
    expect(v?.text).toBe('The ground outside comes up to 1500 mm above the floor, over its sill at 900 mm, so this window would look into the earth. Move it, or cut the ground back clear of it.')
    // Ground below the sill: it sees out.
    expect(openingOutlook(plan(), window(open), { at: () => floor + 0.5 })).toBeNull()
  })

  it('lists every one that can’t see out, by id', () => {
    const p = { ...plan(), openings: [window(shared, { id: 'a' }), window(open, { id: 'b' })] }
    expect([...blindOpenings(p).keys()]).toEqual(['a'])
  })
})
