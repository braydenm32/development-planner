// Landscaping on the ground, worked by hand on made-up ground: a path's dig and steepness, outdoor
// steps' risers and goings, a bed's soil, and a fence's posts, heights and the rules it's told.

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { bedFacts, fenceFacts, fenceNotes, gradeWords, landQuantities, landFacts, PATH_BASE, pathFacts, stepsFacts, stepsWords, POOL_BARRIER, type Ground } from '../calc'
import type { LandBed, LandFence, LandPath, LandSteps } from '../model'

const flat: Ground = () => 100
/** Ground rising 1 m in every `n` metres eastwards. */
const slope =
  (n: number): Ground =>
  p =>
    100 + p[0] / n

const path = (o: Partial<LandPath> = {}): LandPath => ({ id: 'p1', kind: 'path', pts: [[0, 0], [10, 0]], width: 1, paving: 'pavers', ...o })
const steps = (o: Partial<LandSteps> = {}): LandSteps => ({ id: 's1', kind: 'steps', pts: [[0, 0], [2, 0]], width: 1.2, material: 'concrete', ...o })
const fence = (o: Partial<LandFence> = {}): LandFence => ({ id: 'f1', kind: 'fence', pts: [[0, 0], [10, 0]], height: 1.8, type: 'colorbond', ...o })

describe('paths', () => {
  it('on flat ground digs only its base, and is level', () => {
    const f = pathFacts(path(), flat)
    expect(f.length).toBeCloseTo(10)
    expect(f.area).toBeCloseTo(10)
    expect(f.volumes.cut).toBeCloseTo(10 * PATH_BASE.pavers)
    expect(f.volumes.fill).toBe(0)
    expect(f.verdict).toBe('ok')
    expect(gradeWords(f.steepest)).toBe('level')
  })

  it('following ground steeper than 1 in 14 is steep, and past 1 in 8 should be steps', () => {
    expect(pathFacts(path(), slope(20)).verdict).toBe('ok')
    expect(pathFacts(path(), slope(10)).verdict).toBe('steep')
    expect(gradeWords(pathFacts(path(), slope(10)).steepest)).toBe('1 in 10')
    expect(pathFacts(path(), slope(6)).verdict).toBe('steps')
  })

  it('to a set fall on flat ground, cuts below it as it falls', () => {
    const f = pathFacts(path({ fall: 20 }), flat)
    expect(f.start).toBeCloseTo(100)
    expect(f.end).toBeCloseTo(99.5)
    // A wedge 10 m long, 1 m wide, 0.5 m deep at its end: 2.5 m³, plus the base.
    expect(f.volumes.cut).toBeCloseTo(2.5 + 10 * PATH_BASE.pavers, 1)
    expect(f.volumes.fill).toBe(0)
    expect(f.verdict).toBe('ok')
  })

  it('rising from a level typed at its start, fills up to it', () => {
    const f = pathFacts(path({ fall: 10, rises: true, from: 100, paving: 'gravel' }), flat)
    expect(f.end).toBeCloseTo(101)
    expect(f.volumes.fill).toBeCloseTo(5, 1)
    expect(f.volumes.cut).toBeCloseTo(10 * PATH_BASE.gravel)
    expect(f.verdict).toBe('steep')
  })
})

describe('outdoor steps', () => {
  it('a metre up over 2 m: six risers of 167 mm, inside the NCC limits', () => {
    const f = stepsFacts(steps(), slope(2))
    expect(f.bottom).toBe('a')
    expect(f.rise).toBeCloseTo(1)
    expect(f.risers).toBe(6)
    expect(f.riser * 1000).toBeCloseTo(166.7, 0)
    expect(f.treads).toBe(5)
    // 2 m over 5 goings is 400 mm: kept to the NCC's 355, the rest level ground at the foot.
    expect(f.going).toBeCloseTo(0.355)
    expect(f.short).toBe(false)
    expect(f.rules.every(r => r.ok)).toBe(true)
    expect(stepsWords(f)).toBe('6 risers of 167 mm, goings of 355 mm')
  })

  it('drawn too short says so, at 280 mm goings', () => {
    const f = stepsFacts(steps({ pts: [[0, 0], [1, 0]] }), slope(1))
    expect(f.risers).toBe(6)
    expect(f.needs).toBeCloseTo(5 * 0.28)
    expect(f.short).toBe(true)
    expect(f.going).toBeCloseTo(0.28)
  })

  it('runs the other way when the start is the top, and typed levels win over the ground', () => {
    const f = stepsFacts(steps({ at: { a: 101.5, b: 100 } }), flat)
    expect(f.bottom).toBe('b')
    expect(f.rise).toBeCloseTo(1.5)
    expect(f.risers).toBe(9)
    expect(f.riser).toBeLessThanOrEqual(0.18)
  })

  it('a long run keeps 2R + G inside the NCC’s 700 mm', () => {
    const f = stepsFacts(steps({ pts: [[0, 0], [4, 0]], at: { a: 100, b: 100.52 } }), flat)
    expect(f.risers).toBe(3)
    expect(f.twoRG).toBeLessThanOrEqual(0.7 + 1e-9)
    expect(f.rules.every(r => r.ok)).toBe(true)
  })

  it('a long rise gets a landing every 12 risers', () => {
    const f = stepsFacts(steps({ pts: [[0, 0], [8, 0]], at: { a: 100, b: 102.5 } }), flat)
    expect(f.risers).toBe(15)
    expect(f.landings).toBe(1)
    expect(stepsWords(f)).toContain('a landing of 900 mm')
  })

  it('level ends need no steps, and move no earth', () => {
    const f = stepsFacts(steps(), flat)
    expect(f.risers).toBe(0)
    expect(f.volumes).toEqual({ cut: 0, fill: 0, soil: 0 })
  })

  it('cut and fill: on ground sloping with them, little but the base', () => {
    const f = stepsFacts(steps(), slope(2))
    const footprint = 2 * 1.2
    expect(f.volumes.cut).toBeGreaterThan(footprint * 0.1 - 0.01)
    expect(f.volumes.cut).toBeLessThan(footprint * 0.1 + 0.25)
    expect(f.volumes.fill).toBeLessThan(0.25)
  })
})

describe('garden beds', () => {
  const ring: Vec2[] = [
    [0, 0],
    [4, 0],
    [4, 2],
    [0, 2],
  ]
  it('raised: soil to fill it to its edge, and the edge face', () => {
    const b: LandBed = { id: 'b', kind: 'bed', pts: ring, height: 0.4, edge: 'sleeper' }
    const f = bedFacts(b)
    expect(f.area).toBeCloseTo(8)
    expect(f.perimeter).toBeCloseTo(12)
    expect(f.face).toBeCloseTo(4.8)
    expect(f.volumes).toEqual({ cut: 0, fill: 0, soil: 8 * 0.4 })
  })

  it('sunk: dug out, no soil brought in', () => {
    const f = bedFacts({ id: 'b', kind: 'bed', pts: ring, height: 0.3, edge: 'none', sunk: true })
    expect(f.volumes.cut).toBeCloseTo(2.4)
    expect(f.volumes.soil).toBe(0)
    expect(f.face).toBe(0)
  })
})

describe('fences', () => {
  const block: Vec2[] = [
    [0, 0],
    [20, 0],
    [20, 30],
    [0, 30],
  ]

  it('posts at most 2.4 m apart, each with its hole', () => {
    const f = fenceFacts(fence(), flat, block)
    expect(f.posts).toBe(6)
    expect(f.panels).toHaveLength(5)
    expect(f.volumes.cut).toBeCloseTo(6 * 0.3 * 0.3 * 0.6)
    expect(f.onBoundary).toBe(true)
    expect(f.tallest).toBeCloseTo(1.8)
  })

  it('on the boundary over 1.8 m is past the usual exempt fence; inside the block it is not a boundary fence', () => {
    const tall = fence({ height: 2.1 })
    const on = fenceNotes(tall, fenceFacts(tall, flat, block))
    expect(on.some(n => n.warn && /1\.8 m/.test(n.text) && /Codes SEPP/.test(n.text))).toBe(true)
    const inside = fence({ height: 2.1, pts: [[5, 10], [15, 10]] })
    const f = fenceFacts(inside, flat, block)
    expect(f.onBoundary).toBe(false)
    expect(fenceNotes(inside, f).some(n => n.warn)).toBe(false)
  })

  it('stepped on a slope stands taller than its height at each panel’s low end; raked follows the ground', () => {
    const stepped = fenceFacts(fence(), slope(10))
    expect(stepped.tallest).toBeGreaterThan(1.8)
    expect(stepped.gapUnder).toBeCloseTo(0.2)
    const raked = fenceFacts(fence({ raked: true }), slope(10))
    expect(raked.tallest).toBeCloseTo(1.8)
    expect(raked.gapUnder).toBe(0)
  })

  it('a pool fence is told the barrier rules: 1.2 m, and no more than 100 mm under it', () => {
    const low = fence({ type: 'pool', height: 1.0 })
    const notes = fenceNotes(low, fenceFacts(low, slope(10)))
    expect(notes.some(n => n.warn && n.text.includes(`${POOL_BARRIER.height} m`))).toBe(true)
    expect(notes.some(n => n.warn && /100 mm or less/.test(n.text))).toBe(true)
    expect(notes.some(n => !n.warn && /AS 1926\.1/.test(n.text) && /Swimming Pools Act 1992/.test(n.text))).toBe(true)
    const ok = fence({ type: 'pool', height: 1.2, raked: true })
    expect(fenceNotes(ok, fenceFacts(ok, slope(10))).filter(n => n.warn)).toEqual([])
  })
})

describe('what the estimate counts', () => {
  it('adds each kind up, raised beds’ soil apart from the fill', () => {
    const facts = [
      landFacts(path(), flat),
      landFacts(path({ id: 'p2', paving: 'concrete', width: 2 }), flat),
      landFacts(steps(), slope(2)),
      landFacts({ id: 'b', kind: 'bed', pts: [[0, 0], [2, 0], [2, 2], [0, 2]], height: 0.5, edge: 'block' }, flat),
      landFacts(fence({ type: 'paling' }), flat),
    ]
    const q = landQuantities(facts)!
    expect(q.paths.pavers?.area).toBeCloseTo(10)
    expect(q.paths.concrete?.area).toBeCloseTo(20)
    expect(q.steps.concrete?.risers).toBe(6)
    expect(q.steps.concrete?.metres).toBeCloseTo(6 * 1.2)
    expect(q.beds.block?.face).toBeCloseTo(8 * 0.5)
    expect(q.soil).toBeCloseTo(2)
    expect(q.fences.paling?.length).toBeCloseTo(10)
    expect(q.cut).toBeCloseTo(facts.reduce((t, f) => t + f.facts.volumes.cut, 0))
    expect(q.ids).toHaveLength(5)
    expect(landQuantities([])).toBeNull()
  })
})
