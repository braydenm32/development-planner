// Retaining walls on the elevations (CE-03): the example's wall is drawn as its face, from the lower
// ground to its top as its panel works it out, with the ground it holds back along its top, and
// painted in the retaining wall's style.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { isRetaining } from '../../plan/model'
import { retainingProfile, topAt } from '../../plan/retaining'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { elevationDrawing, SIDES } from '../elevation'
import { paintDrawing, type Painter } from '../paint'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const plan = opened.plan
const finished = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey)).result.grid

describe('retaining walls on the elevations', () => {
  const all = SIDES.map(side => elevationDrawing(side, { plan, survey, terrain, finished }))
  const walls = all.flatMap(d => d.shapes.filter(s => s.kind === 'retaining'))

  it('draws the example’s wall on the sides that see it along its length', () => {
    expect(plan.walls.some(isRetaining)).toBe(true)
    expect(walls.length).toBeGreaterThan(0)
  })

  it('stands each from the lower ground to its top, as the wall’s panel works them out', () => {
    const w = plan.walls.find(isRetaining)!
    const prof = retainingProfile(w, plan, survey.origin, finished)
    const tops = prof.samples.map(x => topAt(w, x))
    const lows = prof.samples.map(x => Math.min(x.left, x.right))
    for (const s of walls) {
      if (s.kind !== 'retaining') continue
      const zs = s.pts.map(p => p[1])
      expect(Math.max(...zs)).toBeLessThanOrEqual(Math.max(...tops) + 1e-6)
      expect(Math.min(...zs)).toBeGreaterThanOrEqual(Math.min(...lows) - 1e-6)
      // The earth it holds is at most its top.
      for (const h of s.held) expect(h[1]).toBeLessThanOrEqual(Math.max(...tops) + 1e-6)
    }
  })

  it('paints them in the retaining walls’ style', () => {
    const d = all.find(x => x.shapes.some(s => s.kind === 'retaining'))!
    const styles: string[] = []
    const p = { shape: (_: unknown, st: string) => styles.push(st), line: () => {}, text: () => {}, measure: () => 10, unit: 1, size: { title: 10, label: 8, small: 6 } } as unknown as Painter
    paintDrawing(p, d, 0, 0, 20)
    expect(styles).toContain('retaining')
  })
})
