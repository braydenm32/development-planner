// The tree protection zone's cover is worked out once for the same tree and the same works in its reach.

import { describe, expect, it } from 'vitest'
import { forgetCovers, overlapArea, zoneCover } from '../trees'

describe('a tree zone’s cover is kept while nothing near the tree changes', () => {
  const at: [number, number] = [10, 10]
  const slab = { name: 'Slab', polys: [[[8, 8], [12, 8], [12, 9.5], [8, 9.5]] as [number, number][]] }
  const far = (x: number) => ({ name: 'The house', polys: [[[x, 40], [x + 10, 40], [x + 10, 48], [x, 48]] as [number, number][]] })

  it('gives the same answer again when only works out of its reach change', () => {
    const first = zoneCover(at, 0.3, [slab, far(30)])
    const again = zoneCover(at, 0.3, [slab, far(35)])
    expect(again).toBe(first)
    expect(first.share).toBeGreaterThan(0)
  })

  it('works it out afresh when something in reach moves', () => {
    const first = zoneCover(at, 0.3, [slab])
    const moved = { name: 'Slab', polys: [slab.polys[0].map(([x, y]) => [x + 3, y] as [number, number])] }
    const next = zoneCover(at, 0.3, [moved])
    expect(next).not.toBe(first)
    expect(next.share).not.toBeCloseTo(first.share, 6)
    // And a tree of another size is another answer.
    expect(zoneCover(at, 0.5, [slab]).tpz).toBeGreaterThan(first.tpz)
  })
})

describe('an easement’s overlap is kept while the outlines reaching it stay the same', () => {
  const easement: [number, number][] = [
    [0, 0],
    [3, 0],
    [3, 20],
    [0, 20],
  ]
  const house = (x: number): [number, number][] => [
    [x, 4],
    [x + 10, 4],
    [x + 10, 12],
    [x, 12],
  ]
  const shed: [number, number][] = [
    [40, 40],
    [44, 40],
    [44, 43],
    [40, 43],
  ]

  it('is the answer worked out afresh, again for the same outlines drawn anew', () => {
    forgetCovers()
    const first = overlapArea(easement, [house(2), shed])
    expect(first).toBeCloseTo(8, 9)
    // Only the house reaches the easement: the shed moving changes nothing.
    expect(overlapArea(easement.map(p => [...p] as [number, number]), [house(2), shed.map(([x, y]) => [x + 5, y] as [number, number])])).toBe(first)
    forgetCovers()
    expect(overlapArea(easement, [house(2), shed])).toBe(first)
  })

  it('works it out afresh when what reaches it moves', () => {
    forgetCovers()
    const first = overlapArea(easement, [house(2)])
    expect(overlapArea(easement, [house(1)])).toBeCloseTo(16, 9)
    expect(overlapArea(easement, [house(2)])).toBe(first)
    expect(overlapArea(easement, [house(5)])).toBe(0)
  })
})
