import { describe, expect, it } from 'vitest'
import { pointInPolygon, signedArea, type Vec2 } from '../geom'
import { inAny, meanWidth, regionRings, snapRings } from '../regions'

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]
const inR = (r: Vec2[]) => (p: Vec2) => pointInPolygon(p[0], p[1], r)
const area = (rings: Vec2[][]) => rings.reduce((t, r) => t + signedArea(r), 0)

describe('outlines of a region made from other outlines', () => {
  it('takes one outline from another where they share edges: the strip left is one ring', () => {
    const floor = rect(0, 0, 12, 10)
    const upper = rect(0, 3, 12, 10)
    const out = regionRings([floor, upper], p => inR(floor)(p) && !inR(upper)(p))
    expect(out).toHaveLength(1)
    expect(signedArea(out[0])).toBeCloseTo(36, 9)
  })

  it('leaves a hole, clockwise, when the outline taken is wholly inside', () => {
    const floor = rect(0, 0, 12, 10)
    const upper = rect(2, 2, 10, 8)
    const out = regionRings([floor, upper], p => inR(floor)(p) && !inR(upper)(p))
    expect(out.filter(r => signedArea(r) > 0)).toHaveLength(1)
    expect(out.filter(r => signedArea(r) < 0)).toHaveLength(1)
    expect(area(out)).toBeCloseTo(120 - 48, 9)
  })

  it('cuts a region along a line', () => {
    const floor = rect(0, 0, 10, 4)
    const cut: [Vec2, Vec2] = [
      [4, -10],
      [4, 10],
    ]
    const left = regionRings([floor], p => inR(floor)(p) && p[0] < 4, [cut])
    expect(left).toHaveLength(1)
    expect(signedArea(left[0])).toBeCloseTo(16, 9)
  })

  it('keeps two squares that touch at a corner as two rings', () => {
    const a = rect(0, 0, 1, 1)
    const b = rect(1, 1, 2, 2)
    const out = regionRings([a, b], p => inAny([a, b], p))
    expect(out).toHaveLength(2)
    for (const r of out) expect(signedArea(r)).toBeCloseTo(1, 9)
  })

  it('snaps corners drawn a little off onto the lines they were meant to share', () => {
    const [moved] = snapRings([rect(0.02, 3, 12.01, 10)], [rect(0, 0, 12, 10)], 0.05)
    expect(moved).toEqual(rect(0, 3, 12, 10))
    // Further off than the tolerance, it stays.
    expect(snapRings([rect(0.2, 3, 12, 10)], [rect(0, 0, 12, 10)], 0.05)[0][0]).toEqual([0.2, 3])
  })

  it('measures how wide a ring is, so slivers can be told apart', () => {
    expect(meanWidth(rect(0, 0, 12, 0.27))).toBeCloseTo((2 * 12 * 0.27) / 24.54, 9)
    expect(meanWidth(rect(0, 0, 4, 4))).toBeCloseTo(2, 9)
  })
})
