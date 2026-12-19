import { describe, expect, it } from 'vitest'
import { META_MAX } from '../../../worker/src/projects'
import type { Vec2 } from '../../lib/geom'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { buildingOutline, planarFaces } from '../../plan/geometry'
import { floorRL, type Plan, type Wall } from '../../plan/model'
import { addLevelAbove } from '../../plan/ops'
import { ARCHIVED_PROJECTS, formatHash, NEW_PROJECT, parseHash, PROJECTS, resumeRoute } from '../../nav/route'
import { projectNumbers, projectThumbnail, totalFloorArea } from '../summary'

function site() {
  const survey = buildSurvey(parseDxf(planeSurvey()), guessRoles(analyzeLayers(parseDxf(planeSurvey()))))
  const terrain = buildTerrain(survey)
  return { survey, terrain, summary: { boundary: survey.boundary, origin: survey.origin, area: terrain.stats.area } }
}

const placed = (p: Plan): Plan => ({ ...p, placement: { e: 1008, n: 1010, rotation: 10, ffl: 83.4 } })

describe('the numbers on a project card', () => {
  it('match the numbers the app shows', () => {
    const { terrain, summary } = site()
    const plan = placed(garageFloor())
    const n = projectNumbers(summary, plan)
    // Site area: the Site panel's figure.
    expect(n.siteArea).toBe(terrain.stats.area)
    // Floor area: the Areas panel's "Floor area (outside of walls)" for the one floor.
    expect(n.floorArea).toBe(buildingOutline(planarFaces(plan.walls)).area)
    // FFL: the one floor-level helper everything else uses.
    expect(n.ffl).toBe(floorRL(plan))
  })

  it('hand check: a 10 m × 8 m box on centreline with 0.3 m walls is 10.3 × 8.3 = 85.49 m² outside', () => {
    const plan = garageFloor()
    const corners: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 8],
      [0, 8],
    ]
    plan.walls = corners.map((a, i) => ({ id: `w${i}`, level: 'level_ground', a, b: corners[(i + 1) % 4], thickness: 0.3, kind: 'external' as const }))
    plan.openings = []
    expect(totalFloorArea(plan)).toBeCloseTo(85.49, 9)
  })

  it('adds the floors up, each as the Areas panel works it out', () => {
    const { plan } = addLevelAbove(placed(garageFloor()))
    const perLevel = plan.levels.map(l => buildingOutline(planarFaces(plan.walls.filter(w => w.level === l.id))).area)
    expect(perLevel).toHaveLength(2)
    expect(totalFloorArea(plan)).toBeCloseTo(perLevel[0] + perLevel[1], 9)
  })

  it('leaves out a courtyard the walls close in, as the Areas panel does', () => {
    const plan = garageFloor()
    // A 10 × 8 m box of 300 mm walls with a 4 × 3 m space in it, joined by a stud wall, with a lawn in it.
    const ring = (id: string, x0: number, y0: number, x1: number, y1: number) => {
      const c: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
      return c.map((a, i) => ({ id: `${id}${i}`, level: 'level_ground', a, b: c[(i + 1) % 4], thickness: 0.3, kind: 'external' as const }))
    }
    plan.walls = [...ring('w', 0, 0, 10, 8), ...ring('y', 3, 3, 7, 6), { id: 'link', level: 'level_ground', a: [3, 3], b: [3, 0], thickness: 0.11, kind: 'internal' }]
    plan.openings = []
    plan.rooms = [{ id: 'r', level: 'level_ground', name: 'Living', at: [1, 4] }]
    plan.areas = [{ id: 'lawn', level: 'level_ground', name: 'Lawn', kind: 'garden', pts: [[3.5, 3.5], [6.5, 3.5], [6.5, 5.5], [3.5, 5.5]] }]
    // 10.3 × 8.3 less 3.7 × 2.7 to the courtyard side of its walls.
    expect(totalFloorArea(plan)).toBeCloseTo(10.3 * 8.3 - 3.7 * 2.7, 9)
  })

  it('leave out what isn’t known yet', () => {
    expect(projectNumbers(null, null)).toEqual({ siteArea: null, floorArea: null, ffl: null })
  })
})

describe('the card thumbnail', () => {
  it('draws the block and the house, north up, inside a 100-unit box', () => {
    const { summary } = site()
    const t = projectThumbnail(summary, placed(garageFloor()))!
    const [, , w, h] = t.viewBox.split(' ').map(Number)
    expect(Math.max(w, h)).toBeCloseTo(100, 0)
    const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number)
    for (const v of [...nums(t.block), ...nums(t.house)]) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(100)
    }
    expect(t.block.startsWith('M')).toBe(true)
    expect(t.block.endsWith('Z')).toBe(true)
    expect(t.house.match(/M/g)).toHaveLength(1)
    // Small enough to sit in the project index.
    expect(JSON.stringify(t).length).toBeLessThan(2000)
  })

  it('keeps a project’s summary well inside what the cloud takes, even for a made-up extreme', () => {
    // A 200 m × 150 m block whose north side follows a winding creek in 4,000 points.
    const boundary: Vec2[] = [
      [0, 0],
      [200, 0],
    ]
    for (let i = 0; i <= 4000; i++) boundary.push([200 - i / 20, 150 + 3 * Math.sin(i * 0.9) + 2 * Math.sin(i * 0.37) + 1.5 * Math.cos(i * 2.3)])
    // A four-storey house, each floor 30 m × 24 m with every side stepped 60 times: 1,920 outside walls.
    const step = (i: number) => (i % 2) * 0.6
    const floor = (level: string): Wall[] => {
      const pts: Vec2[] = []
      for (let i = 0; i < 60; i++) pts.push([i * 0.5, step(i)], [(i + 1) * 0.5, step(i)])
      for (let i = 0; i < 60; i++) pts.push([30 + step(i), i * 0.4], [30 + step(i), (i + 1) * 0.4])
      for (let i = 0; i < 60; i++) pts.push([30 - i * 0.5, 24 + step(i)], [30 - (i + 1) * 0.5, 24 + step(i)])
      for (let i = 0; i < 60; i++) pts.push([step(i), 24 - i * 0.4], [step(i), 24 - (i + 1) * 0.4])
      const ring = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1])
      return ring.map((a, i) => ({ id: `${level}_${i}`, level, a, b: ring[(i + 1) % ring.length], thickness: 0.3, kind: 'external' }))
    }
    const levels = [0, 1, 2, 3].map(l => ({ id: `level_${l}`, name: `Level ${l}`, elevation: l * 3, height: 2.7 }))
    const plan: Plan = { ...garageFloor(), levels, walls: levels.flatMap(l => floor(l.id)), openings: [], rooms: [], areas: [], placement: { e: 60, n: 60, rotation: 13, ffl: 84 } }
    expect(plan.walls).toHaveLength(1920)
    const site = { boundary, origin: [0, 0] as Vec2, area: 30000 }
    // Every field at its longest: a 200-letter name, a long file name, big numbers.
    const meta = { name: 'x'.repeat(200), created: 1.8e12, updated: 1.8e12, edits: 999999, archived: false, surveyFileName: `${'y'.repeat(250)}.dxf`, thumbnail: projectThumbnail(site, plan), numbers: projectNumbers(site, plan), id: 'p_0123456789abcdef', revision: 999999 }
    const size = new TextEncoder().encode(JSON.stringify(meta)).byteLength
    expect(size).toBeGreaterThan(15_000)
    // The Worker refuses a summary over META_MAX: this leaves more than three times the room.
    expect(size * 3).toBeLessThan(META_MAX)
  })

  it('draws the block alone before there is a plan, and nothing without a survey', () => {
    const { summary } = site()
    expect(projectThumbnail(summary, null)?.house).toBe('')
    expect(projectThumbnail(null, null)).toBeNull()
  })
})

describe('Projects addresses', () => {
  it('reads back the home, its archived filter and the new-project screen as they are written', () => {
    for (const [r, show] of [[PROJECTS, undefined], [ARCHIVED_PROJECTS, 'archived'], [NEW_PROJECT, 'new']] as const) {
      expect(parseHash(formatHash(r))).toEqual(r)
      expect(r.kind === 'projects' && r.show).toBe(show)
    }
    expect(formatHash(PROJECTS)).toBe('#/projects')
    expect(formatHash(ARCHIVED_PROJECTS)).toBe('#/projects/archived')
    expect(formatHash(NEW_PROJECT)).toBe('#/projects/new')
  })

  it('opens a project where it was left, or on Design › Plan', () => {
    expect(resumeRoute(undefined)).toEqual({ kind: 'app', area: 'design', tab: 'plan', view: 'plan' })
    expect(resumeRoute('#/earthworks/cut-fill?view=plan&level=level_ground')).toEqual({ kind: 'app', area: 'design', tab: 'ground', item: 'levelling', view: 'plan', level: 'level_ground' })
    // Left in 3D, it opens on the same tab's plan: the 3D view is built only when asked for.
    expect(resumeRoute('#/earthworks/cut-fill?view=3d&level=level_ground')).toEqual({ kind: 'app', area: 'design', tab: 'ground', item: 'levelling', view: 'plan', level: 'level_ground' })
    // The old Site › 3D opens on Site › Block's plan, its Show menu left for the 3D view.
    expect(resumeRoute('#/site/3d?view=3d')).toEqual({ kind: 'app', area: 'site', tab: 'block', view: 'plan' })
    expect(resumeRoute('#/site/sun?view=3d')).toEqual({ kind: 'app', area: 'site', tab: 'sun', view: 'plan' })
    // a place the menu no longer has, or the home itself, falls back
    expect(resumeRoute('#/gone/away')).toEqual(resumeRoute(undefined))
    expect(resumeRoute('#/projects')).toEqual(resumeRoute(undefined))
  })
})
