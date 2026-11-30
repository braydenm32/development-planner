// "Dug in" (TI-17, FL-14): placing a pool, or changing how deep it goes, says what it digs; undo and
// a project opening say nothing.

import { describe, expect, it } from 'vitest'
import { Heightfield } from '../../lib/terrain'
import { newFurniture } from '../../plan/furniture'
import { emptyPlan, type Plan } from '../../plan/model'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { changedPieces, dugInNote, dugInText } from '../dugIn'
import { pieceVolumes } from '../groundPieceList'

const flat = new Heightfield(0, 0, 0.25, 161, 161, new Float32Array(161 * 161).fill(80))
const boundary: [number, number][] = [
  [0, 0],
  [40, 0],
  [40, 40],
  [0, 40],
]
const survey = { origin: [1000, 2000] as [number, number], boundary }
const base = () => emptyPlan({ e: 1005, n: 2022, rotation: 0, ffl: 80.3 })
const pool = (p: Plan) => newFurniture('pool', p.levels[0].id, [5, -6])!

describe('what a pool or tank digs, said as it’s placed', () => {
  it('finds the pools and tanks a change put down or changed, not other furniture', () => {
    const p = base()
    const bed = newFurniture('bed-queen', p.levels[0].id, [0, 0])!
    const withPool = { ...p, furniture: [pool(p), bed] }
    expect(changedPieces(p, withPool).map(f => f.kind)).toEqual(['pool'])
    expect(changedPieces(withPool, { ...withPool, furniture: withPool.furniture.map(f => (f.kind === 'bed-queen' ? { ...f, at: [1, 1] } : f)) })).toEqual([])
    expect(changedPieces(withPool, { ...withPool, furniture: withPool.furniture.map(f => (f.kind === 'pool' ? { ...f, ground: { sits: 'in' as const, depth: 2 } } : f)) })).toHaveLength(1)
  })

  it('says the cut it adds', () => {
    const p = base()
    const f = pool(p)
    const withPool = { ...p, furniture: [f] }
    const own = pieceVolumes(earthFrom(flat, boundary, earthInputs(withPool, survey as never)), f)!
    expect(dugInText(f, null, own, true)).toBe(`Swimming pool (7 × 3.5 m) placed: dug in +${own.cut.toFixed(1)} m³ of cut, +${own.fill.toFixed(1)} m³ of fill.`)
    expect(dugInText(f, own, { cut: own.cut + 2, fill: own.fill }, false)).toBe(`Swimming pool (7 × 3.5 m) changed: dug in +2.0 m³ of cut (${(own.cut + 2).toFixed(1)} m³ dug in all for it).`)
    expect(dugInText(f, own, { cut: own.cut - 2, fill: own.fill }, false)).toBe('Swimming pool (7 × 3.5 m) changed: dug in −2.0 m³ of cut.')
    expect(dugInText(f, own, own, false)).toBeNull()
  })

  it('says nothing for a project opening, an undo or a redo', () => {
    const p = base()
    const next = { ...p, furniture: [pool(p)] }
    const seen = (plan: Plan) => ({ plan, earth: earthFrom(flat, boundary, earthInputs(plan, survey as never)) })
    expect(dugInNote(seen(p), seen(next), { past: 1, future: 0 })).toMatch(/^Swimming pool \(7 × 3\.5 m\) placed: dug in \+\d+\.\d m³ of cut/)
    expect(dugInNote(null, seen(next), { past: 0, future: 0 })).toBeNull()
    expect(dugInNote(seen(p), seen(next), { past: 0, future: 0 })).toBeNull()
    expect(dugInNote(seen(p), seen(next), { past: 1, future: 1 })).toBeNull()
  })
})
