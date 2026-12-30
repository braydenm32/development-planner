// A floor on piers' framing: bearers across the outline, piers under them, joists across them,
// laid out from the level's own sizes and spacings or the usual ones.

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LevelFloorType } from '../../components/FloorTypeFields'
import { cantileverWarning, FLOORING, framingSummary, levelFraming, subfloorFraming, tallestPier, tallPierWarning } from '../framing'
import { designQuantities } from '../quantities'
import { FLOOR_STRUCTURE, type Level, type Plan } from '../model'
import { box, garageFloor, partUpper } from './fixtures'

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

  it('has no timber on a suspended slab, even where it was ticked to show (ground-16)', () => {
    const p = onPiers({ show: true })
    const slab = { ...p, levels: p.levels.map(l => ({ ...l, floorType: 'suspended' as const })) }
    expect(subfloorFraming(slab, 'level_ground')).toMatchObject({ piers: [], bearers: [], joists: [] })
    const panel = (q: Plan) => renderToStaticMarkup(createElement(LevelFloorType, { plan: q, level: 'level_ground', onGround: true }))
    expect(panel(p)).toContain('Show the framing')
    expect(panel(slab)).not.toMatch(/Show the framing|\d bearers|\d joists/)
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

/** A made-up house: a 6 × 8 m ground floor, and a framed floor over it that runs `out` m further east. */
const runsOut = (out: number, framing: Level['framing'] = {}): Plan => {
  const p = partUpper()
  return {
    ...p,
    levels: p.levels.map(l => (l.id === 'level_up' ? { ...l, framing } : l)),
    walls: [...box('level_ground', 'g', 0, 0, 6, 8), ...box('level_up', 'u', 0, 0, 6 + out, 8)],
    rooms: [
      { id: 'r_g', level: 'level_ground', name: 'Garage', at: [3, 4] },
      { id: 'r_u', level: 'level_up', name: 'Bedroom', at: [3, 4] },
    ],
  }
}

describe('a framed floor', () => {
  it('over a floor below all over, has its joists alone, on the walls below', () => {
    const fr = subfloorFraming(partUpper(), 'level_up')
    expect(fr.open).toBeUndefined()
    expect(fr.piers).toHaveLength(0)
    expect(fr.bearers).toHaveLength(0)
    expect(fr.joists.length).toBeGreaterThan(10)
    expect(framingSummary(fr)).toMatch(/^\d+ joists, \d+\.\d m$/)
  })

  it('stands on piers only where it runs out past the floor below', () => {
    const fr = subfloorFraming(runsOut(4), 'level_up')
    expect(fr.open?.as).toBe('piers')
    // The outside of the walls: 4 m further out, 8.27 m deep.
    expect(fr.open?.area).toBeCloseTo(4 * 8.27, 1)
    expect(fr.piers.length).toBeGreaterThan(4)
    for (const p of fr.piers) expect(p.at[0]).toBeGreaterThan(6.135)
    for (const b of fr.bearers) expect(Math.min(b.a[0], b.b[0])).toBeGreaterThan(6.13)
    // Joists over all of it.
    expect(fr.joists.some(j => j.a[0] < 6)).toBe(true)
    expect(framingSummary(fr)).toMatch(/piers · \d+ bearers/)
  })

  it('cantilevered, has no piers and says how far its joists reach out', () => {
    // Joists along x (bearers turned up the plan): 1 m out over 6.27 m behind is fine.
    const short = subfloorFraming(runsOut(1, { open: 'cantilever', angle: 90 }), 'level_up')
    expect(short.piers).toHaveLength(0)
    expect(short.open?.overhang).toBeCloseTo(1, 1)
    expect(short.open?.backspan).toBeCloseTo(6.27, 1)
    expect(cantileverWarning(short)).toBeNull()
    // 4 m out is more than 30% of its backspan.
    const long = subfloorFraming(runsOut(4, { open: 'cantilever', angle: 90 }), 'level_up')
    expect(cantileverWarning(long)).toMatch(/engineer/)
    // Joists along y, parallel to the wall below: the ones out past it have nothing under them.
    const along = subfloorFraming(runsOut(4, { open: 'cantilever' }), 'level_up')
    expect(along.open?.unsupported).toBeGreaterThan(0)
    expect(cantileverWarning(along)).toMatch(/no floor under them/)
  })

  it('counts its piers in the quantities', () => {
    expect(designQuantities(runsOut(4), null, []).upper.piers?.count).toBe(subfloorFraming(runsOut(4), 'level_up').piers.length)
    expect(designQuantities(runsOut(4, { open: 'cantilever', angle: 90 }), null, []).upper.piers).toBeUndefined()
    expect(designQuantities(partUpper(), null, []).upper.piers).toBeUndefined()
  })

  it('flags a pier more than 15 times its width tall', () => {
    const fr = subfloorFraming(runsOut(4), 'level_up')
    expect(tallPierWarning(tallestPier(fr, 100, () => 97.5))).toBeNull()
    expect(tallPierWarning(tallestPier(fr, 100, () => 96))).toMatch(/engineer/)
  })
})
