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

  it('leaves tick boxes their boxes in View (review-05)', () => {
    expect(phone).toMatch(/\.view-lock input:not\(\[type='checkbox'\], \[type='radio'\]\),/)
  })
})
