// No suggested wall where a wall can't be: across a driveway, inside the house, or along a wall
// already drawn (made-up shapes, survey frame).

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { ghostBoxes } from '../ghosts'
import { pathLength, type WallSuggestion } from '../suggest'
import { clipSuggestions, type KeepOut } from '../walls'

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

/** A wall along y = 0 from x 0 to 10, the levelled ground (RL 50) on its left (north), so its batter runs south. */
const along: WallSuggestion = { key: 'k', source: 'pad', kind: 'cut', rule: 'room', path: [[0, 0], [10, 0]], a: [0, 0], b: [10, 0], level: 50, height: 1.2, face: 12, why: 'Because', engineer: true }
const none: KeepOut = { house: [], drives: [], drawn: [] }

describe('suggested walls stay where a wall can be', () => {
  it('leaves a gap where a driveway runs on from the levelled ground', () => {
    const drive = { ring: rect(4, -6, 7, -0.15), level: () => 50.1 }
    const out = clipSuggestions([along], { ...none, drives: [drive] })
    expect(out).toHaveLength(2)
    expect(out[0].path[0]).toEqual([0, 0])
    expect(out[0].path[1][0]).toBeLessThanOrEqual(4)
    expect(out[0].path[1][0]).toBeGreaterThan(3.8)
    expect(out[1].path[0][0]).toBeGreaterThanOrEqual(7)
    expect(out[1].path[1]).toEqual([10, 0])
    // Keys stay unique, and the face is shared out by length.
    expect(new Set(out.map(s => s.key)).size).toBe(2)
    expect(out[0].face + out[1].face).toBeCloseTo((12 * (pathLength(out[0].path) + pathLength(out[1].path))) / 10, 6)
  })

  it('stops at the driveway’s edge where the wall would run across it', () => {
    const drive = { ring: rect(8, -3, 12, 3), level: () => null }
    const [s] = clipSuggestions([along], { ...none, drives: [drive] })
    expect(s.path[0]).toEqual([0, 0])
    expect(s.path[1][0]).toBeLessThan(8)
    expect(s.path[1][0]).toBeGreaterThan(7.8)
  })

  it('keeps a wall beside a driveway at another level: it holds the ground between them', () => {
    const drive = { ring: rect(0, -6, 10, -0.3), level: () => 48.5 }
    expect(clipSuggestions([along], { ...none, drives: [drive] })).toEqual([along])
  })

  it('takes out what’s inside the house, but not a wall along its outside', () => {
    const inside = clipSuggestions([along], { ...none, house: [rect(5, -4, 14, 4)] })
    expect(inside).toHaveLength(1)
    expect(inside[0].path[1][0]).toBeLessThan(5.4)
    // Along the house's own wall line, it stays.
    expect(clipSuggestions([along], { ...none, house: [rect(-1, 0, 11, 6)] })).toEqual([along])
  })

  it('doesn’t repeat a wall already drawn along the same line', () => {
    const [s] = clipSuggestions([along], { ...none, drawn: [[[6, 0.15], [12, 0.15]]] })
    expect(s.path[1][0]).toBeLessThan(6)
    // A drawn wall 2 m away, side by side, isn't the same line.
    expect(clipSuggestions([along], { ...none, drawn: [[[0, 2], [10, 2]]] })).toEqual([along])
  })

  it('drops what’s left shorter than a metre, and never touches the steps between the house’s pads', () => {
    expect(clipSuggestions([along], { ...none, drives: [{ ring: rect(0.8, -3, 12, 3), level: () => null }] })).toEqual([])
    const step: WallSuggestion = { ...along, key: 'step', step: true, rule: 'implied' }
    expect(clipSuggestions([step], { ...none, house: [rect(-5, -5, 15, 5)] })).toEqual([step])
  })

  it('turns corners: a wall round a corner keeps its corner where the stretch either side is kept', () => {
    const l: WallSuggestion = { ...along, path: [[0, 0], [10, 0], [10, -6]], a: [0, 0], b: [10, 0] }
    const [s] = clipSuggestions([l], { ...none, drives: [{ ring: rect(8, -9, 12, -4), level: () => null }] })
    expect(s.path).toHaveLength(3)
    expect(s.path[1]).toEqual([10, 0])
    expect(s.path[2][1]).toBeGreaterThanOrEqual(-4)
    expect(s.path[2][1]).toBeLessThan(-3.8)
  })
})

describe('3D shows only suggestions outside the house', () => {
  it('leaves out the steps between the house’s own pads, which stand under the house', () => {
    const step = { ...along, key: 'step', step: true as const }
    expect(ghostBoxes([along, step], 0).map(b => b.key)).toEqual(['k:0'])
  })
})
