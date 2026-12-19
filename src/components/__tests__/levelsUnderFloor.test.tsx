// Design › Levels: how each floor is built, in one place (GROUND-2, GROUND-1, DRAW-16, GROUND-13).
// A level's height, its floor type and what is dug under it are set without leaving the tab; the
// floor level box says it is the same number as Place's; the panel has no Pick a contour of its own
// (the level card over the plan and Place keep theirs).

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { normalizePlan } from '../../plan/model'
import { LevelsBody } from '../LevelsPanel'

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\( /g, '(')
    .replace(/ ([.,)])/g, '$1')
    .trim()

// Drawn on the server the panel shows the store's first level, which is the fixture's one level.
const render = () => renderToStaticMarkup(<LevelsBody plan={normalizePlan(garageFloor())} />)

describe('Design › Levels, a level picked', () => {
  it('has the floor level, the floor type and the Under the floor fold together', () => {
    const html = render()
    const t = text(html)
    const at = (s: string) => t.indexOf(s)
    expect(at('Floor level (FFL)')).toBeGreaterThan(-1)
    expect(at('Floor type')).toBeGreaterThan(at('Floor level (FFL)'))
    expect(at('Under the floor')).toBeGreaterThan(at('Floor type'))
    // The fold starts shut.
    expect(html).toMatch(/<details id="under-floor"[^>]*class="cf-fold under-floor-fold"(?![^>]*open)/)
  })

  it('says the lowest level’s floor level is the same number as Place’s, and never that one of them is the only place', () => {
    const t = text(render())
    expect(t).toContain('This is the same number as the floor level in Design › Ground › Place.')
    expect(t).not.toMatch(/lives in|the one place/)
  })

  it('has no Pick a contour of its own on a surveyed block', () => {
    expect(render()).not.toContain('Pick a contour')
  })
})
