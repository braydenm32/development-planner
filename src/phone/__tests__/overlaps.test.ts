// What the pre-publish audit found covered or out of reach on a phone (30 Dec 2026), pinned in the CSS that places it.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
/** The rule for exactly this selector. */
const rule = (sheet: string, selector: string) => {
  const at = sheet.indexOf(`${selector} {`)
  expect(at, selector).toBeGreaterThan(-1)
  return sheet.slice(at, sheet.indexOf('}', at))
}

describe('nothing on a phone is out of reach', () => {
  const guide = css('firsthouse/first-house.css')
  const shell = css('shell/shell.css')
  const phone = css('phone/phone.css')

  it('scrolls the first-house guide inside its card, with Skip, Back and Next pinned at its foot (phone-01)', () => {
    expect(rule(guide, '.app-shell.phone .float-card.first-house')).toMatch(/overflow-y: auto/)
    expect(rule(guide, '.app-shell.phone .float-card.first-house > footer')).toMatch(/position: sticky;\s*bottom: 0/)
    // And stands above the key numbers rather than under them.
    expect(rule(guide, '.app-shell.phone .shell-main.has-peek .float-col:has(> .first-house)')).toMatch(/bottom: var\(--peek-h\)/)
  })

  it('gives the guide’s last step room for all its links over a tab’s panel, on a short phone too', () => {
    const share = Number(/max-height: (\d+)%/.exec(rule(guide, '.app-shell.phone .float-col > .first-house:has(.fh-next):has(+ .tab-panel)'))![1])
    // The step is 277 px tall; the two share 74% of the 544 px between the bars of a 664 px phone (Safari with its own bars up).
    expect((share / 100) * 0.74 * 544).toBeGreaterThanOrEqual(277)
  })

  it('puts the Key away between a sketch block’s line and a picked thing’s card, where only the buttons fit', () => {
    expect(rule(phone, '.app-shell.phone .shell-main.canvas-plan.has-inspector:has(> .sketch-chip) .key-chip:not(.open)')).toMatch(/visibility: hidden/)
  })

  it('puts the empty plan’s tip away under an open sheet, whose name it covered', () => {
    expect(rule(phone, '.app-shell.phone .shell-main:is(.has-col, .has-inspector) .plan-hint.phone-empty')).toMatch(/visibility: hidden/)
  })

  it('leaves a tool’s open options room under the guide', () => {
    // The guide's share is a percentage, which holds only in a sheet with a height of its own.
    expect(rule(guide, '.app-shell.phone .float-col:not(.tall):has(> .first-house + .tool-card > :not(header))')).toMatch(/\bheight: \d+%/)
  })

  it('scrolls a tool’s card taller than its column (overlap-02)', () => {
    expect(rule(shell, '.app-shell.phone .tool-card')).toMatch(/overflow-y: auto/)
  })

  it('keeps the corner of a picked thing’s card for Close, clear of Delete (phone-03)', () => {
    // Close is 44 px, 8 px in from the edge.
    const right = Number(/padding-right: (\d+)px/.exec(rule(shell, '.app-shell.phone .float-card > header.inspector-head'))![1])
    expect(right).toBeGreaterThanOrEqual(52)
  })

  it('opens the list of floors over the tools and the plan’s buttons (phone-11)', () => {
    const z = (r: string) => Number(/z-index: (\d+)/.exec(r)![1])
    expect(z(rule(phone, '.app-shell.phone .shell-main .level-chip.phone-level:has(.level-pick)'))).toBeGreaterThan(z(rule(phone, '.app-shell.phone .view-edit')))
  })

  it('scrolls the Key’s list inside the plan’s height (phone-10)', () => {
    const r = rule(phone, '.app-shell.phone .key-pop')
    expect(r).toMatch(/overflow-y: auto/)
    // --sheet-lift has a percentage in it, which a max-height here has nothing to be of: it would be no limit at all.
    expect(r.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/--sheet-lift/)
  })
})
