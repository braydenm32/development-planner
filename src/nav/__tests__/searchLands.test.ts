// Where a result chosen from search lands, and what it says (pre-publish audit, shell-05, 09, 13, 20).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatHash, parseHash, tabRoute } from '../route'
import { navigate, useRouter } from '../router'
import { MOVED_NOTES } from '../moved'
import { MORE_WORDS, NOT_HERE, SHOWS_WHEN } from '../searchWords'

const start = useRouter.getState().route
beforeEach(() => {
  vi.stubGlobal('location', { hash: '' })
  vi.stubGlobal('history', { state: null, pushState: () => {}, replaceState: () => {} })
})
afterEach(() => {
  vi.unstubAllGlobals()
  useRouter.setState({ route: start, focus: null })
})

describe('a part of a tab chosen from search', () => {
  it.each([
    ['design', 'interior', 'finishes'],
    ['review', 'costs', 'quotes'],
    ['design', 'ground', 'retaining'],
  ] as const)('%s/%s/%s is in the address, so a reload opens it again', (area, tab, part) => {
    navigate(tabRoute(start, area, tab), { focus: part })
    const r = useRouter.getState().route
    expect(formatHash(r)).toContain(`/${area}/${tab}/${part}`)
    expect(parseHash(formatHash(r))).toMatchObject({ area, tab, item: part })
  })

  it('a focus that isn’t a part or a fold stays out of it', () => {
    navigate(tabRoute(start, 'design', 'plan'), { focus: 'something' })
    expect(formatHash(useRouter.getState().route)).not.toContain('something')
  })
})

describe('what search says', () => {
  it('has dormers, so only skylights are not here', () => {
    const row = NOT_HERE.find(n => n.id === 'skylight')!
    expect(row.words).not.toContain('dormer')
    expect(row.says).toMatch(/dormers, but no skylights/)
  })

  it('knows sign-in and parking by their everyday words', () => {
    expect(MORE_WORDS.cloud).toEqual(expect.arrayContaining(['login', 'password']))
    expect(MORE_WORDS.driveway).toContain('parking')
    expect(SHOWS_WHEN['survey-warnings']).toBeTruthy()
  })

  it('What has moved shows Site › 3D in 3D', () => {
    const at = MOVED_NOTES.find(n => n.was === 'Site › 3D')!.at
    expect(parseHash(`#/${at}`)).toMatchObject({ area: 'site', view: '3d' })
  })
})
