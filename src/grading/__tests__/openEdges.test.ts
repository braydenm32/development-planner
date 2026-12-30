// Retaining walls hold only their own step (Brayden, 3 Dec 2026): the level ground beside a wall
// stops in a flagged open edge, and nothing past it is dug or filled until its slopes are asked for.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import type { Plan, Wall } from '../../plan/model'
import { earthworksPlatforms } from '../../plan/platforms'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { openEdgeWall, withWallSlopes } from '../actions'
import { emptyCosts } from '../../costs/model'
import { retainingProfiles } from '../../plan/retaining'
import { impliedTotals, impliedWalls } from '../implied'
import { changeFacts } from '../previewFigures'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const ground = opened.plan.levels[0].id

/** A wall well clear of the house, with level ground 1 m below the natural ground on its low side. */
function withWall(slopes: boolean): Plan {
  const plan = opened.plan
  // 6 m behind the house's back wall, 8 m long; its low side (right, looking east) faces the house.
  const y = Math.max(...plan.walls.flatMap(w => [w.a[1], w.b[1]])) + 6
  const probe = { id: 'rw_open', level: ground, a: [2, y], b: [10, y], thickness: 0.2, kind: 'retaining' } as Wall
  return { ...plan, walls: [...plan.walls, { ...probe, retain: { high: 'left', lowLevel: lowOf(plan, probe) - 1, lowBench: 2, ...(slopes ? { slopes: true } : {}) } }] }
}

/** The natural ground at the middle of a wall (RL). */
function lowOf(plan: Plan, w: Wall): number {
  const [p] = earthworksPlatforms({ ...plan, walls: [{ ...w, retain: { high: 'left', lowLevel: 0, lowBench: 2 } }] }, survey.origin).filter(q => q.id?.startsWith('bench:'))
  const r = p.include[0]
  const cx = r.reduce((t, q) => t + q[0], 0) / r.length
  const cy = r.reduce((t, q) => t + q[1], 0) / r.length
  return terrain.grid.sample(cx, cy)
}

describe('open edges of the level ground beside a retaining wall', () => {
  it('stop the level ground in a vertical face unless its slopes are asked for', () => {
    const bench = (plan: Plan) => earthworksPlatforms(plan, survey.origin).find(p => p.id === 'bench:rw_open:right')!
    expect(bench(withWall(false)).walled).toBe('both')
    expect(bench(withWall(true)).walled).toBeUndefined()
  })

  it('dig nothing past the level ground, and are flagged but not counted', () => {
    const flat = earthFrom(terrain.grid, survey.boundary, earthInputs(withWall(false), survey))
    const sloped = earthFrom(terrain.grid, survey.boundary, earthInputs(withWall(true), survey))
    // Without the slopes only the level ground itself is cut.
    expect(flat.result.cut).toBeLessThan(sloped.result.cut)
    const open = impliedWalls(survey, flat).filter(w => w.edge === 'open')
    expect(open.length).toBeGreaterThan(0)
    expect(open.every(w => openEdgeWall(w) === 'rw_open' && w.kind === 'cut')).toBe(true)
    expect(open[0].why).toMatch(/^The level ground beside a retaining wall is cut .* Slope it from the wall's panel, or draw a wall along it$/)
    // Flagged, not built: they aren't in the totals Costs and the strip count.
    const before = impliedTotals(impliedWalls(survey, earthFrom(terrain.grid, survey.boundary, earthInputs(opened.plan, survey))))
    expect(impliedTotals(impliedWalls(survey, flat))?.count ?? 0).toBe(before?.count ?? 0)
    // Sloped, they're gone.
    expect(impliedWalls(survey, sloped).filter(w => w.edge === 'open')).toHaveLength(0)
  })

  it('aren’t walls in the before and after table either: it counts what the strip and Costs count', () => {
    const plan = withWall(false)
    const flat = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
    expect(impliedWalls(survey, flat).some(w => w.edge === 'open')).toBe(true)
    const drawn = retainingProfiles(plan, survey.origin, flat.result.grid)
    const totals = impliedTotals(impliedWalls(survey, flat))
    const f = changeFacts(plan, survey, flat, emptyCosts())
    expect(f.walls).toBe(drawn.length + (totals?.count ?? 0))
    expect(f.wallLength).toBeCloseTo(drawn.reduce((t, w) => t + w.length, 0) + (totals?.length ?? 0), 6)
    expect(f.tallestWall).toBeCloseTo(Math.max(...drawn.map(w => w.maxHeight), totals?.maxHeight ?? 0), 6)
  })

  it('Slope it sets the wall’s slopes, and the default drops the field', () => {
    const plan = withWall(false)
    const on = withWallSlopes(plan, 'rw_open', true)
    expect(on.walls.find(w => w.id === 'rw_open')!.retain!.slopes).toBe(true)
    expect('slopes' in withWallSlopes(on, 'rw_open', false).walls.find(w => w.id === 'rw_open')!.retain!).toBe(false)
    expect(openEdgeWall({ source: 'bench:wall_a:b:left' })).toBe('wall_a:b')
    expect(openEdgeWall({ source: 'pad' })).toBeNull()
  })
})
