// The floor chip over the plan in Review and Share on a computer (the one a phone has) takes a
// click. The plan's read-only chips take none (App.css), and this one used to inherit that, so the
// block's boundary under it got the click instead. Read from the stylesheets themselves.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')

/** The declarations of the first top-level rule for exactly this selector. */
function rule(css: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(css)
  if (!m) throw new Error(`no rule for ${selector}`)
  return m[1]
}

describe('the floor chip over the plan', () => {
  it('takes clicks everywhere it shows, not only on a phone or a shared view', () => {
    expect(rule(read('App.css'), '.level-chip')).toMatch(/pointer-events:\s*none/)
    // Two classes outrank the one, whichever stylesheet comes first.
    expect(rule(read('phone/phone.css'), '.level-chip.phone-level')).toMatch(/pointer-events:\s*auto/)
  })
})
