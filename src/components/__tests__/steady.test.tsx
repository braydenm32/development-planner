// Hints and errors never push fields: a box's hint floats over the gap under it, notes that take
// turns keep one room, and a choice's chip keeps its size whatever is picked. Read from the
// stylesheets and the markup themselves.

import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SteadyNote } from '../fields'

const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')

/** The declarations of the first top-level rule for exactly this selector. */
function rule(css: string, selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(css)
  if (!m) throw new Error(`no rule for ${selector}`)
  return m[1]
}

describe('a number box’s hint or error', () => {
  it('floats under the box, taking no line of its own, and lets clicks through', () => {
    const css = read('components/editing.css')
    expect(rule(css, '.num')).toMatch(/position:\s*relative/)
    const hint = rule(css, '.num > .num-hint')
    expect(hint).toMatch(/position:\s*absolute/)
    expect(hint).toMatch(/top:\s*calc\(100%/)
    expect(hint).toMatch(/pointer-events:\s*none/)
  })
})

describe('notes that take turns in one place', () => {
  it('are all there, one shown and the others kept out of sight and unread', () => {
    const html = renderToStaticMarkup(<SteadyNote which={1} notes={['Not set: both ways are shown.', 'Read at this width.']} />)
    expect(html).toContain('Not set: both ways are shown.')
    expect(html).toContain('Read at this width.')
    expect(html).toMatch(/<div class="off" aria-hidden="true">Not set/)
    expect(html).toMatch(/<div>Read at this width\.<\/div>/)
    const css = read('components/editing.css')
    expect(rule(css, '.steady-note > *')).toMatch(/grid-area:\s*1 \/ 1/)
    expect(rule(css, '.steady-note > .off')).toMatch(/visibility:\s*hidden/)
  })
})

describe('the material choices', () => {
  it('give each chip a cell of its own and keep the line for what it adds, picked or not', () => {
    const css = read('costs/costs.css')
    expect(rule(css, '.cm-chips')).toMatch(/grid-template-columns:\s*repeat\(auto-fill/)
    const src = read('costs/CostsTabs.tsx')
    // The picked chip (and one that changes nothing) still has its second line, blank.
    expect(src).toMatch(/<em aria-hidden="true">\{'\\u00a0'\}<\/em>/)
  })
})
