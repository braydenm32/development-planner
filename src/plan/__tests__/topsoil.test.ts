// The topsoil strip (CE-14): stripped off the ground the works disturb, 100 mm unless set, kept on
// site unless carted away; carted away it joins the spare earth on the trucks, loose. Cut and fill
// are measured from the natural ground, so the topsoil dug in the cut is already in the cut, and
// the strip under the fill has to be filled back: carted away, it takes the place of as much spare
// earth (or brings in as much fill), and isn't counted twice.

import { describe, expect, it } from 'vitest'
import { Heightfield } from '../../lib/terrain'
import { emptyCosts } from '../../costs/model'
import { estimate } from '../../costs/estimate'
import { rateInfo } from '../../costs/rates'
import { BULKING, TOPSOIL_STRIP } from '../builderDefaults'
import { disturbedArea, offSite, topsoilDepth, topsoilStrip, type Topsoil } from '../topsoil'
import type { DesignQuantities } from '../quantities'
import { takeAwayText, truckloads } from '../../grading/balanceStatus'
import { changeFacts } from '../../grading/previewFigures'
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

  it('joins the earth to take away only when it’s carted away, in the place of as much spare earth', () => {
    const kept = topsoilStrip({}, { grid: dug() })
    const away = { ...kept!, away: true }
    expect(offSite(6, kept).away).toBe(6)
    // 6 m³ left over with the 1.6 m³ of topsoil in it: 4.4 m³ of spare earth and the topsoil (it was 7.6).
    expect(offSite(6, away).away).toBeCloseTo(6)
    expect(offSite(-3, away).away).toBeCloseTo(1.6)
    // Loose, in 10 m³ trucks: 6 m³ in the ground is 7.5 m³ loose, one truck.
    const o = offSite(6, away)
    expect(o.leftOver).toBeCloseTo(4.4)
    expect(takeAwayText(o.away, o.leftOver, away)).toBe('7.5 m³ loose (6.0 m³ in the ground), about one truckload of 10 m³: 4.4 m³ left over and 1.6 m³ of topsoil')
  })

  it('brings in fill for the strip it carts away, when the spare earth is less than the topsoil', () => {
    const kept = topsoilStrip({}, { grid: dug() })!
    const away = { ...kept, away: true }
    // Kept on site: only cut less fill.
    expect(offSite(6, kept)).toEqual({ away: 6, leftOver: 6, bringIn: 0 })
    expect(offSite(-3, kept)).toEqual({ away: 0, leftOver: 0, bringIn: 3 })
    // Carted away: the topsoil goes, and what it leaves short comes in.
    const short = offSite(1, away)
    expect(short.away).toBeCloseTo(1.6)
    expect(short.leftOver).toBe(0)
    expect(short.bringIn).toBeCloseTo(0.6)
    expect(offSite(0, away).bringIn).toBeCloseTo(1.6)
    expect(offSite(-3, away).bringIn).toBeCloseTo(4.6)
    expect(offSite(1.6, away)).toEqual({ away: 1.6, leftOver: 0, bringIn: 0 })
    expect(takeAwayText(short.away, short.leftOver, away)).toBe('2.0 m³ loose (1.6 m³ in the ground), about one truckload of 10 m³: the topsoil')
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

describe('carted-away topsoil on a real block', () => {
  // The made-up house nearer the middle of the block, its topsoil carted away.
  const doc = parseDxf(planeSurvey())
  const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
  const terrain = buildTerrain(survey)
  const g = garageFloor()
  const at = (ffl: number) => {
    const plan = { ...g, placement: { e: 1006, n: 1006, rotation: 0, ffl }, earthworks: { ...g.earthworks!, topsoilAway: true } }
    const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
    const r = earth.result
    const soil = topsoilStrip(plan, r)!
    const est = estimate(designQuantities(plan, r, []), emptyCosts())
    return { plan, earth, r, net: r.cut - r.fill, soil, line: (id: string) => est.lines.find(l => l.id === id) }
  }

  it('takes away cut less fill when that is more than the topsoil, not the topsoil on top', () => {
    const { plan, earth, r, net, soil, line } = at(84)
    expect(r.cut).toBeCloseTo(209.56, 1)
    expect(r.fill).toBeCloseTo(83.79, 1)
    expect(soil.volume).toBeCloseTo(40.25, 2)
    // Cut and fill's Take away: 125.8 m³ in the ground, 157.2 loose, 16 truckloads (it was 166.0, 207.5 and 21).
    const o = offSite(net, soil)
    expect(o.away).toBeCloseTo(net, 6)
    expect(o.away).toBeCloseTo(125.76, 1)
    expect(truckloads(o.away)).toBe('about 16 truckloads')
    expect(takeAwayText(o.away, o.leftOver, soil)).toBe('157.2 m³ loose (125.8 m³ in the ground), about 16 truckloads of 10 m³: 85.5 m³ left over and 40.3 m³ of topsoil')
    // The estimate's spoil line, the same earth loose (it was 207.5 m³, $17,639).
    const spoil = line('spoil')!
    expect(spoil.qty).toBeCloseTo(net * BULKING, 6)
    expect(spoil.estimate).toBeCloseTo(net * BULKING * rateInfo('spoil').rate, 6)
    expect(spoil.from).toBe('Cut less fill and topsoil, 85.5 m³, and topsoil, 40.3 m³ in the ground, bulked up by 25% once dug')
    expect(line('import')).toBeUndefined()
    // The before-and-after cards say the same.
    const facts = changeFacts(plan, survey, earth, emptyCosts())
    expect(facts.away).toBeCloseTo(net, 6)
    expect(facts.bringIn).toBe(0)
  })

  it('brings in fill for the strip as well as the fill less cut', () => {
    const { plan, earth, r, net, soil, line } = at(85)
    expect(net).toBeCloseTo(-282.19, 1)
    // Cut and fill's Extra fill to bring in: 323.1 m³ (it was 282.2); the take away is the topsoil alone.
    const o = offSite(net, soil)
    expect(o.bringIn).toBeCloseTo(soil.volume - net, 6)
    expect(o.bringIn).toBeCloseTo(323.08, 1)
    expect(o.away).toBeCloseTo(soil.volume, 6)
    expect(line('import')!.qty).toBeCloseTo(o.bringIn, 6)
    expect(line('import')!.from).toBe('Fill and the 40.9 m³ of topsoil carted away, less cut, from Design › Ground')
    // What's brought in is fill no longer from the site.
    expect(line('fill')!.qty).toBeCloseTo(Math.max(0, r.fill - o.bringIn), 6)
    expect(line('spoil')!.qty).toBeCloseTo(soil.volume * BULKING, 6)
    const facts = changeFacts(plan, survey, earth, emptyCosts())
    expect(facts.bringIn).toBeCloseTo(o.bringIn, 6)
    expect(facts.away).toBeCloseTo(soil.volume, 6)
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
  it('puts carted-away topsoil on the trucks, bulked up, in the place of as much spare earth', () => {
    const e = run({ depth: 0.1, area: 80, volume: 8, away: true })
    const spoil = e.lines.find(l => l.id === 'spoil')!
    // 20 m³ left over with the 8 m³ of topsoil in it: 12 m³ of spare earth and the topsoil (it was 28 m³).
    expect(spoil.qty).toBeCloseTo(20 * BULKING)
    expect(spoil.from).toBe('Cut less fill and topsoil, 12.0 m³, and topsoil, 8.0 m³ in the ground, bulked up by 25% once dug')
    expect(e.lines.some(l => l.id === 'import')).toBe(false)
    expect(e.lines.find(l => l.id === 'fill')!.qty).toBeCloseTo(30)
  })
  it('brings in fill for carted-away topsoil that is more than the spare earth', () => {
    const e = run({ depth: 0.1, area: 280, volume: 28, away: true })
    expect(e.lines.find(l => l.id === 'spoil')!.qty).toBeCloseTo(28 * BULKING)
    expect(e.lines.find(l => l.id === 'import')).toMatchObject({ qty: 8, from: 'Fill and the 28.0 m³ of topsoil carted away, less cut, from Design › Ground' })
    expect(e.lines.find(l => l.id === 'fill')!.qty).toBeCloseTo(22)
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
