// The 3D view's look: the quality Auto picks, the sky matched to the sun, and the shade where the
// house meets the ground.

import { describe, expect, it } from 'vitest'
import { lookOf, pickQuality } from '../quality'
import { fogRange, skyColours } from '../sky'
import { footprintSegments, groundShade, SHADE_DEPTH } from '../groundShade'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { addLevelBelow } from '../../plan/ops'

describe('picture quality', () => {
  const computer = { phone: false, cores: 8, memoryGB: 16 }
  it('Auto is High on a computer and Low on a phone or a small computer', () => {
    expect(pickQuality('auto', computer)).toBe('high')
    expect(pickQuality('auto', { ...computer, phone: true })).toBe('low')
    expect(pickQuality('auto', { ...computer, cores: 4 })).toBe('low')
    expect(pickQuality('auto', { ...computer, memoryGB: 2 })).toBe('low')
    // A browser that doesn't say is taken as a computer.
    expect(pickQuality('auto', { phone: false, cores: 0, memoryGB: 0 })).toBe('high')
  })
  it('a choice of High or Low stands, even on a phone', () => {
    expect(pickQuality('high', { ...computer, phone: true })).toBe('high')
    expect(pickQuality('low', computer)).toBe('low')
  })
  it('Low drops the fixed light’s shadows and the ground shade, and draws fewer pixels', () => {
    const high = lookOf('high', false)
    const low = lookOf('low', false)
    expect(high.fixedShadows && high.groundShade).toBe(true)
    expect(low.fixedShadows || low.groundShade).toBe(false)
    expect(low.dpr[1]).toBeLessThan(high.dpr[1])
    expect(low.shadowSoftness).toBeLessThan(high.shadowSoftness)
    // A phone's shadow map is smaller even on High.
    expect(lookOf('high', true).shadowMap).toBeLessThan(high.shadowMap)
  })
})

describe('the sky', () => {
  it('is the day sky with the fixed light and at midday, warm with the sun low, dusk once it has set', () => {
    expect(skyColours(null)).toEqual(skyColours(60))
    expect(skyColours(3).horizon).not.toBe(skyColours(60).horizon)
    expect(skyColours(-10)).toEqual(skyColours(-5))
    // Darker overhead at dusk than by day.
    const lum = (c: string) => parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) + parseInt(c.slice(5, 7), 16)
    expect(lum(skyColours(-6).zenith)).toBeLessThan(lum(skyColours(40).zenith))
  })
  it('changes smoothly as the sun rises', () => {
    for (let e = -5; e < 30; e++) expect(skyColours(e).horizon).toMatch(/^#[0-9a-f]{6}$/)
  })
  it('keeps the haze well clear of the block', () => {
    const [near, far] = fogRange(60)
    expect(near).toBeGreaterThan(60 * 2)
    expect(far).toBeGreaterThan(near)
  })
})

describe('the shade where the house meets the ground', () => {
  // One wall along the x axis, 10 m long.
  const segs: [[number, number], [number, number]][] = [[[0, 0], [10, 0]]]
  it('is darkest against the wall and fades away from it', () => {
    const s = groundShade([5, 0, 5, 0.5, 5, 1.5, 5, 30], segs)
    expect(s[0]).toBeCloseTo(1 - SHADE_DEPTH)
    expect(s[1]).toBeGreaterThan(s[0])
    expect(s[2]).toBeGreaterThan(s[1])
    expect(s[3]).toBe(1)
  })
  it('measures to the nearest point of the wall, past its ends too', () => {
    const s = groundShade([-1, 0, 11, 0, 5, 1], segs)
    expect(s[0]).toBeCloseTo(s[1])
    expect(s[0]).toBeCloseTo(s[2])
  })
  it('leaves the ground alone with no house', () => {
    expect([...groundShade([1, 1, 2, 2], [])]).toEqual([1, 1])
  })
  it('takes the house’s outside walls, with an empty level added below it', () => {
    const plan = garageFloor()
    const below = addLevelBelow(plan).plan
    expect(footprintSegments(plan, [1000, 1000]).length).toBe(7)
    expect(footprintSegments(below, [1000, 1000])).toEqual(footprintSegments(plan, [1000, 1000]))
  })
})
