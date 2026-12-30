// Spot levels alone (the made-up sample block as CSV and LandXML) get contours drawn from the
// ground they make, every 0.5 m with the whole metres major; a DXF with its own keeps those.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { convexHull, pointInPolygon, type Vec2 } from '../geom'
import { contoursFromGrid, labelsContour, MADE_LAYER, madeContoursText, madeInterval, withMadeContours } from '../madeContours'
import { readLandXml } from '../landxml'
import { readPointsCsv } from '../pointsCsv'
import { foundText } from '../../safety/readBack'
import { readSite, readSurvey } from '../../safety/files'
import { dxf, lwpolyline, point } from './fixtures'
import { analyzeLayers, buildSurvey, guessRoles, type Survey } from '../survey'
import { buildTerrain, Heightfield } from '../terrain'
import { parseDxf } from '../dxf'
import { planDxf } from '../../export/planDxf'
import { contourInterval } from '../../plan/finishedContours'
import { planSetPdf } from '../../share/plans'
import { emptyPlan } from '../../plan/model'

const sample = (ext: string) => readFileSync(new URL(`../../../samples/sample-block.${ext}`, import.meta.url), 'utf8')

describe('contours made from spot levels', () => {
  const csv = readSite(readPointsCsv('sample-block.csv', sample('csv')))

  it('draws them every 0.5 m over the block, the whole metres major', () => {
    const { survey, terrain } = csv
    expect(survey.madeContours).toEqual({ minor: 0.5, major: 1 })
    expect(survey.contours.length).toBeGreaterThan(5)
    for (const c of survey.contours) {
      expect(c.layer).toBe(MADE_LAYER)
      expect(Math.abs(c.z * 2 - Math.round(c.z * 2))).toBeLessThan(1e-9)
      expect(c.major).toBe(Number.isInteger(c.z))
      expect(c.pts.every(p => p[2] === c.z)).toBe(true)
    }
    const zs = new Set(survey.contours.map(c => c.z))
    // Every half metre between the lowest and highest ground on the block.
    for (let z = Math.ceil(terrain.stats.minRL * 2) / 2; z <= terrain.stats.maxRL - 0.1; z += 0.5) expect(zs.has(z), `RL ${z}`).toBe(true)
    // Each line lies at its level on the ground it was drawn from.
    for (const c of survey.contours)
      for (const [x, y] of c.pts.filter(([x, y]) => pointInPolygon(x, y, survey.boundary))) expect(terrain.grid.sample(x, y)).toBeCloseTo(c.z, 1)
  })

  it('says they were drawn here, not found in the file', () => {
    expect(foundText(csv.survey)).toMatch(/spot levels and the boundary \(contours worked out from the levels, not surveyed\)$/)
    expect(foundText(csv.survey)).not.toMatch(/\d+ contours/)
  })

  it('does the same for LandXML points', () => {
    const xml = readSite(readLandXml('sample-block.xml', sample('xml')))
    expect(xml.survey.madeContours).toBeTruthy()
    expect(xml.survey.contours.length).toBeGreaterThan(5)
    expect(xml.survey.contours.some(c => c.major)).toBe(true)
  })

  it('leaves a DXF with contours of its own as it is', () => {
    const dxf = readSite(readSurvey('sample-block.dxf', sample('dxf')))
    expect(dxf.survey.madeContours).toBeUndefined()
    expect(dxf.survey.contours.every(c => c.layer !== MADE_LAYER)).toBe(true)
  })

  it('draws them for a DXF of spot levels only too, and the site plan says where they came from', () => {
    // A made-up block falling 3 m to the south-west, levelled on a 4 m grid of points.
    const ents: string[] = []
    for (let x = 0; x <= 24; x += 4) for (let y = 0; y <= 32; y += 4) ents.push(point('SPOT_LEVELS', [2000 + x, 3000 + y, 50 + x * 0.05 + y * 0.06]))
    ents.push(lwpolyline('LOT_BOUNDARY', [[2000, 3000], [2000, 3032], [2024, 3032], [2024, 3000], [2000, 3000]]))
    const dxfText = dxf(ents)
    const { survey, terrain } = readSite({ fileName: 'points.dxf', dxfText, roles: guessRoles(analyzeLayers(parseDxf(dxfText))) })
    expect(survey.madeContours).toEqual({ minor: 0.5, major: 1 })
    expect(new Set(survey.contours.map(c => c.z))).toEqual(new Set([50.5, 51, 51.5, 52, 52.5, 53]))
    const pdf = new TextDecoder('latin1').decode(
      planSetPdf({ plan: emptyPlan({ e: 2010, n: 3010, rotation: 0, ffl: 52 }), survey, siteArea: terrain.stats.area, earthworks: null, up: 'house', paper: 'A3', title: 'Points', date: '30 November 2026', leaveOut: ['floor:level_ground'] }),
    )
    expect(pdf).toContain('(Contours, not surveyed) Tj')
    expect(pdf).toContain('(worked out from the spot levels) Tj')
    // A survey with contours of its own doesn't say it.
    const own = readSite(readSurvey('sample-block.dxf', sample('dxf')))
    const ownPdf = new TextDecoder('latin1').decode(planSetPdf({ plan: emptyPlan({ e: own.survey.origin[0] + 10, n: own.survey.origin[1] + 10, rotation: 0, ffl: 40 }), survey: own.survey, siteArea: own.terrain.stats.area, earthworks: null, up: 'house', paper: 'A3', title: 'Own', date: '30 November 2026', leaveOut: ['floor:level_ground'] }))
    expect(ownPdf).not.toContain('from the spot levels')
  })

  it('spaces them by the fall of the block: closer on a gentle one, wider on a steep one', () => {
    expect(madeInterval(0.6)).toEqual({ minor: 0.1, major: 0.5 })
    expect(madeInterval(1.8)).toEqual({ minor: 0.25, major: 0.5 })
    expect(madeInterval(5)).toEqual({ minor: 0.5, major: 1 })
    expect(madeInterval(30)).toEqual({ minor: 1, major: 5 })
    expect(madeInterval(60)).toEqual({ minor: 2, major: 10 })
  })

  it('makes none on dead level ground', () => {
    const flat = { ...csv.terrain.grid, z: new Float32Array(csv.terrain.grid.z.length).fill(10) } as typeof csv.terrain.grid
    expect(contoursFromGrid(flat, csv.survey).contours).toEqual([])
  })
})

/** A survey of points only, on the ground f makes: every `step` metres over w by h, moved about by up to `scatter`, with an outline when given. */
function pointsOnly(w: number, h: number, step: number, f: (x: number, y: number) => number, { scatter = 0, boundary }: { scatter?: number; boundary?: Vec2[] } = {}): Survey {
  let seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * scatter
  const ents: string[] = []
  for (let x = 0; x <= w; x += step)
    for (let y = 0; y <= h; y += step) {
      const [a, b] = [x + random(), y + random()]
      ents.push(point('SPOT_LEVELS', [2000 + a, 3000 + b, Math.round(f(a, b) * 1000) / 1000]))
    }
  if (boundary) ents.push(lwpolyline('LOT_BOUNDARY', boundary.map(([x, y]): Vec2 => [2000 + x, 3000 + y]), 0, true))
  const doc = parseDxf(dxf(ents))
  return buildSurvey(doc, guessRoles(analyzeLayers(doc)))
}

/** How many times the way from a to b crosses the lines at z: an odd number when they are on different sides of that level. */
function crossings(survey: Survey, z: number, a: Vec2, b: Vec2): number {
  const side = (p: Vec2, q: Vec2, r: Vec2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  let n = 0
  for (const c of survey.contours) {
    if (c.z !== z) continue
    for (let i = 0; i + 1 < c.pts.length; i++) {
      const p: Vec2 = [c.pts[i][0], c.pts[i][1]]
      const q: Vec2 = [c.pts[i + 1][0], c.pts[i + 1][1]]
      if (side(a, b, p) > 0 !== side(a, b, q) > 0 && side(p, q, a) > 0 !== side(p, q, b) > 0) n++
    }
  }
  return n
}

const hilly = (x: number, y: number) => 30 + 2 * Math.sin(x / 6) + 1.5 * Math.cos(y / 7)

describe('made contours lie where the points say', () => {
  it('a plane gives straight, evenly spaced lines', () => {
    // Falls 1 in 10 along x: lines at every half metre are 5 m apart and run straight up the block.
    const read = pointsOnly(40, 30, 5, x => 50.2 + x * 0.1)
    const { contours } = withMadeContours(read, buildTerrain(read).grid)
    expect(contours.map(c => c.z)).toEqual([50.5, 51, 51.5, 52, 52.5, 53, 53.5, 54])
    for (const c of contours) {
      for (const [x] of c.pts) expect(Math.abs(x + read.origin[0] - 2000 - (c.z - 50.2) * 10)).toBeLessThan(0.01)
      const ys = c.pts.map(p => p[1])
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(30, 3)
    }
  })

  it('never passes the wrong side of a point', () => {
    for (const read of [pointsOnly(20, 30, 4, hilly, { scatter: 2 }), pointsOnly(60, 70, 5, (x, y) => 30 + x * 0.1 + Math.sin(y / 9), { scatter: 3 }), pointsOnly(24, 32, 2, (x, y) => hilly(x, y) + (x > 11 ? 0.8 : 0), { scatter: 1 })]) {
      const { grid } = buildTerrain(read)
      const made = withMadeContours(read, grid)
      const { minor } = made.madeContours!
      const pts = made.levels
      // Every point against one in the middle, so no ray runs along the edge the lines stop at.
      const mid = pts.reduce((m, p) => (Math.hypot(p.x - 13, p.y - 17) < Math.hypot(m.x - 13, m.y - 17) ? p : m))
      const zs = [...new Set(made.contours.map(c => c.z))]
      let checked = 0
      for (const z of zs)
        for (const a of pts) {
          const b = mid
          // A point within a centimetre or so of the level can be in a loop too small to draw (under two grid cells round).
          if (a === b || Math.abs(a.z - z) < 0.015 || Math.abs(b.z - z) < 0.015) continue
          const across = crossings(made, z, [a.x, a.y], [b.x, b.y]) % 2 === 1
          expect(across, `RL ${z} between ${a.z} and ${b.z}`).toBe(a.z > z !== b.z > z)
          checked++
        }
      expect(checked).toBeGreaterThan(100)
      expect(minor).toBe(0.5)
    }
  })

  it('stops where the points stop, however much further the block goes', () => {
    const read = pointsOnly(20, 30, 4, (x, y) => 30 + x * 0.1 + y * 0.05, { boundary: [[-15, -15], [35, -15], [35, 45], [-15, 45]] })
    const made = withMadeContours(read, buildTerrain(read).grid)
    expect(made.contours.length).toBeGreaterThan(3)
    const hull = convexHull(read.levels.map((p): Vec2 => [p.x, p.y]))
    for (const c of made.contours)
      for (const [x, y] of c.pts)
        hull.forEach((p, i) => {
          const q = hull[(i + 1) % hull.length]
          const off = ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / Math.hypot(q[0] - p[0], q[1] - p[1])
          expect(off).toBeGreaterThan(-1e-6)
        })
  })

  it('gives a gently sloping block lines to read, at least one of them labelled', () => {
    for (const fall of [0.25, 0.45, 0.7, 1.2, 2]) {
      const read = pointsOnly(24, 32, 4, x => 20.03 + (x / 24) * fall)
      const { contours, madeContours } = withMadeContours(read, buildTerrain(read).grid)
      expect(new Set(contours.map(c => c.z)).size, `${fall} m of fall`).toBeGreaterThanOrEqual(2)
      expect(contours.some(c => c.major), `${fall} m of fall`).toBe(true)
      // Cut and fill draws the finished ground at the same step.
      expect(contourInterval({ contours, madeContours })).toEqual(madeContours)
    }
  })

  it('draws no more than 50 levels, on the steepest block or for one mistyped RL', () => {
    for (const range of [0.2, 3, 19, 39, 99, 101, 400, 4500]) {
      const { minor, major } = madeInterval(range)
      expect(range / minor).toBeLessThanOrEqual(50)
      expect(major).toBeGreaterThan(minor)
    }
  })
})

describe('made contours change nothing the app calculates', () => {
  it('leaves the ground, its levels, slopes and volumes exactly as they were', () => {
    const saved = readPointsCsv('sample-block.csv', sample('csv'))
    const read = buildSurvey(parseDxf(saved.dxfText), saved.roles)
    const before = buildTerrain(read)
    const heights = Float32Array.from(before.grid.z)
    const made = withMadeContours(read, before.grid)
    expect(made.contours.length).toBeGreaterThan(0)
    // Making them doesn't touch the ground they are made from, nor the survey read.
    expect(before.grid.z).toEqual(heights)
    expect(read.contours).toEqual([])
    // And ground built from the survey that has them is the same ground, to the last bit.
    const after = buildTerrain(made)
    expect(after.grid.z).toEqual(heights)
    expect(after.stats).toEqual(before.stats)
    expect({ ...made, contours: [], madeContours: undefined }).toEqual({ ...read, madeContours: undefined })
  })

  it('a project saved before they existed shows them without importing again', () => {
    // What a project holds is the file and its layers' roles, nothing about contours.
    const saved = JSON.parse(JSON.stringify(readPointsCsv('sample-block.csv', sample('csv'))))
    expect(JSON.stringify(saved)).not.toMatch(/contour/i)
    expect(readSite(saved).survey.contours.length).toBeGreaterThan(5)
  })
})

describe('made contours are quick', () => {
  const timed = (survey: Survey, grid: Heightfield) => {
    let best = Infinity
    for (let i = 0; i < 5; i++) {
      const t = performance.now()
      withMadeContours(survey, grid)
      best = Math.min(best, performance.now() - t)
    }
    return best
  }
  it('takes under 50 ms for an ordinary block, and stays capped on a very large one', () => {
    const block = pointsOnly(24, 36, 3, hilly, { scatter: 1 })
    expect(timed(block, buildTerrain(block).grid)).toBeLessThan(50)
    // A million grid points: traced over a small part of them.
    const big = pointsOnly(1000, 1000, 25, (x, y) => 30 + x * 0.05 + 10 * Math.sin(y / 90))
    const { grid } = buildTerrain(big, { cellSize: 1 })
    expect(grid.nx * grid.ny).toBeGreaterThan(1_000_000)
    expect(timed(big, grid)).toBeLessThan(1000)
    expect(withMadeContours(big, grid).contours.length).toBeGreaterThan(10)
  })
})

describe('what is said of made contours', () => {
  const made = readSite(readPointsCsv('sample-block.csv', sample('csv'))).survey
  it('writes no number on a loop smaller than the number', () => {
    const loop = (r: number) => ({ layer: MADE_LAYER, z: 63, major: true, pts: [0, 1, 2, 3, 4].map((k): [number, number, number] => [r * Math.cos((k * Math.PI) / 2), r * Math.sin((k * Math.PI) / 2), 63]) })
    expect(labelsContour(made, loop(0.3))).toBe(false)
    expect(labelsContour(made, loop(3))).toBe(true)
    // The file's own contours are labelled as they always were.
    expect(labelsContour({ ...made, madeContours: undefined }, loop(0.3))).toBe(true)
  })
  it('names the step, and that they were not surveyed', () => {
    expect(madeContoursText(made)).toBe('Contours every 500 mm, worked out from the spot levels, not surveyed')
  })
  it('goes on a layer of its own in the DXF', () => {
    const layers = (survey: Survey) => new Set(parseDxf(planDxf({ plan: emptyPlan({ e: 0, n: 0, rotation: 0, ffl: 45 }), survey, title: 'Points' })).entities.map(e => e.layer))
    expect(layers(made)).toContain('CONTOURS-FROM-SPOT-LEVELS')
    expect(layers(made)).not.toContain('CONTOURS-EXISTING')
    const own = readSite(readSurvey('sample-block.dxf', sample('dxf'))).survey
    expect(layers(own)).toContain('CONTOURS-EXISTING')
    expect(layers(own)).not.toContain('CONTOURS-FROM-SPOT-LEVELS')
  })
})
