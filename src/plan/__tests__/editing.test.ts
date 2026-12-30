import { describe, expect, it } from 'vitest'
import { emptyPlan, wallLength } from '../model'
import { addLevelAbove, addOpening, addWall, deleteSelection, moveJoint, moveWall, setWallLength } from '../ops'
import { snap, typedLengthEnd } from '../snap'
import { garageFloor } from './fixtures'

const style = { kind: 'external' as const, thickness: 0.27 }
const placement = { e: 0, n: 0, rotation: 0, ffl: 80 }

describe('editing walls', () => {
  it('keeps joined walls joined when a corner moves', () => {
    let p = emptyPlan(placement)
    p = addWall(p, 'level_ground', [0, 0], [4, 0], style)
    p = addWall(p, 'level_ground', [4, 0], [4, 3], style)
    p = moveJoint(p, 'level_ground', [4, 0], [5, 0])
    expect(p.walls[0].b).toEqual([5, 0])
    expect(p.walls[1].a).toEqual([5, 0])
  })

  it('moves a wall and stretches the walls joined to it', () => {
    const start = garageFloor()
    const p = moveWall(start, 'garage_n', [0, 0.5], start)
    const west = p.walls.find(w => w.id === 'garage_w')!
    expect(west.b[1]).toBeCloseTo(11.05, 9)
    // the hallway wall it tees into is not changed
    expect(p.walls.find(w => w.id === 'hall_w')).toEqual(start.walls.find(w => w.id === 'hall_w'))
  })

  it('sets a wall length from its start point', () => {
    const p = setWallLength(garageFloor(), 'south', 5)
    expect(wallLength(p.walls.find(w => w.id === 'south')!)).toBeCloseTo(5, 9)
  })

  it('deletes a wall together with its doors and windows', () => {
    const p = deleteSelection(garageFloor(), { type: 'wall', id: 'east' })
    expect(p.openings.some(o => o.wall === 'east')).toBe(false)
  })

  it('keeps a new opening inside its wall, clear of the wall that turns the corner', () => {
    const plan = garageFloor()
    const wall = plan.walls.find(w => w.id === 'hall_n')!
    const p = addOpening(plan, wall, 'door', 0, { width: 0.82, height: 2.04, sill: 0 })
    const o = p.openings.at(-1)!
    // Half the door, past half the 300 mm east wall it starts at.
    expect(o.offset).toBeCloseTo(0.56, 9)
  })

  it('starts a new level with a copy of the external walls below', () => {
    const { plan, id } = addLevelAbove(garageFloor())
    const level = plan.levels.find(l => l.id === id)!
    expect(level.elevation).toBeCloseTo(3.0, 9)
    const external = garageFloor().walls.filter(w => w.kind === 'external').length
    expect(plan.walls.filter(w => w.level === id).length).toBe(external)
  })
})

describe('snapping', () => {
  const walls = garageFloor().walls

  it('snaps to a nearby wall end', () => {
    expect(snap([0.17, 4.24], { walls, tol: 0.1 })).toMatchObject({ kind: 'end', p: [0.15, 4.25] })
  })

  it('locks to square angles from the previous point and stops on walls', () => {
    const r = snap([3.0, 6.02], { walls, anchor: [0.15, 6.0], tol: 0.1 })
    expect(r.kind).toBe('angle')
    expect(r.p[1]).toBeCloseTo(6.0, 9)
    const hit = snap([8.05, 6.05], { walls, anchor: [0.15, 6.0], tol: 0.1 })
    expect(hit.kind).toBe('wall')
    expect(hit.p[0]).toBeCloseTo(8.1, 9)
  })

  it('keeps a typed length square, wherever the pointer aims, unless Shift is held (CB-17)', () => {
    // Pointer 8° off east: a typed 4000 runs due east, exactly 4 m.
    expect(typedLengthEnd([1, 2], [6, 2.7], 4, false)).toEqual([5, 2])
    // Near a diagonal it takes the 45° step, the same steps the pointer snaps to.
    const d = typedLengthEnd([0, 0], [3, 2.6], 2, false)!
    expect(d[0]).toBeCloseTo(Math.SQRT2, 9)
    expect(d[1]).toBeCloseTo(Math.SQRT2, 9)
    // Shift: straight at the pointer.
    const f = typedLengthEnd([0, 0], [3, 4], 5, true)!
    expect(f[0]).toBeCloseTo(3, 9)
    expect(f[1]).toBeCloseTo(4, 9)
    expect(typedLengthEnd([0, 0], [0, 0], 5, false)).toBeNull()
    expect(typedLengthEnd([0, 0], [1, 0], 0, false)).toBeNull()
  })

  it('goes along a wall in whole 10 mm steps from its start (draw-11)', () => {
    const wall = [{ id: 'w', level: 'l', a: [-3, 1.5] as [number, number], b: [4, 1.5] as [number, number], thickness: 0.27, kind: 'external' as const }]
    const r = snap([-0.99957, 1.53], { walls: wall, tol: 0.1 })
    expect(r.kind).toBe('wall')
    expect(r.p[0]).toBeCloseTo(-1, 9)
    expect(r.p[1]).toBe(1.5)
    // On a wall at an angle the point stays on the wall, a whole number of steps along it.
    const slanted = [{ ...wall[0], a: [0, 0] as [number, number], b: [3, 4] as [number, number] }]
    const q = snap([1.2345, 1.65], { walls: slanted, tol: 0.1 }).p
    const along = Math.hypot(...q) * 100
    expect(along).toBeCloseTo(Math.round(along), 6)
    expect(q[0] * 4 - q[1] * 3).toBeCloseTo(0, 9)
  })

  it('in line with a corner, goes in whole 10 mm steps from it (draw-11)', () => {
    const wall = [{ id: 'w', level: 'l', a: [0, 0] as [number, number], b: [0, 6] as [number, number], thickness: 0.27, kind: 'external' as const }]
    const r = snap([-1.00443, 0.02], { walls: wall, tol: 0.1 })
    expect(r.kind).toBe('align')
    expect(r.p[0]).toBeCloseTo(-1, 9)
    expect(r.p[1]).toBe(0)
    expect(r.guides[0][1]).toEqual(r.p)
  })

  it('falls back to a 50 mm grid', () => {
    const r = snap([20.123, 30.987], { walls, tol: 0.1 })
    expect(r).toMatchObject({ kind: 'grid' })
    expect(r.p[0]).toBeCloseTo(20.1, 9)
    expect(r.p[1]).toBeCloseTo(31.0, 9)
  })

  it('does nothing when snapping is turned off', () => {
    expect(snap([0.17, 3.95], { walls, tol: 0.1, free: true }).p).toEqual([0.17, 3.95])
  })

  describe('to another level’s faint walls', () => {
    // A wall of the level below, running north–south at x = 20, and nothing of this level near it.
    const below = [{ id: 'c', level: 'level_low', a: [20, 0] as [number, number], b: [20, 10] as [number, number], thickness: 0.27, kind: 'external' as const }]
    const faint = [{ walls: below, label: 'Courtyard level wall' }]

    it('snaps, and says whose wall it is, from half as far as this level’s', () => {
      // 40 mm off its line: onto it, named.
      expect(snap([20.04, 5.02], { walls, faint, tol: 0.1 })).toMatchObject({ kind: 'wall', p: [20, 5.02], on: 'Courtyard level wall' })
      // 80 mm off: this level's wall would take it, a faint one doesn't.
      const off = snap([20.08, 5.0], { walls, faint, tol: 0.1 })
      expect(off.on).toBeUndefined()
      expect(off.p[0]).not.toBe(20)
      expect(snap([20.08, 5.0], { walls: below, tol: 0.1 })).toMatchObject({ kind: 'wall', p: [20, 5] })
      // A run from the left stops on it only near it, and says so.
      expect(snap([19.97, 3.0], { walls, faint, anchor: [12, 3], tol: 0.1 })).toMatchObject({ kind: 'wall', p: [20, 3], on: 'Courtyard level wall' })
      expect(snap([19.93, 3.0], { walls, faint, anchor: [12, 3], tol: 0.1 }).on).toBeUndefined()
    })

    it('gives way to this level’s walls', () => {
      // A wall end of this level and a faint one both in reach: this level's wins, unnamed.
      const near = [{ ...below[0], a: [0.2, 4.2] as [number, number], b: [0.2, 9] as [number, number] }]
      const r = snap([0.17, 4.24], { walls, faint: [{ walls: near, label: 'Courtyard level wall' }], tol: 0.1 })
      expect(r).toMatchObject({ kind: 'end', p: [0.15, 4.25] })
      expect(r.on).toBeUndefined()
      // Snapping off: neither.
      const free = snap([20.04, 5.02], { walls, faint, tol: 0.1, free: true })
      expect(free.kind).toBe('free')
      expect(free.on).toBeUndefined()
    })
  })
})
