// Retaining walls as a set: one wall turning corners, joining walls that touch at their ends, and
// a wall drawn twice. Made-up walls in the house frame.

import { describe, expect, it } from 'vitest'
import type { Plan, Wall } from '../model'
import { joinNewWalls, joinOffers, joinWalls, meetAtEnds, removeCopy, retainingRuns, sideBySide, wallCopies } from '../retainJoin'

const rw = (id: string, a: [number, number], b: [number, number], high: 'left' | 'right' = 'left', thickness = 0.2): Wall => ({ id, level: 'g', a, b, thickness, kind: 'retaining', retain: { high } })
const plan = (walls: Wall[]): Plan => ({ walls, openings: [] }) as unknown as Plan

describe('one wall turning corners', () => {
  it('runs pieces that share a corner, hold back the same side and are built the same way', () => {
    const p = plan([rw('a', [0, 0], [10, 0]), rw('b', [10, 0], [10, 5]), rw('c', [20, 0], [30, 0])])
    expect(retainingRuns(p)).toEqual([['a', 'b'], ['c']])
  })

  it('takes which way each piece was drawn into account', () => {
    // b drawn back towards the corner: its right is a's left.
    expect(retainingRuns(plan([rw('a', [0, 0], [10, 0], 'left'), rw('b', [10, 5], [10, 0], 'right')]))).toEqual([['a', 'b']])
    expect(retainingRuns(plan([rw('a', [0, 0], [10, 0], 'left'), rw('b', [10, 5], [10, 0], 'left')]))).toEqual([['a'], ['b']])
  })

  it('keeps apart pieces holding back opposite sides, built differently, or three at one corner', () => {
    expect(retainingRuns(plan([rw('a', [0, 0], [10, 0]), rw('b', [10, 0], [10, 5], 'right')]))).toEqual([['a'], ['b']])
    expect(retainingRuns(plan([rw('a', [0, 0], [10, 0]), rw('b', [10, 0], [10, 5], 'left', 0.15)]))).toEqual([['a'], ['b']])
    expect(retainingRuns(plan([rw('a', [0, 0], [10, 0]), rw('b', [10, 0], [10, 5]), rw('c', [10, 0], [20, 0])])).length).toBe(3)
  })

  it('runs a closed ring as one wall', () => {
    const ring = [rw('s', [0, 0], [10, 0]), rw('e', [10, 0], [10, 6]), rw('n', [10, 6], [0, 6]), rw('w', [0, 6], [0, 0])]
    const runs = retainingRuns(plan(ring))
    expect(runs).toHaveLength(1)
    expect(new Set(runs[0])).toEqual(new Set(['s', 'e', 'n', 'w']))
  })
})

describe('joining walls that touch at their ends', () => {
  it('offers to join walls whose ends stop just short of each other, and joins them on one corner', () => {
    // b starts 0.12 m short of a's end, at a right angle.
    const p = plan([rw('a', [0, 0], [10, 0]), rw('b', [10.12, 0.1], [10.12, 6])])
    const offers = joinOffers(p, 'a')
    expect(offers.map(o => [o.id, o.why])).toEqual([['b', null]])
    const joined = joinWalls(p, 'a', 'b')
    const a = joined.walls.find(w => w.id === 'a')!
    const b = joined.walls.find(w => w.id === 'b')!
    // Where their lines cross.
    expect(a.b).toEqual([10.12, 0])
    expect(b.a).toEqual([10.12, 0])
    expect(retainingRuns(joined)).toEqual([['a', 'b']])
    // Joined, there's nothing left to offer.
    expect(joinOffers(joined, 'a')).toEqual([])
  })

  it('says why walls that touch can’t be one wall, and leaves them', () => {
    const p = plan([rw('a', [0, 0], [10, 0]), rw('b', [10.1, 0.1], [10.1, 6], 'right')])
    expect(joinOffers(p, 'a').map(o => o.why)).toEqual(['side'])
    expect(joinWalls(p, 'a', 'b')).toBe(p)
    const q = plan([rw('a', [0, 0], [10, 0]), rw('b', [10.1, 0.1], [10.1, 6], 'left', 0.15)])
    expect(joinOffers(q, 'a').map(o => o.why)).toEqual(['kind'])
  })

  it('doesn’t offer walls side by side, or ends too far apart', () => {
    expect(joinOffers(plan([rw('a', [0, 0], [10, 0]), rw('b', [0.3, 0.3], [10.3, 0.3])]), 'a')).toEqual([])
    // End to end, 1 m apart; and at a corner, 2 m short of it.
    expect(joinOffers(plan([rw('a', [0, 0], [10, 0]), rw('b', [11, 0], [20, 0])]), 'a')).toEqual([])
    expect(joinOffers(plan([rw('a', [0, 0], [10, 0]), rw('b', [12, 0], [12, 6])]), 'a')).toEqual([])
  })

  it('joins walls round a corner whose ends both stop short of it, as pieces added round a pad do', () => {
    // a stops 1.02 m short of the corner, b 0.47 m: their ends 1.1 m apart.
    const p = plan([rw('a', [0, 0], [6, 0], 'right'), rw('b', [7.02, 0.47], [7.04, 4.2], 'right')])
    expect(joinOffers(p, 'a').map(o => [o.id, o.why])).toEqual([['b', null]])
    expect(meetAtEnds(p.walls[0], p.walls[1])).toBe(true)
    const joined = joinWalls(p, 'a', 'b')
    const [a, b] = joined.walls
    expect(a.b).toEqual(b.a)
    expect(a.b[0]).toBeCloseTo(7.02, 2)
    expect(a.b[1]).toBeCloseTo(0, 2)
    expect(retainingRuns(joined)).toEqual([['a', 'b']])
    // Not when the corner lies back along a wall: that would cut it short.
    expect(joinOffers(plan([rw('a', [0, 0], [10, 0]), rw('b', [9, 0.8], [9, 6])]), 'a').map(o => o.id)).toEqual([])
  })

  it('joins a new wall to the one it stops by, and leaves an older plan’s walls alone', () => {
    const p = plan([rw('old1', [0, 0], [10, 0]), rw('old2', [10.2, 0.2], [10.2, 6]), rw('new', [-0.3, 0.1], [-0.3, -5], 'right')])
    const next = joinNewWalls(p, ['new'])
    // The new wall joins old1 at its start, as they agree…
    expect(next.walls.find(w => w.id === 'new')!.a).toEqual(next.walls.find(w => w.id === 'old1')!.a)
    // …and the two older walls stay as they were.
    expect(next.walls.find(w => w.id === 'old2')).toBe(p.walls[1])
    expect(next.walls.find(w => w.id === 'old1')!.b).toEqual([10, 0])
  })
})

describe('walls meeting at a corner aren’t walls side by side', () => {
  it('tells a corner or end to end from tiered walls', () => {
    expect(meetAtEnds(rw('a', [0, 0], [10, 0]), rw('b', [10.13, 0.11], [10.13, 6]))).toBe(true)
    expect(meetAtEnds(rw('a', [0, 0], [10, 0]), rw('b', [10.3, 0], [20, 0]))).toBe(true)
    expect(sideBySide(rw('a', [0, 0], [10, 0]), rw('b', [0, 1.2], [10, 1.2]))).toBe(true)
    expect(meetAtEnds(rw('a', [0, 0], [10, 0]), rw('b', [0, 0.3], [10, 0.3]))).toBe(false)
  })
})

describe('a wall drawn twice', () => {
  it('finds a wall lying along another, and calls the later one the copy', () => {
    const p = plan([rw('a', [0, 0], [10, 0]), rw('b', [3, 5], [3, 9]), rw('c', [0.05, 0.11], [9.9, 0.12])])
    expect(wallCopies(p)).toEqual([{ copy: 'c', of: 'a' }])
    // A shorter one along a longer is the copy, whichever was drawn first.
    expect(wallCopies(plan([rw('short', [2, 0.1], [6, 0.1]), rw('long', [0, 0], [10, 0])]))).toEqual([{ copy: 'short', of: 'long' }])
    // Even when most of the longer one lies along the shorter, drawn first, the shorter is the copy.
    expect(wallCopies(plan([rw('short', [0.1, 0.1], [7.6, 0.1]), rw('long', [0, 0], [12, 0])]))).toEqual([{ copy: 'short', of: 'long' }])
  })

  it('leaves walls that only come close, or cross', () => {
    expect(wallCopies(plan([rw('a', [0, 0], [10, 0]), rw('b', [0, 0.4], [10, 0.4])]))).toEqual([])
    expect(wallCopies(plan([rw('a', [0, 0], [10, 0]), rw('b', [5, -3], [5, 3])]))).toEqual([])
    expect(wallCopies(plan([rw('a', [0, 0], [10, 0]), rw('b', [10, 0], [10, 6])]))).toEqual([])
  })

  it('Remove the copy takes the copy, and keeps the wall it lay along', () => {
    const p = plan([rw('a', [0, 0], [10, 0]), rw('c', [0, 0.1], [10, 0.1])])
    expect(removeCopy(p, 'c').walls.map(w => w.id)).toEqual(['a'])
  })
})
