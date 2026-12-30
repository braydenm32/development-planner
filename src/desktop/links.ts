// Links that open in a tab of their own on the website. The desktop app's window has no tabs, so
// they open in the computer's browser, through the app's own open_url (https only): an outside
// site at its address, and one of the app's own pages (the Privacy page beside a form being filled
// in, say) at the website's, so the form stays as it is. The opener plugin puts a listener of its
// own in the page for these, which this app isn't given leave to use; it lets go of a click
// already taken here.

import { CLOUD_ORIGIN } from '../cloud/endpoint'
import { showToast } from '../safety/store'
import { openUrl } from './bridge'

/** Where a link with a tab of its own goes: its https address, or the website's for one of the app's own pages. Null for any other link. */
export function browserAddress(href: string, target: string | null, here: string): string | null {
  if (target !== '_blank') return null
  try {
    const to = new URL(href, here)
    const own = new URL(here)
    if (to.protocol === own.protocol && to.host === own.host) return to.hash.startsWith('#/') ? `${CLOUD_ORIGIN}/${to.hash}` : null
    return to.protocol === 'https:' ? to.href : null
  } catch {
    return null
  }
}

/** Open those links in the computer's browser. Once, from startDesktop(). */
export function openLinksInBrowser(on: Window): void {
  on.addEventListener(
    'click',
    e => {
      if (e.defaultPrevented || e.button !== 0) return
      const a = e.composedPath().find((n): n is HTMLAnchorElement => (n as Node).nodeName?.toUpperCase() === 'A')
      const url = a?.href ? browserAddress(a.href, a.getAttribute('target'), on.location.href) : null
      if (!url) return
      e.preventDefault()
      openUrl(url).catch(() => showToast({ text: `Your browser didn’t open. The page is at ${url}`, error: true }))
    },
    true,
  )
}
