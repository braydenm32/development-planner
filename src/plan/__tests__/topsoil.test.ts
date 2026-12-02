// The topsoil strip (CE-14): stripped off the ground the works disturb, 100 mm unless set, kept on
// site unless carted away; carted away it joins the spare earth on the trucks, loose.

import { describe, expect, it } from 'vitest'
import { Heightfield } from '../../lib/terrain'
import { emptyCosts } from '../../costs/model'
import { estimate } from '../../costs/estimate'
import { rateInfo } from '../../costs/rates'
import { BULKING, TOPSOIL_STRIP } from '../builderDefaults'
import { disturbedArea, takeAwayVolume, topsoilDepth, topsoilStrip, type Topsoil } from '../topsoil'
import type { DesignQuantities } from '../quantities'
import { takeAwayText } from '../../grading/balanceStatus'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { designQuantities } from '../quantities'
import { earthFrom, earthInputs } from '../useEarthworks'
import { garageFloor } from './fixtures'

/** A 10 × 10 node grid, 1 m apart, flat at 10, with the middle 4 × 4 nodes dug down 0.5 m. */
function dug(): Heightfield {
  const nat = new Heightfield(0, 0, 1, 10, 10, new Float32Array(100).fill(10))
  const z = new Float32Array(100).fill(10)
  for (let j = 3; j < 7; j++) for (let i = 3; i < 7; i++) z[j * 10 + i] = 9.5
  const g = new Heightfield(0, 0, 1, 10, 10, z)
  g.natural = nat
  return g
}

describe('the topsoil strip', () => {
  it('comes off only the ground the works disturb, 100 mm deep by default', () => {
    expect(TOPSOIL_STRIP).toBe(0.1)
    expect(disturbedArea(dug())).toBe(16)
    expect(topsoilStrip({}, { grid: dug() })).toEqual({ depth: 0.1, area: 16, volume: 16 * 0.1, away: false })
    expect(topsoilDepth({ earthworks: { margin: 1, cutBatter: 2, fillBatter: 2, subfloor: 0.4, topsoil: 0.15 } })).toBe(0.15)
  })

  it('is nothing with a depth of 0, or on untouched ground', () => {
    expect(topsoilStrip({ earthworks: { margin: 1, cutBatter: 2, fillBatter: 2, subfloor: 0.4, topsoil: 0 } }, { grid: dug() })).toBeNull()
    const flat = new Heightfield(0, 0, 1, 2, 2, new Float32Array(4))
    flat.natural = new Heightfield(0, 0, 1, 2, 2, new Float32Array(4))
    expect(topsoilStrip({}, { grid: flat })).toBeNull()
  })

  it('joins the earth to take away only when it’s carted away', () => {
    const kept = topsoilStrip({}, { grid: dug() })
    const away = { ...kept!, away: true }
    expect(takeAwayVolume(6, kept)).toBe(6)
    expect(takeAwayVolume(6, away)).toBeCloseTo(7.6)
    expect(takeAwayVolume(-3, away)).toBeCloseTo(1.6)
    // Loose, in 10 m³ trucks: 7.6 m³ in the ground is 9.5 m³ loose, one truck.
    expect(takeAwayText(7.6, 6, away)).toBe('9.5 m³ loose (7.6 m³ in the ground), about one truckload of 10 m³: 6.0 m³ left over and 1.6 m³ of topsoil')
  })
})

describe('the topsoil strip on a real block', () => {
  // The made-up house about 2 m in from the east boundary: its cut batters run past it, where the
  // finished ground is worked out too (so the edge follows it) but nothing is stripped.
  const doc = parseDxf(planeSurvey())
  const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
  const terrain = buildTerrain(survey)
  const plan = { ...garageFloor(), placement: { e: 1010, n: 1012, rotation: 0, ffl: 84 } }
  const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))

  it('comes off the ground on the block only, as the volumes are counted', () => {
    const { grid, disturbed } = earth.result
    // Past the boundary the ground moves too, but it's the neighbour's.
    expect(disturbedArea(grid)).toBeCloseTo(342.25, 2)
    expect(disturbed).toBeCloseTo(279.5, 2)
    const soil = topsoilStrip(plan, earth.result)!
    expect(soil.area).toBeCloseTo(279.5, 2)
    expect(soil.volume).toBeCloseTo(27.95, 2)
  })

  it('prices the strip on that ground in the estimate', () => {
    const e = estimate(designQuantities(plan, earth.result, []), emptyCosts())
    expect(e.lines.find(l => l.id === 'topsoil')!.qty).toBeCloseTo(279.5, 2)
  })
})

describe('the topsoil in the estimate', () => {
  // Only the earth lines matter here: the rest of the quantities are nothing.
  const run = (topsoil: Topsoil) => estimate({ ...estimateQuantities(), earth: { cut: 50, fill: 30, net: 20, topsoil } }, emptyCosts())
  it('prices the strip per m², kept on site, and leaves the take-away line to the spare earth', () => {
    const e = run({ depth: 0.1, area: 80, volume: 8, away: false })
    const strip = e.lines.find(l => l.id === 'topsoil')!
    expect(strip).toMatchObject({ qty: 80, unit: 'm²', label: 'Strip 100 mm of topsoil, kept on site to spread back' })
    expect(strip.estimate).toBe(80 * rateInfo('topsoil').rate)
    expect(e.lines.find(l => l.id === 'spoil')!.qty).toBeCloseTo(20 * BULKING)
  })
  it('puts carted-away topsoil on the trucks, bulked up', () => {
    const e = run({ depth: 0.1, area: 80, volume: 8, away: true })
    const spoil = e.lines.find(l => l.id === 'spoil')!
    expect(spoil.qty).toBeCloseTo(28 * BULKING)
    expect(spoil.from).toBe('Cut less fill, 20.0 m³, and topsoil, 8.0 m³ in the ground, bulked up by 25% once dug')
  })
})

const none = () => ({ count: 0, area: 0, ids: [] as string[] })
const named = () => ({ ...none(), names: [] as string[] })
function estimateQuantities(): DesignQuantities {
  return {
    floorArea: 0,
    ground: null,
    upper: { area: 0, names: [] },
    slabUnder: { ...none(), names: [], areas: [] },
    finishes: none(),
    wet: { kitchen: named(), bathroom: named(), laundry: named(), toilet: named() },
    walls: { perimeter: 0, gross: 0, openings: 0, net: 0, ids: [] },
    windows: none(),
    externalDoors: none(),
    internalDoors: none(),
    garageDoors: { ...none(), sizes: [] },
    stairs: none(),
    roofs: { count: 0, area: 0, ids: [], first: null },
    outdoor: { slab: named(), driveway: named(), deck: named(), garden: named() },
    earth: null,
    retaining: { sleeper: { ...none(), length: 0, maxHeight: 0 }, block: { ...none(), length: 0, maxHeight: 0 } },
  }
}
