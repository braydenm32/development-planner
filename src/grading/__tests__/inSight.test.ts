// Main buttons stay in view: a comparison's or Balance's buttons stick to the foot of the panel and
// are brought into sight as it opens; the slopes sit under the edge choices they go with; Best spot
// sits with moving the house, ahead of the levels; nothing runs past the panel's or window's edge.
// Read from the sources and stylesheets themselves.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')

function rule(css: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(css)
  if (!m) throw new Error(`no rule for ${selector}`)
  return m[1]
}

/** Where each of these first shows in the text, in order. */
const order = (text: string, parts: string[]) => parts.map(p => text.indexOf(p))

describe('a card with its own buttons', () => {
  it('keeps its button row at the foot of the panel while its table scrolls', () => {
    const actions = rule(read('grading/grading.css'), '.cf-balance-card > .cf-actions')
    expect(actions).toMatch(/position:\s*sticky/)
    expect(actions).toMatch(/bottom:/)
    expect(actions).toMatch(/background:/)
  })

  it('brings the buttons into sight as the edge comparison, a new level and Balance open', () => {
    for (const f of ['grading/ChangePreview.tsx', 'grading/BalanceBlock.tsx']) {
      const src = read(f)
      expect(src, f).toMatch(/useShowActions/)
      expect(src, f).toMatch(/className="row cf-actions" ref=\{actions\}/)
    }
  })
})

describe('where things are', () => {
  it('puts Cut slope and Fill slope just under the edge choices, ahead of the rest of Cut and fill', () => {
    const src = read('grading/CutFillPanel.tsx')
    const [things, slopes, landscape, under] = order(src, ['<GroundThings', '<SlopeFields', '<LandscapeList', '<UnderFloorResult'])
    expect(things).toBeGreaterThan(0)
    expect(slopes).toBeGreaterThan(things)
    expect(slopes).toBeLessThan(landscape)
    expect(slopes).toBeLessThan(under)
  })

  it('puts Best spot on the block with moving the house, ahead of each level’s ground', () => {
    const src = read('shell/tabs/EarthworksTabs.tsx')
    const [place, best, levels] = order(src, ['<PlaceHouse', '<BestSpot', '<LevelsOnGround'])
    expect(best).toBeGreaterThan(place)
    expect(best).toBeLessThan(levels)
    // Its button comes before its long explanation.
    const spot = read('bestspot/BestSpotSection.tsx')
    expect(spot.indexOf('Find the best spot')).toBeLessThan(spot.indexOf('Tries the house all over the block'))
  })
})

describe('nothing past the edge', () => {
  it('keeps BASIX’s rows to the panel’s width, and the live section’s ends give way before its button', () => {
    expect(rule(read('basix/basix.css'), '.basix-list')).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/)
    const strip = read('sectionStrip/strip.css')
    expect(rule(strip, '.sstrip-head .ends')).toMatch(/min-width:\s*0/)
    expect(rule(strip, '.sstrip-head .fold')).toMatch(/flex:\s*none/)
  })
})
