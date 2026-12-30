// Retaining walls on the elevations (CE-03): one in front of the house is drawn as its face, from the
// lower ground to its top as its panel works it out, with the ground it holds back along its top, and
// painted in the retaining wall's style. One behind the house's face nearest us is left off: the
// ground drawn is that face's, so it would float above it (share-14). The example's wall runs beside
// and behind its house; here it's also moved out in front.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { isRetaining, type Plan } from '../../plan/model'
import { retainingProfile, topAt } from '../../plan/retaining'
import { levelOutlines } from '../../plan/roof'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { elevationDrawing, SIDES, type ElevationDrawing } from '../elevation'
import { paintDrawing, type Painter } from '../paint'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const example = opened.plan
const drawings = (plan: Plan) => {
  const finished = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey)).result.grid
  return { finished, all: SIDES.map(side => elevationDrawing(side, { plan, survey, terrain, finished })) }
}
const retaining = (d: ElevationDrawing) => d.shapes.filter(s => s.kind === 'retaining')
// The same wall, moved to stand 2 m clear in front of the house's face of the plan's top side, along it.
const xs = example.levels.flatMap(l => levelOutlines(example.walls.filter(w => w.level === l.id && !isRetaining(w))).flat())
const [x0, x1] = [Math.min(...xs.map(p => p[0])), Math.max(...xs.map(p => p[0]))]
const y1 = Math.max(...xs.map(p => p[1]))
const plan: Plan = { ...example, walls: example.walls.map(w => (isRetaining(w) ? { ...w, a: [x0 + 1, y1 + 2], b: [x1 - 1, y1 + 2] } : w)) }

describe('retaining walls on the elevations', () => {
  const { finished, all } = drawings(plan)
  const walls = all.flatMap(retaining)

  it('draws a wall in front of the house on that side only', () => {
    expect(plan.walls.some(isRetaining)).toBe(true)
    expect(all.map(d => retaining(d).length).sort()).toEqual([0, 0, 0, plan.walls.filter(isRetaining).length])
  })

  it('leaves off the example’s wall, which stands behind the house’s nearest face on every side', () => {
    expect(example.walls.some(isRetaining)).toBe(true)
    expect(drawings(example).all.map(d => retaining(d).length)).toEqual([0, 0, 0, 0])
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
