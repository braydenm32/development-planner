// A section across a retaining wall: the finished ground runs to each of the wall's faces at the
// height it has on that side, and the step between them falls inside the wall. Sampled straight
// off the earthworks grid, the step was smeared over a cell or so, so ground held level to the
// wall was drawn dropping away (or rising) before it reached it. The example project's wall.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import type { Vec2 } from '../../lib/geom'
import { isRetaining, wallDir } from '../../plan/model'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { sectionDrawing } from '../section'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const plan = opened.plan
const finished = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey)).result.grid

/** A section 10 m long square across the wall's middle. */
function across() {
  const w = plan.walls.find(isRetaining)!
  const d = wallDir(w)
  const m: Vec2 = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]
  const n: Vec2 = [-d[1], d[0]]
  return sectionDrawing({ id: 'x', label: 'X', a: [m[0] - 5 * n[0], m[1] - 5 * n[1]], b: [m[0] + 5 * n[0], m[1] + 5 * n[1]] }, { plan, survey, terrain, finished })
}

describe('a section across a retaining wall', () => {
  const d = across()
  const wall = d.retaining[0]
  const run = d.finished.find(r => r[0][0] < wall.s0 && r[r.length - 1][0] > wall.s1)!
  const z = (s: number) => run.find(p => Math.abs(p[0] - s) < 1e-6)![1]

  it('has a point of ground at each face of the wall, and the natural ground shares them', () => {
    expect(wall).toBeDefined()
    expect(run.some(p => Math.abs(p[0] - wall.s0) < 1e-6)).toBe(true)
    expect(run.some(p => Math.abs(p[0] - wall.s1) < 1e-6)).toBe(true)
    const nat = d.natural[d.finished.indexOf(run)]
    expect(nat.map(p => p[0])).toEqual(run.map(p => p[0]))
  })

  it('runs the ground on each side level up to the wall, with the step inside it', () => {
    // The example's ground is held level each side of its wall.
    const before = run.filter(p => p[0] <= wall.s0 && p[0] > wall.s0 - 1)
    const after = run.filter(p => p[0] >= wall.s1 && p[0] < wall.s1 + 1)
    for (const p of before) expect(p[1]).toBeCloseTo(z(wall.s0), 2)
    for (const p of after) expect(p[1]).toBeCloseTo(z(wall.s1), 2)
    // A real step, about a metre, between the faces.
    expect(Math.abs(z(wall.s1) - z(wall.s0))).toBeGreaterThan(0.5)
    // And the wall stands from under the lower side to at least the higher.
    expect(wall.z0).toBeLessThan(Math.min(z(wall.s0), z(wall.s1)))
    expect(wall.z1).toBeGreaterThanOrEqual(Math.max(z(wall.s0), z(wall.s1)) - 0.01)
  })
})
