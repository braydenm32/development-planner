// Things drawn twice: a stair on (nearly) the same footprint as another between the same floors,
// a door or window overlapping another in its wall, a wall lying along another on its level.
// Uses the made-up split level in fixtures.ts only.

import { describe, expect, it } from 'vitest'
import { drawnTwice, newlyTwice, placedWords, removeCopy, twiceOf } from '../drawnTwice'
import { normalizePlan, type Opening, type Plan, type Stair, type Wall } from '../model'
import { splitLevels } from './fixtures'

const plan = (): Plan => normalizePlan(splitLevels())
const stair = (id: string, patch: Partial<Stair> = {}): Stair => ({ id, level: 'level_low', at: [2, 3], angle: 0, width: 0.9, base: 0, rise: 1.2, going: 0.25, shape: 'straight', turn: 'left', toLevel: 'level_mid', ...patch })
const opening = (id: string, wall: string, patch: Partial<Opening> = {}): Opening => ({ id, wall, kind: 'door', offset: 2, width: 0.82, height: 2.04, sill: 0, flipHinge: false, flipSwing: false, ...patch })
const withStairs = (...ss: Stair[]): Plan => ({ ...plan(), stairs: ss })

describe('a stair drawn twice', () => {
  it('is found when a second lies on the first, between the same two floors, and the later one is the copy', () => {
    const p = withStairs(stair('a'), stair('b'))
    const t = drawnTwice(p)
    expect(t.map(x => [x.kind, x.id, x.of, x.removable])).toEqual([['stair', 'b', 'a', true]])
    expect(t[0].text).toBe('Two stairs from Lower level up to Middle level lie on top of each other, and both are in the estimate.')
    expect(twiceOf(p, 'stair', 'a')?.id).toBe('b')
  })

  it('is found the other way round too: the same flight drawn from its other end', () => {
    // 7 risers, 1.5 m long from x 2 to 3.5; the second runs back from 3.5 to 2, heading the other way.
    const p = withStairs(stair('a'), stair('b', { at: [3.5, 3], angle: 180 }))
    expect(drawnTwice(p).map(x => x.id)).toEqual(['b'])
  })

  it('is found when placed again a step along from the first', () => {
    const p = withStairs(stair('a'), stair('b', { at: [2.5, 3] }))
    expect(drawnTwice(p).map(x => x.id)).toEqual(['b'])
  })

  it('leaves stairs side by side, and a stair over another between other floors', () => {
    expect(drawnTwice(withStairs(stair('a'), stair('b', { at: [2, 4.2] })))).toEqual([])
    // The same place in plan, but up to the top level: a stair over a stair, not a copy.
    expect(drawnTwice(withStairs(stair('a'), stair('b', { rise: 3, toLevel: 'level_top' })))).toEqual([])
  })

  it('takes the copy away, and says so when one is placed', () => {
    const before = withStairs(stair('a'))
    const after = withStairs(stair('a'), stair('b'))
    const [t] = newlyTwice(before, after)
    expect(placedWords(t, after)).toBe('That’s on top of another stair.')
    expect(removeCopy(after, t).stairs.map(s => s.id)).toEqual(['a'])
    // Nothing new: nothing said.
    expect(newlyTwice(after, after)).toEqual([])
  })
})

describe('a door or window drawn twice', () => {
  const wall = 'low_0' // the lower wing's south wall, (0,0) to (8,0)

  it('is found when two of a kind lie on each other in one wall', () => {
    const p = { ...plan(), openings: [opening('d1', wall), opening('d2', wall, { offset: 2.1 })] }
    const t = drawnTwice(p)
    expect(t.map(x => [x.kind, x.id, x.of, x.removable])).toEqual([['opening', 'd2', 'd1', true]])
    expect(t[0].text).toBe('Two doors lie on top of each other in the same wall on Lower level.')
    expect(placedWords(t[0], p)).toBe('That’s on top of another door.')
  })

  it('says a door and a window overlap, and doesn’t offer to remove either', () => {
    const p = { ...plan(), openings: [opening('d1', wall), opening('w1', wall, { kind: 'window', offset: 2.5, width: 1.2, height: 1.2, sill: 0.9 })] }
    const t = drawnTwice(p)
    expect(t.map(x => [x.id, x.removable])).toEqual([['w1', false]])
    expect(t[0].text).toBe('A window overlaps a door in the same wall on Lower level.')
  })

  it('leaves a highlight window over a door, and openings side by side', () => {
    const high = opening('w1', wall, { kind: 'window', height: 0.4, sill: 2.1 })
    expect(drawnTwice({ ...plan(), openings: [opening('d1', wall), high] })).toEqual([])
    expect(drawnTwice({ ...plan(), openings: [opening('d1', wall), opening('d2', wall, { offset: 3 })] })).toEqual([])
  })
})

describe('a wall drawn twice', () => {
  const extra = (id: string, patch: Partial<Wall> = {}): Wall => ({ id, level: 'level_low', a: [2, 0], b: [5, 0], thickness: 0.27, kind: 'external', ...patch })

  it('is found when a wall lies along another on its level: the one lying wholly along it is the copy', () => {
    const p = { ...plan(), walls: [...plan().walls, extra('w_copy')] }
    const t = drawnTwice(p)
    expect(t.map(x => [x.kind, x.id, x.of, x.removable])).toEqual([['wall', 'w_copy', 'low_0', true]])
    expect(t[0].text).toBe('Two walls lie along each other on Lower level for 3.00 m, and both are in the estimate.')
    expect(removeCopy(p, t[0]).walls.some(w => w.id === 'w_copy')).toBe(false)
  })

  it('finds one drawn a few centimetres off, inside the other’s thickness', () => {
    const p = { ...plan(), walls: [...plan().walls, extra('w_copy', { a: [2, 0.06], b: [5, 0.06], thickness: 0.11, kind: 'internal' })] }
    expect(drawnTwice(p).map(x => x.id)).toEqual(['w_copy'])
  })

  it('won’t offer to remove a copy that carries its own door', () => {
    const p = { ...plan(), walls: [...plan().walls, extra('w_copy')], openings: [opening('d1', 'w_copy')] }
    expect(drawnTwice(p).find(x => x.kind === 'wall')?.removable).toBe(false)
  })

  it('leaves walls that only meet, walls on other levels, and retaining walls to their own checks', () => {
    // The middle wing's wall along y = 6 is on another level from the lower wing's.
    expect(drawnTwice(plan())).toEqual([])
    const retaining: Wall = { ...extra('r1'), kind: 'retaining' }
    expect(drawnTwice({ ...plan(), walls: [...plan().walls, retaining, { ...retaining, id: 'r2' }] })).toEqual([])
  })
})
