// Where the plan's ground is written while it is on canvases (src/planedit/paper.ts): a pan moves the
// paper, anything else writes it afresh, and a pan rests on a whole pixel of the screen.

import { describe, expect, it } from 'vitest'
import { panBy } from '../../phone/gestures'
import { glideTransform } from '../../plan/glide'
import { onScreen } from '../onScreen'
import { paperFor, restOn } from '../paper'

const size = { w: 800, h: 600 }
const rho = 0.3
const v = { cx: 3, cy: 4, k: 37 }
const house = {}

describe('the paper the ground is written on', () => {
  it('stays as it was through a pan, and says how far along it is seen', () => {
    const first = paperFor(null, v, rho, size, house)
    expect(first.along).toEqual([0, 0])
    const to = panBy(v, rho, [120, -45.5])
    const moved = paperFor(first, to, rho, size, house)
    expect(moved.along).toEqual([120, -45.5])
    expect(moved.viewSig).toBe(first.viewSig)
    expect(moved.path).toBe(first.path)
    const [a, b] = [moved.S([1, 2]), onScreen(to, rho, size).S([1, 2])]
    expect([a[0] + 120, a[1] - 45.5]).toEqual([expect.closeTo(b[0], 6), expect.closeTo(b[1], 6)])
    // The same again: nothing for a layer to hear of.
    expect(paperFor(moved, { ...to }, rho, size, house)).toBe(moved)
    expect(paperFor(moved, v, rho, size, house).along).toEqual([0, 0])
  })

  it('is written afresh for a zoom, a turn, another size, the house moved, or a pan past its edge', () => {
    const first = paperFor(null, v, rho, size, house)
    const to = panBy(v, rho, [10, 10])
    for (const now of [
      paperFor(first, { ...to, k: 38 }, rho, size, house),
      paperFor(first, to, 0.31, size, house),
      paperFor(first, to, rho, { w: 801, h: 600 }, house),
      paperFor(first, to, rho, size, {}),
      paperFor(first, panBy(v, rho, [1300, 0]), rho, size, house),
      paperFor(null, to, rho, size, house),
    ]) {
      expect(now.along).toEqual([0, 0])
      expect(now.viewSig).not.toBe(first.viewSig)
    }
  })

  it('a pan rests a whole number of the screen’s pixels from the last drawing, and a zoom where it was', () => {
    for (const dpr of [1, 2, 1.5]) {
      const to = panBy(v, rho, [33.37, -12.81])
      const { tx, ty } = glideTransform(v, restOn(v, to, rho, size, dpr), rho, size)
      for (const [n, was] of [[tx, 33.37], [ty, -12.81]]) {
        expect(n * dpr).toBeCloseTo(Math.round(n * dpr), 5)
        expect(Math.abs(n - was)).toBeLessThanOrEqual(0.5 / dpr + 1e-9)
      }
    }
    const whole = panBy(v, rho, [30, 12])
    expect(restOn(v, whole, rho, size, 2)).toBe(whole)
    const zoomed = { ...whole, k: 40 }
    expect(restOn(v, zoomed, rho, size, 2)).toBe(zoomed)
  })
})
