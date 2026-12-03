import { describe, expect, it } from 'vitest'
import { closestOnRing, closestOnSegment, distanceOutside, pathLength, ringDistance, segmentDistance, type Vec2 } from '../geom'

// A made-up 4 × 3 m outline.
const BOX: Vec2[] = [
  [0, 0],
  [4, 0],
  [4, 3],
  [0, 3],
]

describe('the shared distance helpers', () => {
  it('measures to a segment, clamped to its ends', () => {
    expect(closestOnSegment([2, 1], [0, 0], [4, 0])).toEqual({ point: [2, 0], t: 0.5, dist: 1 })
    expect(closestOnSegment([7, 4], [0, 0], [4, 0])).toEqual({ point: [4, 0], t: 1, dist: 5 })
    expect(segmentDistance([-3, 4], [0, 0], [4, 0])).toBe(5)
    // A segment with no length is its one point.
    expect(segmentDistance([3, 4], [0, 0], [0, 0])).toBe(5)
    expect(closestOnSegment([3, 4], [0, 0], [0, 0]).t).toBe(0)
  })

  it('says plainly whether a point inside an outline counts as 0', () => {
    // Inside: 1 m from the nearest side to the outline, 0 from the area.
    expect(ringDistance([1, 1.5], BOX)).toBe(1)
    expect(closestOnRing([1, 1.5], BOX)).toEqual({ point: [0, 1.5], dist: 1 })
    expect(distanceOutside([1, 1.5], BOX)).toBe(0)
    // Outside, all three agree.
    expect(ringDistance([6, 1], BOX)).toBe(2)
    expect(distanceOutside([6, 1], BOX)).toBe(2)
    expect(closestOnRing([6, 1], BOX)).toEqual({ point: [4, 1], dist: 2 })
  })

  it('adds up a line end to end, without closing it', () => {
    expect(pathLength(BOX)).toBe(11)
    expect(pathLength([...BOX, BOX[0]])).toBe(14)
    expect(pathLength([[1, 1]])).toBe(0)
  })
})
