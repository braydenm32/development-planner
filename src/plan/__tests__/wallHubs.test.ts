// Where three or more walls end at one point, the hub between their mitred ends is covered:
// no wedge-shaped gap where an internal wall meets two outside walls that end there.

import { describe, expect, it } from 'vitest'
import { pointInPolygon, signedArea, type Vec2 } from '../../lib/geom'
import { wallPolygons } from '../geometry'
import type { Wall } from '../model'

const wall = (id: string, a: Vec2, b: Vec2, thickness: number, kind: Wall['kind'] = 'external'): Wall => ({ id, level: 'g', a, b, thickness, kind })
const covered = (walls: Wall[], p: Vec2) => [...wallPolygons(walls).values()].some(poly => pointInPolygon(p[0], p[1], poly))

describe('walls meeting at a point', () => {
  it('leaves no wedge where an internal wall meets two outside walls in line', () => {
    const walls = [wall('up', [0, 0], [0, 2], 0.27), wall('down', [0, 0], [0, -3], 0.27), wall('in', [-6, 0], [0, 0], 0.09, 'internal')]
    for (const p of [[0.05, 0.01], [0.05, -0.01], [-0.1, 0.02], [0.13, 0]] as Vec2[]) expect(covered(walls, p), String(p)).toBe(true)
    // Every outline still goes counter-clockwise, and the wall that took the hub has it.
    for (const poly of wallPolygons(walls).values()) expect(signedArea(poly)).toBeGreaterThan(0)
    expect([...wallPolygons(walls).values()].filter(p => p.length > 4)).toHaveLength(1)
  })

  it('fills the outside corner of an L where an internal wall carries on in line', () => {
    const walls = [wall('west', [0, 0], [-4, 0], 0.27), wall('south', [0, 0], [0, -4], 0.27), wall('in', [0, 0], [5, 0], 0.09, 'internal')]
    for (const p of [[0.02, -0.1], [0.12, -0.1], [-0.05, 0.1]] as Vec2[]) expect(covered(walls, p), String(p)).toBe(true)
    for (const poly of wallPolygons(walls).values()) expect(signedArea(poly)).toBeGreaterThan(0)
  })

  it('leaves a plain corner and a wall passing through alone', () => {
    const corner = wallPolygons([wall('a', [0, 0], [4, 0], 0.27), wall('b', [0, 0], [0, 4], 0.27)])
    for (const poly of corner.values()) expect(poly).toHaveLength(4)
    const tee = wallPolygons([wall('through', [-3, 0], [3, 0], 0.27), wall('in', [0, 0], [0, 3], 0.09, 'internal'), wall('in2', [0, 0], [0, -3], 0.09, 'internal')])
    for (const poly of tee.values()) expect(poly).toHaveLength(4)
  })
})
