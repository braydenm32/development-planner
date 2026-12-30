// Links that open a tab of their own on the website: in the desktop app they go to the computer's
// browser through the app's own https-only command, before the opener plugin's listener (which the
// app isn't given leave to use) sees the click.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const opened: string[] = []
let refuse = false
vi.mock('../bridge', () => ({
  isDesktop: () => true,
  openUrl: async (url: string) => {
    if (refuse) throw new Error('no browser')
    opened.push(url)
  },
}))

const { browserAddress, openLinksInBrowser } = await import('../links')
const { useSafety } = await import('../../safety/store')

const MAC = 'tauri://localhost/#/review/basix'
const WINDOWS = 'http://tauri.localhost/#/review/basix'

/** A window that keeps its listeners, for a click on a link. */
function page(here: string) {
  const on: ((e: unknown) => void)[] = []
  const w = { location: { href: here }, addEventListener: (_: string, fn: (e: unknown) => void, capture: boolean) => (capture ? on.unshift(fn) : on.push(fn)) }
  openLinksInBrowser(w as unknown as Window)
  return (href: string, target: string | null) => {
    const a = { nodeName: 'A', href, getAttribute: () => target }
    const e = { button: 0, defaultPrevented: false, composedPath: () => [{ nodeName: 'SPAN' }, a, w], preventDefault: () => void (e.defaultPrevented = true) }
    for (const fn of on) fn(e)
    return e.defaultPrevented
  }
}

beforeEach(() => {
  opened.length = 0
  refuse = false
  useSafety.setState({ toast: null })
})

describe('where a link goes', () => {
  it('is its own address for an outside site', () => {
    expect(browserAddress('https://www.planningportal.nsw.gov.au/BASIX-standards', '_blank', MAC)).toBe('https://www.planningportal.nsw.gov.au/BASIX-standards')
  })
  it('is the website for one of the app’s own pages, on every system', () => {
    expect(browserAddress('tauri://localhost/#/privacy', '_blank', MAC)).toBe('https://contourandgable.com/#/privacy')
    expect(browserAddress('http://tauri.localhost/#/privacy', '_blank', WINDOWS)).toBe('https://contourandgable.com/#/privacy')
  })
  it('is left alone for links in this window, and anything that isn’t https', () => {
    expect(browserAddress('tauri://localhost/#/privacy', null, MAC)).toBeNull()
    expect(browserAddress('http://example.com/', '_blank', MAC)).toBeNull()
    expect(browserAddress('file:///etc/passwd', '_blank', MAC)).toBeNull()
    expect(browserAddress('javascript:alert(1)', '_blank', MAC)).toBeNull()
  })
})

describe('clicking one', () => {
  it('opens the browser and takes the click', () => {
    const click = page(WINDOWS)
    expect(click('https://example.com/a', '_blank')).toBe(true)
    expect(click('http://tauri.localhost/#/terms', '_blank')).toBe(true)
    expect(click('http://tauri.localhost/#/projects', null)).toBe(false)
    expect(opened).toEqual(['https://example.com/a', 'https://contourandgable.com/#/terms'])
  })
  it('says where the page is when the browser didn’t open', async () => {
    refuse = true
    page(MAC)('https://example.com/a', '_blank')
    await new Promise(r => setTimeout(r, 0))
    expect(useSafety.getState().toast).toMatchObject({ error: true, text: 'Your browser didn’t open. The page is at https://example.com/a' })
  })
})
