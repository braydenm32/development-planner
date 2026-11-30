// The search on background workers: what a worker is sent survives the trip (it arrives as plain
// data), and scores the same there as on the page, so the spots picked don't depend on which ran.

import { describe, expect, it } from 'vitest'
import { site } from '../../checks/__tests__/sample'
import { reviveGround } from '../../lib/reviveGround'
import { normalizePlan } from '../../plan/model'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { scoreChunk } from '../chunk'
import { CHUNK, workersHere } from '../pool'
import { spotSetup, spotsToTry, turnsToTry, type SpotSetup } from '../score'

describe('the search on background workers', () => {
  it('scores the same from the copy a worker gets as on the page', () => {
    const s = site()
    const plan = normalizePlan({ ...garageFloor(), placement: { e: 5006, n: 8004, rotation: 0, ffl: 45.5 }, checks: { pathway: 'cdc', frontEdge: 0, battleAxe: false } })
    const setup = spotSetup({ plan, survey: s.survey, natural: s.terrain.grid, terrain: s.terrain })!
    expect(setup.measures).not.toBeNull()
    const turns = turnsToTry(setup.survey.boundary, plan.placement.rotation)
    const spots = spotsToTry(setup.survey.boundary, 3)
    // As pool.ts sends it and spot.worker.ts takes it.
    const sent = structuredClone({ ...setup, full: undefined }) as SpotSetup
    const there: SpotSetup = { ...sent, coarse: reviveGround(sent.coarse) }
    const here = scoreChunk(setup, spots, turns)
    const away = { best: [] as (number | null)[], scored: [] as typeof here.scored }
    for (let i = 0; i < spots.length; i += CHUNK) {
      const c = structuredClone(scoreChunk(there, spots.slice(i, i + CHUNK), turns))
      away.best.push(...c.best)
      away.scored.push(...c.scored)
    }
    expect(here.scored.length).toBeGreaterThan(0)
    expect(away).toEqual(here)
  }, 60000)

  it('falls back to the page where there are no workers', () => {
    expect(workersHere()).toBe(0)
  })
})
