// Spot levels alone (the made-up sample block as CSV and LandXML) get contours drawn from the
// ground they make, every 0.5 m with the whole metres major; a DXF with its own keeps those.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pointInPolygon } from '../geom'
import { contoursFromGrid, MADE_LAYER, madeInterval } from '../madeContours'
import { readLandXml } from '../landxml'
import { readPointsCsv } from '../pointsCsv'
import { foundText } from '../../safety/readBack'
import { readSite, readSurvey } from '../../safety/files'
import { dxf, lwpolyline, point } from './fixtures'
import { analyzeLayers, guessRoles } from '../survey'
import { parseDxf } from '../dxf'
import { planSetPdf } from '../../share/plans'
import { emptyPlan } from '../../plan/model'

const sample = (ext: string) => readFileSync(new URL(`../../../samples/sample-block.${ext}`, import.meta.url), 'utf8')

describe('contours made from spot levels', () => {
  const csv = readSite(readPointsCsv('sample-block.csv', sample('csv')))

  it('draws them every 0.5 m over the block, the whole metres major', () => {
    const { survey, terrain } = csv
    expect(survey.madeContours).toBe(true)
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
    expect(foundText(csv.survey)).toMatch(/spot levels and the boundary \(contours drawn from the levels\)$/)
    expect(foundText(csv.survey)).not.toMatch(/\d+ contours/)
  })

  it('does the same for LandXML points', () => {
    const xml = readSite(readLandXml('sample-block.xml', sample('xml')))
    expect(xml.survey.madeContours).toBe(true)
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
    expect(survey.madeContours).toBe(true)
    expect(new Set(survey.contours.map(c => c.z))).toEqual(new Set([50.5, 51, 51.5, 52, 52.5, 53]))
    const pdf = new TextDecoder('latin1').decode(
      planSetPdf({ plan: emptyPlan({ e: 2010, n: 3010, rotation: 0, ffl: 52 }), survey, siteArea: terrain.stats.area, earthworks: null, up: 'house', paper: 'A3', title: 'Points', date: '30 November 2026', leaveOut: ['floor:level_ground'] }),
    )
    expect(pdf).toContain('(drawn from the spot levels) Tj')
    // A survey with contours of its own doesn't say it.
    const own = readSite(readSurvey('sample-block.dxf', sample('dxf')))
    const ownPdf = new TextDecoder('latin1').decode(planSetPdf({ plan: emptyPlan({ e: own.survey.origin[0] + 10, n: own.survey.origin[1] + 10, rotation: 0, ffl: 40 }), survey: own.survey, siteArea: own.terrain.stats.area, earthworks: null, up: 'house', paper: 'A3', title: 'Own', date: '30 November 2026', leaveOut: ['floor:level_ground'] }))
    expect(ownPdf).not.toContain('drawn from the spot levels')
  })

  it('spaces them out on a steep block', () => {
    expect(madeInterval(5)).toEqual({ minor: 0.5, major: 1 })
    expect(madeInterval(30)).toEqual({ minor: 1, major: 5 })
    expect(madeInterval(60)).toEqual({ minor: 2, major: 10 })
  })

  it('makes none on dead level ground', () => {
    const flat = { ...csv.terrain.grid, z: new Float32Array(csv.terrain.grid.z.length).fill(10) } as typeof csv.terrain.grid
    expect(contoursFromGrid(flat, csv.survey.boundary)).toEqual([])
  })
})
