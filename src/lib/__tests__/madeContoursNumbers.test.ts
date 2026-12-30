// Contours worked out from spot levels are lines to read, nothing more: with a house on the block,
// the cut and fill, the levels, every check and the stormwater come out the same, to the last
// digit, whether the survey carries them or not.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { measure } from '../../checks/measure'
import { runChecks } from '../../checks/rules'
import { stormwaterSheet } from '../../drainage/stormwater'
import { emptyPlan } from '../../plan/model'
import { defaultPlacement } from '../../plan/placement'
import { withStreetSide } from '../../plan/streetSide'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { starterById } from '../../starters/houses'
import { placeStarter } from '../../starters/place'
import { parseDxf } from '../dxf'
import { withMadeContours } from '../madeContours'
import { readPointsCsv } from '../pointsCsv'
import { buildSurvey, type Survey } from '../survey'
import { buildTerrain, type Terrain } from '../terrain'

const saved = readPointsCsv('sample-block.csv', readFileSync(new URL('../../../samples/sample-block.csv', import.meta.url), 'utf8'))
const read = buildSurvey(parseDxf(saved.dxfText), saved.roles)
const terrain = buildTerrain(read)
const made = withMadeContours(read, terrain.grid)
const empty = withStreetSide(emptyPlan(defaultPlacement(read, terrain)), read.boundary, 'S')
const { plan } = placeStarter(empty, starterById('family-3')!.plan, { survey: read, terrain }, 'replace')

/** Everything the app works out from a block and a house, on this survey and ground. */
function numbers(survey: Survey, ground: Terrain) {
  const earth = earthFrom(ground.grid, survey.boundary, earthInputs(plan, survey))
  const ms = measure({ plan, survey, terrain: ground, earth })
  return {
    placement: defaultPlacement(survey, ground),
    stats: ground.stats,
    platforms: earth.platforms,
    cut: earth.result.cut,
    fill: earth.result.fill,
    finished: Array.from(earth.result.grid.z),
    checks: { cdc: runChecks(ms, 'cdc'), da: runChecks(ms, 'da') },
    storm: stormwaterSheet(plan, survey, ground),
  }
}

describe('contours worked out from spot levels', () => {
  it('leave the volumes, levels, checks and stormwater as they were', () => {
    expect(read.contours).toHaveLength(0)
    expect(made.contours.length).toBeGreaterThan(5)
    const without = numbers(read, terrain)
    expect(without.cut + without.fill).toBeGreaterThan(1)
    expect(without.checks.cdc.length).toBeGreaterThan(5)
    // The survey carrying them, on the same ground; and on ground built afresh from that survey.
    expect(numbers(made, terrain)).toEqual(without)
    expect(numbers(made, buildTerrain(made))).toEqual(without)
  })
})
