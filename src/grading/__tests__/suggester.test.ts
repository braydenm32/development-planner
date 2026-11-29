// One retaining wall suggester with one setting: switched off, no walls are suggested (the steps
// between pads, which the design has, stay); its height is the tall-batter rule's and the card's
// while rooms are drawn. On a made-up sketch block falling 8 m to the street with the studio starter.

import { describe, expect, it } from 'vitest'
import { readSite } from '../../safety/files'
import { sketchSurvey } from '../../start/sketch'
import { starterById } from '../../starters/houses'
import { placeStarter } from '../../starters/place'
import { emptyPlan } from '../../plan/model'
import { defaultPlacement } from '../../plan/placement'
import { OFFER_THRESHOLD } from '../../plan/retainOffer'
import { withStreetSide } from '../../plan/streetSide'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { DEFAULT_SETTINGS } from '../../flow/store'
import { TALL_BATTER } from '../suggest'
import { planWallSuggestions } from '../walls'

const site = readSite(sketchSurvey({ width: 20, depth: 40, fall: 8, street: 'S' }))
const empty = withStreetSide(emptyPlan(defaultPlacement(site.survey, site.terrain)), site.survey.boundary, 'S')
const plan = placeStarter(empty, starterById('studio-1')!.plan, site, 'replace').plan
const earth = earthFrom(site.terrain.grid, site.survey.boundary, earthInputs(plan, site.survey))

describe('the one suggester', () => {
  it('shares its height with the card while rooms are drawn', () => {
    expect(OFFER_THRESHOLD).toBe(TALL_BATTER)
    expect(DEFAULT_SETTINGS.offerAt).toBe(TALL_BATTER)
  })

  it('suggests nothing when switched off, and more walls for a lower height', () => {
    const on = planWallSuggestions(plan, site.survey, earth, [], { offers: true, offerAt: TALL_BATTER })
    expect(on.length).toBeGreaterThan(0)
    expect(planWallSuggestions(plan, site.survey, earth, [], { offers: false, offerAt: TALL_BATTER }).filter(s => !s.step)).toEqual([])
    const low = planWallSuggestions(plan, site.survey, earth, [], { offers: true, offerAt: 0.3 })
    const tall = (xs: typeof on) => xs.filter(s => s.rule === 'tall').length
    expect(tall(low)).toBeGreaterThanOrEqual(tall(on))
    expect(low.some(s => /more than the 0.3 m a batter alone should be/.test(s.why)) || tall(low) === 0).toBe(true)
  })
})
