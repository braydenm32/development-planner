// Placing a dormer by a click on a side of the roof, and its front wall height and setback.

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { Dormer, Plan, Roof } from '../model'
import { DORMER_WIDTH, dormerAtClick, dormerFit, dormerMisfitText, dormerSideAt, newDormer } from '../dormers'
import { defaultGables, DORMER_FRONT, DORMER_SETBACK, roofGeometry } from '../roof'

const pts: Vec2[] = [
  [0, 0],
  [12, 0],
  [12, 8],
  [0, 8],
]
const roof = (patch: Partial<Roof> = {}): Roof => ({ id: 'r', level: 'level_ground', pts, type: 'hip', pitch: 30, overhang: 0, gables: defaultGables(pts), lowEdge: 0, plateLift: 0, ...patch })
const plan = { placement: { e: 0, n: 0, rotation: 0, ffl: 0 } } as unknown as Plan

describe('a dormer placed by a click', () => {
  it('goes on the side nearest the click, its middle where along it the click was', () => {
    const d = dormerAtClick(plan, roof(), [3, 0.3], 0.5)!
    expect(d).toMatchObject({ edge: 0, at: 0.25, width: DORMER_WIDTH, type: 'gable', pitch: 30 })
    expect(dormerAtClick(plan, roof(), [11.8, 6], 0.5)).toMatchObject({ edge: 1, at: 0.75 })
  })

  it('keeps clear of the corners for its width', () => {
    const d = dormerAtClick(plan, roof(), [0.1, 0], 0.5)!
    expect(d.at * 12).toBeCloseTo(DORMER_WIDTH / 2, 6)
  })

  it('puts nothing down for a click away from every side, or on a gable end', () => {
    expect(dormerAtClick(plan, roof(), [6, 4], 0.5)).toBeNull()
    const gable = roof({ type: 'gable', gables: [false, true, false, true] })
    expect(dormerSideAt(plan, gable, [12, 4], 0.5)).toBeNull()
    expect(dormerSideAt(plan, gable, [6, 8.2], 0.5)?.edge).toBe(2)
  })

  it('builds on the roof as one added from the card does', () => {
    const d = dormerAtClick(plan, roof(), [6, 0], 0.5)!
    const g = roofGeometry(roof({ dormers: [d] }))
    expect(g.issues).toBeUndefined()
    const fromCard = newDormer(plan, roof())!
    expect({ edge: d.edge, at: d.at }).toEqual({ edge: fromCard.edge, at: fromCard.at })
  })
})

describe('a dormer’s front wall and setback', () => {
  const dormer = (patch: Partial<Dormer> = {}): Dormer => ({ id: 'd', edge: 0, at: 0.5, width: 2, type: 'shed', pitch: 5, ...patch })
  const area = (d: Dormer) => roofGeometry(roof({ dormers: [d] })).area

  it('defaults to a 1.2 m front wall set 0.6 m back', () => {
    expect(DORMER_FRONT).toBe(1.2)
    expect(DORMER_SETBACK).toBe(0.6)
    expect(area(dormer({ front: 1.2, setback: 0.6 }))).toBeCloseTo(area(dormer()), 9)
  })

  it('reaches further back into the roof with a taller front wall', () => {
    // A shed dormer's roof runs back front / (tan roof − tan dormer): more for a taller front.
    const tan30 = Math.tan(Math.PI / 6)
    const t5 = Math.tan(Math.PI / 36)
    const run = (h: number) => h / (tan30 - t5)
    const extra = (h: number) => (2 * run(h)) / Math.cos(Math.PI / 36) - (2 * run(h)) / Math.cos(Math.PI / 6)
    expect(area(dormer({ front: 1.5 })) - area(dormer())).toBeCloseTo(extra(1.5) - extra(1.2), 6)
  })

  it('stands further up the roof with a bigger setback, and is left out when that takes it off its face', () => {
    expect(roofGeometry(roof({ dormers: [dormer({ setback: 1 })] })).issues).toBeUndefined()
    expect(roofGeometry(roof({ dormers: [dormer({ setback: 3.5 })] })).issues?.[0]).toMatch(/left out/)
  })
})

describe('a dormer on a roof too shallow for it', () => {
  it('says it doesn’t fit at this pitch, and the pitch it needs', () => {
    const d = dormerAtClick(plan, roof(), [6, 0], 0.5)!
    const shallow = roof({ pitch: 12 })
    expect(roofGeometry({ ...shallow, dormers: [d] }).issues).toHaveLength(1)
    const fit = dormerFit(shallow, d)
    expect(fit.fits).toBe(false)
    if (fit.fits) return
    expect(fit.pitch).toBeGreaterThan(12)
    // At that pitch it's built; a degree less and it isn't.
    expect(roofGeometry({ ...shallow, pitch: fit.pitch!, dormers: [d] }).issues).toBeUndefined()
    expect(roofGeometry({ ...shallow, pitch: fit.pitch! - 1, dormers: [d] }).issues).toHaveLength(1)
    const text = dormerMisfitText(shallow, fit, 'Dormer 1')
    expect(text).toContain('doesn’t fit at this roof’s 12° pitch')
    expect(text).toContain(`at least ${fit.pitch}°`)
    expect(dormerFit(roof(), d)).toEqual({ fits: true })
  })

  it('says so when no pitch would take it', () => {
    const wide = { ...dormerAtClick(plan, roof(), [6, 0], 0.5)!, width: 11.5 }
    const fit = dormerFit(roof({ pitch: 20 }), wide)
    expect(fit).toMatchObject({ fits: false, pitch: null })
    if (!fit.fits) expect(dormerMisfitText(roof({ pitch: 20 }), fit)).toContain('at any pitch up to 60°')
  })
})
