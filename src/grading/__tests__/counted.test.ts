// The earthworks warnings count what the checks count (driveways, pools and tanks left out), and
// whether cut and fill are out of balance is judged and said by volume. On the made-up example
// and a made-up sketch block falling 8 m to the street.

import { describe, expect, it } from 'vitest'
import { parseProjectFile } from '../../share/project'
import { exampleProjectText } from '../../example/exampleProject'
import { readSite } from '../../safety/files'
import { sketchSurvey } from '../../start/sketch'
import { starterById } from '../../starters/houses'
import { placeStarter } from '../../starters/place'
import { crossedBoundaries } from '../../plan/keyNumbers'
import { emptyPlan, type Plan } from '../../plan/model'
import { defaultPlacement } from '../../plan/placement'
import { withStreetSide } from '../../plan/streetSide'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { measure } from '../../checks/measure'
import { runChecks } from '../../checks/rules'
import { balanceStatus, balanceWords, looseVolume, truckloads } from '../balanceStatus'
import { boundaryCrossings } from '../counted'

const opened = parseProjectFile(exampleProjectText())
const exSite = readSite(opened.survey)
const earthOf = (plan: Plan, site: typeof exSite) => earthFrom(site.terrain.grid, site.survey.boundary, earthInputs(plan, site.survey))

describe('the boundary warning', () => {
  it('leaves the example’s driveway out, as the checks do, and says it separately', () => {
    const plan = opened.plan
    const earth = earthOf(plan, exSite)
    // The whole earthworks reach the street boundary: the driveway meets it.
    expect(earth.result.boundaryEdges.length).toBeGreaterThan(0)
    const x = boundaryCrossings(plan, earth, exSite.survey)
    expect(crossedBoundaries(x.counted, exSite.survey)).toBeNull()
    expect(x.leftOut.boundaryEdges).toEqual(earth.result.boundaryEdges)
    expect(x.leftOut.works.map(w => w.source.kind)).toContain('driveway')
    // and Checks agree: nothing near the boundary fails
    const rows = runChecks(measure({ plan, survey: exSite.survey, terrain: exSite.terrain, earth }), 'cdc', null)
    expect(rows.find(r => r.id === 'hc-works-boundary')?.status).toBe('pass')
  })

  it('still warns about the house’s own batters at a boundary', () => {
    const plan = { ...opened.plan, areas: opened.plan.areas.filter(a => a.kind !== 'driveway'), placement: { ...opened.plan.placement, e: opened.plan.placement.e - 6 } }
    const earth = earthOf(plan, exSite)
    const x = boundaryCrossings(plan, earth, exSite.survey)
    expect(x.counted.boundaryEdges).toEqual(earth.result.boundaryEdges)
    expect(x.leftOut.boundaryEdges).toEqual([])
  })
})

function studio(fall: number) {
  const site = readSite(sketchSurvey({ width: 20, depth: 40, fall, street: 'S' }))
  const empty = withStreetSide(emptyPlan(defaultPlacement(site.survey, site.terrain)), site.survey.boundary, 'S')
  return { site, plan: placeStarter(empty, starterById('studio-1')!.plan, site, 'replace').plan }
}

describe('out of balance, by volume', () => {
  it('calls earth to take away well past the slab’s own bed out of balance, and says how much in truckloads', () => {
    const { site, plan } = studio(8)
    const earth = earthOf(plan, site)
    const s = balanceStatus(plan, earth.prep, earth.result)
    // About 60 m² of slab and its 0.5 m level area, on a 300 mm bed, is about 25 m³; far more is left over on this slope.
    expect(s.bed.area).toBeGreaterThan(70)
    expect(s.bed.area).toBeLessThan(95)
    expect(s.bed.volume).toBeGreaterThan(s.bed.area * 0.3)
    expect(s.bed.volume).toBeLessThan(s.bed.area * 0.3 + 6)
    expect(s.net).toBeGreaterThan(1.5 * s.bed.volume)
    expect(s.kind).toBe('away')
    expect(s.out).toBe(true)
    const w = balanceWords(s)
    expect(w).toMatch(/^Out of balance: \d+\.\d m³ of earth to take away, about \d+ truckloads, more than the slab’s own 300 mm bed/)
    expect(w).not.toContain('nothing is out of balance')
    // Said on purpose: not flagged, still said.
    const kept = { ...plan, earthworks: { ...plan.earthworks!, keepNet: true } }
    const k = balanceStatus(kept, earth.prep, earth.result)
    expect(k.out).toBe(false)
    expect(balanceWords(k)).toContain('as you mean to')
  })

  it('calls no more than the bed the bed, and never with a pool’s dig in it', () => {
    const { site, plan } = studio(0.3)
    const earth = earthOf(plan, site)
    const s = balanceStatus(plan, earth.prep, earth.result)
    expect(s.net).toBeLessThan(s.bed.volume * 1.1)
    expect(['bed', 'balanced']).toContain(s.kind)
    expect(s.out).toBe(false)
    const withPool = { ...earth.prep, platforms: [...earth.prep.platforms, { ...earth.prep.platforms[0], id: 'piece:pool', core: null }] }
    if (s.kind === 'bed') expect(balanceStatus(plan, withPool, earth.result).kind).toBe('away')
  })

  it('counts truckloads of 10 m³ from the loose volume', () => {
    // The builder's 25% bulking (../../plan/builderDefaults.ts): 12 m³ in the ground is 15 m³ loose.
    expect(looseVolume(12)).toBeCloseTo(15, 9)
    expect(truckloads(4)).toBe('about one truckload')
    expect(truckloads(40)).toBe('about 5 truckloads')
    expect(truckloads(45.1)).toBe('about 6 truckloads')
  })
})
