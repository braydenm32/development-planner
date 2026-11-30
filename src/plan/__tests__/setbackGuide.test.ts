// Setbacks while drawing (U4): the lines in from each side by the checks' own setbacks, and a wall
// that crosses one, or the boundary, picked out with a short label.

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { Measures } from '../../checks/measure'
import { COUNCIL_TABLES } from '../../checks/councils'
import { hcRearSetback, hcRoadSetback, hcSideSetback, setbackNeeds, type EdgeNeed } from '../../checks/rules'
import { setbackLines, wallSetbackHit } from '../setbackGuide'

// A 15 × 30 m block, the street along the south side (y = 0), anticlockwise.
const block: Vec2[] = [
  [0, 0],
  [15, 0],
  [15, 30],
  [0, 30],
]
const needs: EdgeNeed[] = [
  { index: 0, role: 'front', need: 4.5 },
  { index: 1, role: 'side', need: 0.9 },
  { index: 2, role: 'rear', need: 3 },
  { index: 3, role: 'side', need: 0.9 },
]

describe('the setback lines', () => {
  it('runs each side’s line in by its setback, stopping where it meets its neighbours', () => {
    const lines = setbackLines(block, needs)
    const front = lines.find(l => l.index === 0)!
    expect(front.a[0]).toBeCloseTo(0.9)
    expect(front.a[1]).toBeCloseTo(4.5)
    expect(front.b[0]).toBeCloseTo(14.1)
    const east = lines.find(l => l.index === 1)!
    expect(east.a[0]).toBeCloseTo(14.1)
    expect(east.b[1]).toBeCloseTo(27)
  })

  it('works the same for a block listed clockwise', () => {
    const cw = [...block].reverse()
    const lines = setbackLines(cw, [{ index: 0, role: 'side', need: 1 }])
    // Side 0 now runs along the north, (0,30) to (15,30): its line is 1 m in, at y = 29.
    expect(lines[0].a[1]).toBeCloseTo(29)
    expect(lines[0].b[1]).toBeCloseTo(29)
  })
})

describe('a wall against the setbacks', () => {
  it('keeps quiet for a wall clear of them all', () => {
    expect(wallSetbackHit([3, 10], [10, 10], 0.135, block, needs)).toBeNull()
  })

  it('names the setback a wall is in, by its outer face', () => {
    // 1.0 m from the east side to its centre, 0.865 m to its face: in the 900 mm side setback.
    expect(wallSetbackHit([14, 10], [14, 20], 0.135, block, needs)).toMatchObject({ kind: 'setback', label: 'In the 900 mm side setback', index: 1 })
    expect(wallSetbackHit([3, 3], [10, 3], 0.135, block, needs)).toMatchObject({ label: 'In the 4.5 m front setback' })
  })

  it('says a wall that runs past the side is over the boundary', () => {
    expect(wallSetbackHit([10, 10], [18, 10], 0.135, block, needs)).toMatchObject({ kind: 'over', label: 'Over the boundary' })
    expect(wallSetbackHit([16, 10], [18, 10], 0.135, block, needs)?.kind).toBe('over')
  })
})

describe('the setbacks, by the checks’ numbers', () => {
  const edge = (index: number, role: 'front' | 'side' | 'rear', length: number) => ({ index, role, length, label: '', a: [0, 0], b: [0, 0], clearance: null, upperClearance: null })
  const ms = (over: Partial<Measures> = {}) =>
    ({ height: 4, lotArea: 450, storeys: 1, settings: { battleAxe: false }, edges: [edge(0, 'front', 15), edge(1, 'side', 30), edge(2, 'rear', 15), edge(3, 'side', 30)], ...over }) as unknown as Measures

  it('holds a CDC to the Housing Code’s front, side and rear setbacks', () => {
    const n = setbackNeeds(ms(), 'cdc', null)
    expect(n.find(x => x.index === 0)).toMatchObject({ role: 'front', need: hcRoadSetback(450) })
    expect(n.find(x => x.index === 1)?.need).toBe(Math.min(hcSideSetback(15, 4), hcSideSetback(30, 4)))
    expect(n.find(x => x.index === 2)).toMatchObject({ role: 'rear', need: hcRearSetback(450)[0] })
  })

  it('holds every side to the side setback until the front is known', () => {
    const n = setbackNeeds(ms({ edges: [edge(0, 'side', 15), edge(1, 'side', 30)] as never }), 'cdc', null)
    expect(n.every(x => x.role === 'side')).toBe(true)
  })

  it('uses the council’s own numbers on a DA, and none without a council', () => {
    expect(setbackNeeds(ms(), 'da', null)).toEqual([])
    const n = setbackNeeds(ms(), 'da', COUNCIL_TABLES.wollongong)
    expect(n.length).toBeGreaterThan(0)
    expect(n.every(x => x.need > 0)).toBe(true)
  })
})
