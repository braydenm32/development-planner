// What someone with a share link is shown and not shown: the list of checks to read, the checks
// count that opens it, and none of the owner's to-do. And a borrowed part of the app can't write
// an app address over the link.

import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CheckResult } from '../../checks/types'
import { navigate } from '../../nav/router'
import type { AppRoute } from '../../nav/route'
import { SummaryStrip } from '../../shell/SummaryStrip'
import type { ChecksHeadline } from '../../shell/headline'
import { NOT_SHOWN, SharedChecks } from '../SharedChecks'

const src = { clause: 'Housing Code cl 3.9', confidence: 'read' as const, asAt: '2026' }
const results: CheckResult[] = [
  { id: 'cdc-height', title: 'Building height', status: 'fail', value: '9.10 m above existing ground', limit: '8.5 m', note: 'Measured to the ridge.', source: src },
  { id: 'cdc-side', title: 'Side setbacks', status: 'pass', value: '1.60 m', limit: '1.5 m', source: src },
]
const verdict: ChecksHeadline = { name: 'CDC', term: 'cdc', verdict: { head: [{ word: 'fix', text: '1 to fix' }] } as ChecksHeadline['verdict'], word: 'fix', head: '1 to fix', rest: '1 OK' }

describe('the checks, for someone reading a shared project', () => {
  const html = renderToStaticMarkup(<SharedChecks results={results} verdict={verdict} against="Checked against the Housing Code" onClose={() => {}} />)

  it('lists each row with what was measured beside what is allowed, and its clause', () => {
    expect(html).toContain('Building height')
    expect(html).toContain('9.10 m above existing ground')
    expect(html).toContain('8.5 m')
    expect(html).toContain('Housing Code cl 3.9')
  })

  it('says first what the planning maps would add, which a link doesn’t carry', () => {
    expect(NOT_SHOWN).toBe('Not shown here: what the planning maps say about the land (zone, height limit, bushfire, flood, heritage, landslide).')
    expect(html.indexOf(NOT_SHOWN)).toBeGreaterThan(0)
    expect(html.indexOf(NOT_SHOWN)).toBeLessThan(html.indexOf('Building height'))
  })

  it('says a failing row in a reader’s words, not as a job to do', () => {
    expect(html).toContain('Does not meet')
    expect(html).not.toMatch(/>Fix</)
  })

  it('folds the rows that pass, and offers nothing to change', () => {
    // The row to fix is outside any fold; the one that passes is inside a closed one.
    expect(html.indexOf('Building height')).toBeLessThan(html.indexOf('<details'))
    expect(html).not.toContain('<details open')
    expect(html).not.toMatch(/<input|<select|<a /)
  })
})

describe('the checks count on a shared view’s strip', () => {
  const route: AppRoute = { kind: 'app', area: 'design', tab: 'plan', view: 'plan' }
  const strip = (onChecks?: () => void) =>
    renderToStaticMarkup(
      <SummaryStrip readOnly route={route} numbers={null} checks={{ pathway: 'cdc', council: null, counts: { fail: 1, warn: 0, unknown: 0, incomplete: 0, pending: 0, pass: 1, info: 0 } as never }} shown={{}} onBalance={() => {}} onChecks={onChecks} overviewOpen={false} />,
    )
  it('renders with or without a list to open', () => {
    expect(() => strip()).not.toThrow()
    expect(() => strip(() => {})).not.toThrow()
  })
})

describe('an app address on a share link’s page', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('is not written over the link', async () => {
    const link = '#/view/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const loc = { hash: link }
    const wrote: unknown[] = []
    vi.stubGlobal('location', loc)
    vi.stubGlobal('history', { state: null, pushState: (...a: unknown[]) => wrote.push(a), replaceState: (...a: unknown[]) => wrote.push(a), back: () => {} })
    navigate({ kind: 'app', area: 'design', tab: 'plan', view: '3d' })
    await new Promise(r => setTimeout(r, 20))
    expect(loc.hash).toBe(link)
    expect(wrote).toHaveLength(0)
  })
})
