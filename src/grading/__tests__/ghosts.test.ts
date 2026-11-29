// In 3D the cut and fill is shown on plain ground, so fill's blue stands out, and the walls the
// earthworks suggest show as ghosts along their lines (NU-15).

import { describe, expect, it } from 'vitest'
import { CUT_RGB, elevationColor, FILL_RGB, groundColor, WORKS_GROUND_RGB } from '../../lib/colors'
import { ghostBoxes } from '../ghosts'

describe('the 3D ground with the cut and fill shown', () => {
  it('drops the height ramp: untouched ground is plain, whatever its height', () => {
    expect(groundColor(40, 40, 50, 0)).toEqual(WORKS_GROUND_RGB)
    expect(groundColor(50, 40, 50, 0)).toEqual(WORKS_GROUND_RGB)
    // Without the cut and fill, the ramp as before.
    expect(groundColor(40, 40, 50, null)).toEqual(elevationColor(40, 40, 50))
  })

  it('tints fill towards blue and cut towards orange, more the deeper', () => {
    const blue = (c: number[]) => c[2] - c[0]
    const fill = groundColor(40, 40, 50, 0.5)
    expect(blue(fill)).toBeGreaterThan(blue(WORKS_GROUND_RGB))
    expect(blue(groundColor(40, 40, 50, 1.5))).toBeGreaterThan(blue(fill))
    const cut = groundColor(40, 40, 50, -0.5)
    expect(cut[0] - cut[2]).toBeGreaterThan(WORKS_GROUND_RGB[0] - WORKS_GROUND_RGB[2])
    // Deep fill is close to the plan's own fill colour.
    expect(groundColor(40, 40, 50, 3).map((v, i) => Math.abs(v - FILL_RGB[i])).every(d => d < 0.1)).toBe(true)
    expect(groundColor(40, 40, 50, -3).map((v, i) => Math.abs(v - CUT_RGB[i])).every(d => d < 0.1)).toBe(true)
  })
})

describe('suggested walls in 3D', () => {
  const wall = { key: 's1', kind: 'fill' as const, level: 45, height: 1.4, engineer: true, path: [[0, 0], [10, 0], [10, 5]] as [number, number][] }

  it('is a box along each straight run, as tall as the ground it holds', () => {
    const boxes = ghostBoxes([wall], 40)
    expect(boxes).toHaveLength(2)
    expect(boxes[0]).toMatchObject({ size: [10, 1.4, 0.2], turn: 0, engineer: true })
    // A fill wall drops from the levelled ground: its middle is half its height below the level.
    expect(boxes[0].at[0]).toBeCloseTo(5)
    expect(boxes[0].at[1]).toBeCloseTo(45 - 0.7 - 40)
    // North in the survey is -z in the scene.
    expect(boxes[1].at[2]).toBeCloseTo(-2.5)
    expect(boxes[1].turn).toBeCloseTo(Math.PI / 2)
  })

  it('rises from the levelled ground for a cut wall, and leaves out what holds nothing back', () => {
    expect(ghostBoxes([{ ...wall, kind: 'cut' }], 40)[0].at[1]).toBeCloseTo(45 + 0.7 - 40)
    expect(ghostBoxes([{ ...wall, height: 0.01 }], 40)).toEqual([])
  })
})
