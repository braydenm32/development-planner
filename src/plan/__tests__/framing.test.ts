// A floor on piers' framing: bearers across the outline, piers under them, joists across them,
// laid out from the level's own sizes and spacings or the usual ones.

import { describe, expect, it } from 'vitest'
import { FLOORING, framingSummary, levelFraming, subfloorFraming } from '../framing'
import { FLOOR_STRUCTURE, type Level, type Plan } from '../model'
import { garageFloor } from './fixtures'

/** The garage house with its whole ground floor on piers, framed as `framing` says. */
const onPiers = (framing: Level['framing'] = {}): Plan => {
  const p = garageFloor()
  return { ...p, levels: p.levels.map(l => ({ ...l, floorType: 'piers' as const, framing })) }
}
const len = (m: { a: number[]; b: number[] }) => Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1])

describe('subfloor framing', () => {
  it('uses the usual sizes, which with the flooring make the 300 mm floor structure', () => {
    const f = levelFraming(onPiers(), 'level_ground')
    expect(f.show).toBe(false)
    expect(f.joistSpacing).toBe(0.45)
    expect(FLOORING + f.joistDepth + f.bearerDepth).toBeCloseTo(FLOOR_STRUCTURE)
    expect(subfloorFraming(onPiers(), 'level_ground').depth).toBeCloseTo(FLOOR_STRUCTURE)
  })

  it('has nothing on a slab', () => {
    const fr = subfloorFraming(garageFloor(), 'level_ground')
    expect(fr.piers).toHaveLength(0)
    expect(fr.joists).toHaveLength(0)
  })

  it('lays bearers no further apart than set, piers under them, and joists across them', () => {
    const fr = subfloorFraming(onPiers(), 'level_ground')
    expect(fr.bearers.length).toBeGreaterThan(2)
    expect(fr.joists.length).toBeGreaterThan(10)
    // Bearers run along x (angle 0), joists along y.
    for (const b of fr.bearers) expect(Math.abs(b.b[1] - b.a[1])).toBeLessThan(1e-9)
    for (const j of fr.joists) expect(Math.abs(j.b[0] - j.a[0])).toBeLessThan(1e-9)
    // Bearer lines, sorted across, are no more than 1.8 m apart.
    const ys = [...new Set(fr.bearers.map(b => Math.round(b.a[1] * 1e6) / 1e6))].sort((a, b) => a - b)
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeLessThanOrEqual(1.8 + 1e-9)
    // Every pier stands on a bearer's line, under its underside.
    for (const p of fr.piers) {
      expect(fr.bearers.some(b => Math.abs(b.a[1] - p.at[1]) < 1e-9 && p.at[0] >= Math.min(b.a[0], b.b[0]) - 1e-9 && p.at[0] <= Math.max(b.a[0], b.b[0]) + 1e-9)).toBe(true)
      expect(p.top).toBeCloseTo(-FLOOR_STRUCTURE)
    }
    // Joists sit on the bearers, under the flooring.
    expect(fr.joists[0].top).toBeCloseTo(-FLOORING)
    expect(fr.joists[0].bottom).toBeCloseTo(fr.bearers[0].top)
  })

  it('turns the bearers when asked, and spaces closer when set', () => {
    const turned = subfloorFraming(onPiers({ angle: 90 }), 'level_ground')
    for (const b of turned.bearers) expect(Math.abs(b.b[0] - b.a[0])).toBeLessThan(1e-9)
    const close = subfloorFraming(onPiers({ joistSpacing: 0.3, pierSpacing: 1.2 }), 'level_ground')
    const usual = subfloorFraming(onPiers(), 'level_ground')
    expect(close.joists.length).toBeGreaterThan(usual.joists.length)
    expect(close.piers.length).toBeGreaterThan(usual.piers.length)
  })

  it('takes deeper members down, and the piers with them', () => {
    const fr = subfloorFraming(onPiers({ bearerDepth: 0.19, joistDepth: 0.19 }), 'level_ground')
    expect(fr.depth).toBeCloseTo(0.4)
    expect(fr.piers[0].top).toBeCloseTo(-0.4)
  })

  it('sums up what it comes to', () => {
    const fr = subfloorFraming(onPiers(), 'level_ground')
    expect(framingSummary(fr)).toMatch(/^\d+ piers · \d+ bearers, \d+\.\d m · \d+ joists, \d+\.\d m$/)
    expect(fr.joists.every(j => len(j) > 0)).toBe(true)
  })
})
