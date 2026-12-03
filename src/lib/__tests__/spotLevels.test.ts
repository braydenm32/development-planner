import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseDxf } from '../dxf'
import { readLandXml } from '../landxml'
import { readPointsCsv } from '../pointsCsv'
import { analyzeLayers, buildSurvey, guessRoles, type Survey } from '../survey'
import { buildTerrain, SPOT_REACH, SPOT_TOLERANCE } from '../terrain'
import { plane, planeSurvey, point } from './fixtures'

/** The plane block with one spot level sitting `bump` metres above the contours around it. */
function bumpedSurvey(bump: number) {
  const text = planeSurvey().replace('0\nENDSEC\n0\nEOF', `${point('SPOTS', [1012, 1020, plane(12, 20) + bump])}\n0\nENDSEC\n0\nEOF`)
  const doc = parseDxf(text)
  return buildSurvey(doc, guessRoles(analyzeLayers(doc)))
}

describe('spot levels the smoothing pulls away from', () => {
  it('a spot missed by more than 50 mm is set to the average of the survey and the smoothed ground', () => {
    const survey = bumpedSurvey(0.4)
    const s = survey.levels.find(p => Math.abs(p.z - (plane(12, 20) + 0.4)) < 1e-9)!
    const smoothed = buildTerrain(survey, { honourSpots: false }).grid.sample(s.x, s.y)
    const honoured = buildTerrain(survey).grid.sample(s.x, s.y)
    expect(Math.abs(smoothed - s.z)).toBeGreaterThan(SPOT_TOLERANCE)
    expect(honoured).toBeCloseTo((smoothed + s.z) / 2, 3)
  })

  it('blends the change out smoothly and leaves the ground further away alone', () => {
    const survey = bumpedSurvey(0.4)
    const s = survey.levels.find(p => Math.abs(p.z - (plane(12, 20) + 0.4)) < 1e-9)!
    const a = buildTerrain(survey, { honourSpots: false }).grid
    const b = buildTerrain(survey).grid
    // Nothing moves past the blend distance.
    for (const [dx, dy] of [[SPOT_REACH + 0.3, 0], [0, -(SPOT_REACH + 0.3)], [-(SPOT_REACH + 0.5), SPOT_REACH]]) {
      expect(b.sample(s.x + dx, s.y + dy)).toBeCloseTo(a.sample(s.x + dx, s.y + dy), 6)
    }
    // And the change falls away steadily from the spot: no step.
    let last = Infinity
    for (let d = 0; d <= SPOT_REACH; d += 0.25) {
      const lift = b.sample(s.x + d, s.y) - a.sample(s.x + d, s.y)
      expect(lift).toBeLessThanOrEqual(last + 1e-6)
      expect(lift).toBeGreaterThanOrEqual(-1e-6)
      last = lift
    }
  })

  it('a spot already within 50 mm is left as it is', () => {
    const survey = bumpedSurvey(0)
    const a = buildTerrain(survey, { honourSpots: false }).grid
    const b = buildTerrain(survey).grid
    expect(Array.from(b.z)).toEqual(Array.from(a.z))
  })
})

describe('spot levels close together', () => {
  /** A made-up survey of spot levels only, on a rectangular lot from (0, 0) to (w, h). */
  const spotsOnly = (w: number, h: number, levels: [number, number, number][]): Survey => ({
    origin: [0, 0],
    boundary: [[0, 0], [w, 0], [w, h], [0, h]],
    boundaryIsGuess: false,
    contours: [],
    levels: levels.map(([x, y, z]) => ({ x, y, z, layer: 'SPOTS' })),
    reference: [],
    warnings: [],
  })

  it('the top and foot of a wall do not dig a hollow in front of it or raise a hump behind', () => {
    // A made-up 30 x 40 m lot, flat at RL 50.0 south of a 1 m wall along y = 20 and at 51.0 north
    // of it: spots every 5 m, and the foot and top of the wall shot 0.3 m apart every 2 m along it.
    const pts: [number, number, number][] = []
    for (let x = 0; x <= 30; x += 5) for (const y of [0, 5, 10, 15, 25, 30, 35, 40]) pts.push([x, y, y < 20 ? 50 : 51])
    for (let x = 0; x <= 30; x += 2) pts.push([x, 19.85, 50], [x, 20.15, 51])
    const survey = spotsOnly(30, 40, pts)
    const off = buildTerrain(survey, { honourSpots: false })
    const on = buildTerrain(survey)
    // Before, 1 m in front of the wall read 49.87 and 1 m behind 51.14; the lowest RL 49.67 and the mean slope 5.7%.
    for (let x = 3; x <= 27; x += 2) {
      expect(on.grid.sample(x, 19)).toBeCloseTo(50, 2)
      expect(on.grid.sample(x, 21)).toBeCloseTo(51, 2)
    }
    expect(on.stats.minRL).toBeCloseTo(off.stats.minRL, 2)
    expect(on.stats.maxRL).toBeCloseTo(off.stats.maxRL, 2)
    expect(on.stats.meanSlopePct).toBeCloseTo(off.stats.meanSlopePct, 1)
  })

  it('a dense, noisy points file keeps the slope it has', () => {
    // A made-up 30 x 30 m plane falling 11.2%, shot by 9,000 points (10 a square metre) each up to
    // 0.1 m off. Before, the pull towards each point fought its neighbours': the mean slope read
    // 42% (12% without the pull), over the 15% that asks for a geotechnical report.
    let seed = 7
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
    const pts: [number, number, number][] = []
    for (let k = 0; k < 9000; k++) {
      const x = rand() * 30
      const y = rand() * 30
      pts.push([x, y, 60 + 0.112 * y + (rand() - 0.5) * 0.2])
    }
    const survey = spotsOnly(30, 30, pts)
    const off = buildTerrain(survey, { honourSpots: false })
    const on = buildTerrain(survey)
    expect(on.stats.meanSlopePct).toBeLessThan(15)
    expect(Math.abs(on.stats.meanSlopePct - off.stats.meanSlopePct)).toBeLessThan(1)
    expect(Math.abs(on.stats.maxSlopePct - off.stats.maxSlopePct)).toBeLessThan(2)
    let spike = 0
    for (let n = 0; n < on.grid.z.length; n++) spike = Math.max(spike, Math.abs(on.grid.z[n] - off.grid.z[n]))
    expect(spike).toBeLessThan(0.1)
  })

  it('a mound shot by several spots that agree is still pulled halfway back to them', () => {
    // The plane block with a made-up mound: its top 0.8 m above the plane, four spots round it 0.8 m away 0.2 m above.
    const mound: [number, number, number][] = [
      [12, 20, 0.8],
      [12.8, 20, 0.2],
      [11.2, 20, 0.2],
      [12, 20.8, 0.2],
      [12, 19.2, 0.2],
    ]
    const extra = mound.map(([x, y, up]) => point('SPOTS', [1000 + x, 1000 + y, plane(x, y) + up])).join('\n')
    const doc = parseDxf(planeSurvey().replace('0\nENDSEC\n0\nEOF', `${extra}\n0\nENDSEC\n0\nEOF`))
    const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
    const top = survey.levels.find(p => Math.abs(p.z - (plane(12, 20) + 0.8)) < 1e-9)!
    const smoothed = buildTerrain(survey, { honourSpots: false }).grid.sample(top.x, top.y)
    const honoured = buildTerrain(survey).grid.sample(top.x, top.y)
    expect(top.z - smoothed).toBeGreaterThan(0.15)
    // 0.28 m below the top before honouring, 0.14 m after, before and after the fix for spots that disagree.
    expect(top.z - honoured).toBeCloseTo((top.z - smoothed) / 2, 2)
  })
})

describe('Steepest', () => {
  const sample = (n: string) => readFileSync(new URL(`../../../samples/${n}`, import.meta.url), 'utf8')
  const fromRecord = (r: { dxfText: string; roles: Parameters<typeof buildSurvey>[1] }) => buildSurvey(parseDxf(r.dxfText), r.roles)
  const steepest = (s: ReturnType<typeof buildSurvey>, honourSpots = true) => buildTerrain(s, { honourSpots }).stats.maxSlopePct

  it('reads about the same for the same ground from a DXF, a points CSV and LandXML', () => {
    const doc = parseDxf(sample('sample-block.dxf'))
    const dxf = steepest(buildSurvey(doc, guessRoles(analyzeLayers(doc))))
    const csv = steepest(fromRecord(readPointsCsv('sample-block.csv', sample('sample-block.csv'))))
    const xml = steepest(fromRecord(readLandXml('sample-block.xml', sample('sample-block.xml'))))
    // The sample block is a steady fall of about 18%; a single-cell spike along the edge of the
    // CSV's scattered points used to read 56%.
    expect(Math.abs(csv - dxf)).toBeLessThan(5)
    expect(Math.abs(xml - dxf)).toBeLessThan(5)
  })

  it('one spot level pinned back into the ground barely moves it', () => {
    const survey = bumpedSurvey(0.4)
    expect(Math.abs(steepest(survey) - steepest(survey, false))).toBeLessThan(2)
  })
})
