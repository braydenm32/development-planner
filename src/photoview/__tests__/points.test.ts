// The house corners offered for lining up a photo are where the 3D view draws them: on the walls'
// outer faces, only at real corners, and up to the top of the wall as drawn. On the made-up garage
// floor (300 mm outside walls).

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { floorRL, houseWalls, sortedLevels, toSite } from '../../plan/model'
import { addRoof } from '../../plan/ops'
import { levelOutlines } from '../../plan/roof'
import { ceilingRL, setEavesRL } from '../../plan/roofline'
import { knownPoints } from '../points'

const origin: Vec2 = [1000, 1000]
const refZ = 80
const corners = (plan: ReturnType<typeof garageFloor>, top: boolean) =>
  knownPoints({ boundary: [], levels: [], reference: [], features: [], plan, origin, groundRL: () => refZ, refZ, exag: 1 }).filter(k =>
    k.label.startsWith(top ? 'House corner at the top' : 'House corner at the floor'),
  )

describe('the house corners for lining up a photo', () => {
  const plan = garageFloor()
  const level = sortedLevels(plan)[0]
  const outline = levelOutlines(houseWalls(plan.walls.filter(w => w.level === level.id)))

  it('are the outline’s corners, on the walls’ outer faces, and nothing part-way along a wall', () => {
    const expected = outline.flat().map(p => toSite(p, plan.placement, origin))
    const got = corners(plan, false)
    expect(got.length).toBe(expected.length)
    got.forEach((k, n) => {
      expect(k.at.x).toBeCloseTo(expected[n][0], 6)
      expect(-k.at.z).toBeCloseTo(expected[n][1], 6)
      expect(k.at.y).toBeCloseTo(floorRL(plan, level.id) - refZ, 6)
    })
    // The outer faces: 10.1 m across and 14 m deep.
    const xs = got.map(k => k.at.x)
    const zs = got.map(k => k.at.z)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(10.1, 6)
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(14, 6)
  })

  it('reach the top of the wall as drawn, under eaves set above the ceiling', () => {
    expect(corners(plan, true).every(k => Math.abs(k.at.y - (ceilingRL(plan, level.id) - refZ)) < 1e-6)).toBe(true)
    const roofed = addRoof(plan, level.id, outline[0], { type: 'hip', pitch: 22.5, overhang: 0.45 })
    const roof = roofed.roofs.at(-1)!
    const raised = setEavesRL(roofed, roof.id, ceilingRL(roofed, level.id) + 0.5)
    const tops = corners(raised, true)
    expect(tops.length).toBe(outline.flat().length)
    for (const k of tops) expect(k.at.y).toBeCloseTo(ceilingRL(raised, level.id) + 0.5 - refZ, 6)
  })
})
