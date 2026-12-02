// A share link's address: the app's own address with the token after #/view/.
//
//   https://…/#/view/<token>            the plan
//   https://…/#/view/<token>?view=3d    the 3D view (Back and reload keep it)
//
// In the hash, not the path: browsers never send the part after # to a server or put it in a
// Referer, so the token stays out of logs and other sites' analytics, and the one-page app
// needs no new route on the Worker. The app then sends the token in a header.

export type SharedCanvas = 'plan' | '3d'

export interface ShareAddress {
  token: string
  view: SharedCanvas
}

// Every token is 43 characters (worker/src/shares.ts TOKEN_RE): one cut shorter is a broken link, not one to ask the server about.
const SHARE_RE = /^#\/view\/([A-Za-z0-9_-]{43})(?:\?(.*))?$/

/** The share link's parts, when the hash is one; null otherwise. */
export function readShareHash(hash: string): ShareAddress | null {
  const m = SHARE_RE.exec(hash)
  if (!m) return null
  const view = new URLSearchParams(m[2] ?? '').get('view') === '3d' ? '3d' : 'plan'
  return { token: m[1], view }
}

/**
 * Whether the hash is meant as a share link at all: anything under #/view/. One that
 * `readShareHash` can't read (cut short by an email program, or mangled) still isn't the app's
 * own address: it gets the shared view's "this link isn't complete" page, not the visitor's own
 * project opening without a word.
 */
export const isShareHash = (hash: string) => /^#\/view(?:[/?]|$)/.test(hash)

/** What a hash is, for telling one page from another: a share link's token, `broken` for a share link that can't be read, null for the app. */
export const shareKey = (hash: string): string | null => readShareHash(hash)?.token ?? (isShareHash(hash) ? 'broken' : null)

/** The hash for a shared view. The plan is the plain link. */
export const shareHash = (a: ShareAddress) => `#/view/${a.token}${a.view === '3d' ? '?view=3d' : ''}`

/** The whole link to send: this copy of the app's address, with the token. */
export function shareUrl(token: string, where: { origin: string } = location, base: string = import.meta.env?.BASE_URL ?? '/'): string {
  return `${where.origin}${base}${shareHash({ token, view: 'plan' })}`
}

/** A short, readable form of a link for the list: the address, and the token's first few letters. */
export function shortLink(url: string): string {
  const i = url.indexOf('#/view/')
  if (i < 0) return url
  const host = url.slice(0, i).replace(/^https?:\/\//, '').replace(/\/$/, '')
  return `${host}/#/view/${url.slice(i + 7, i + 13)}…`
}
