// Levels › "Ceiling lines up with" on the made-up split level (src/plan/__tests__/fixtures.ts): a
// level lined up with another offers no "Its own height" that does nothing, and says how to leave.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { splitLevels } from '../../plan/__tests__/fixtures'
import { updateLevel } from '../../plan/ops'
import { ceilingHeightToMatch } from '../../plan/roofline'
import { CeilingLineUp } from '../RoofLineFields'

const options = (html: string) => [...html.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map(m => ({ id: m[1], label: m[2] }))
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('Ceiling lines up with (panels-08)', () => {
  it('offers no "Its own height" while lined up, and says the Ceiling height box gives it one', () => {
    let p = splitLevels()
    p = updateLevel(p, 'level_low', { height: ceilingHeightToMatch(p, 'level_low', 'level_mid')! })
    const html = renderToStaticMarkup(<CeilingLineUp plan={p} levelId="level_low" />)
    expect(options(html).map(o => o.id)).toEqual(['level_mid', 'level_top'])
    expect(html).not.toContain('Its own height')
    expect(html).toMatch(/<option value="level_mid" selected="">/)
    expect(text(html)).toContain('To give it a ceiling of its own, change its Ceiling height above.')
  })

  it('still reads "No other level" while it isn’t lined up', () => {
    const html = renderToStaticMarkup(<CeilingLineUp plan={splitLevels()} levelId="level_low" />)
    expect(options(html)[0]).toEqual({ id: '', label: 'No other level' })
    expect(html).toMatch(/<option value="" selected="">/)
    expect(text(html)).not.toContain('Ceiling height above')
  })
})
