// The empty plan's tip offers every way to start the house, each leading to its home (SITE-7).

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { emptyPlan } from '../../plan/model'
import { GUIDE_STEPS } from '../../firsthouse/steps'
import { PlanHints } from '../PlanHints'

const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('ways to start the house', () => {
  it('are all on the empty plan’s tip: draw walls, a starter house, a builder’s plan, a plan picture', () => {
    const t = words(renderToStaticMarkup(<PlanHints plan={emptyPlan(garageFloor().placement)} level="level_ground" phone={false} />))
    for (const s of ['Or start from a house', 'Fit a builder’s plan', 'Trace a plan picture', 'Getting started']) expect(t).toContain(s)
  })
  it('are named in the first house guide’s outline step', () => {
    expect(GUIDE_STEPS[1].says).toContain('fit a builder’s plan')
    expect(GUIDE_STEPS[1].says).toContain('trace over a picture of a plan')
  })
})
