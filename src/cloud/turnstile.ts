// Cloudflare Turnstile, the bot check on creating an account and asking for an email code
// (worker/src/turnstile.ts). Cloudflare's script loads only the first time one of those is done,
// and only when this build has a site key (VITE_TURNSTILE_SITE_KEY) and the Worker says it checks.
// Each step renders a fresh widget for its own action: it shows only when Cloudflare wants a click
// (appearance "interaction-only"), and it's removed once it has given its token, which works once.
// The desktop window never runs it; there, those steps go through the browser.
//
// https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/

/** The header the token goes in (worker/src/turnstile.ts HUMAN_HEADER). */
export const HUMAN_HEADER = 'x-bhp-human'

/** Cloudflare's script, for widgets rendered from code. Allowed in the CSP (public/_headers). */
export const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

/** The steps it guards here (the Worker's app-link one is the desktop app's, which never runs the widget). */
export type HumanAction = 'signup' | 'email-signin'

/** This build's site key, or null when it was built without one (the check is off). */
export function turnstileSiteKey(): string | null {
  const key = (import.meta.env?.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim()
  return key || null
}

/** The part of Cloudflare's `window.turnstile` used here. */
export interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string
      action: string
      appearance: 'interaction-only'
      callback: (token: string) => void
      'error-callback': (code: string) => boolean | void
      'expired-callback': () => void
      'timeout-callback': () => void
    },
  ): string | undefined
  remove(widgetId: string): void
}

/** Why there's no token, in plain words. */
export class HumanCheckError extends Error {
  constructor(message = 'We couldn’t check that you’re a person. Check your connection, and that nothing is blocking challenges.cloudflare.com, then try again.') {
    super(message)
    this.name = 'HumanCheckError'
  }
}

let loading: Promise<TurnstileApi> | null = null

/** Add Cloudflare's script to the page, once; resolves when `window.turnstile` is there. */
export function loadTurnstile(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const w = window as Window & { turnstile?: TurnstileApi }
    if (w.turnstile) return resolve(w.turnstile)
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT
    script.async = true
    script.onload = () => (w.turnstile ? resolve(w.turnstile) : reject(new HumanCheckError()))
    script.onerror = () => reject(new HumanCheckError())
    document.head.appendChild(script)
  }).catch(e => {
    // Blocked or offline: the next try loads it again.
    loading = null
    throw e
  })
  return loading
}

/** Where the widget goes: the open sheet's spot for it (CloudLayer's Sheet), so a click it asks for is inside the sheet. */
let host: HTMLElement | null = null
export function setHumanHost(el: HTMLElement | null) {
  host = el
}

export interface HumanDeps {
  load?: () => Promise<TurnstileApi>
  /** The element to render into. */
  where?: () => HTMLElement | null
  /** How long to wait for a token (ms). */
  wait?: number
}

/** A token for this action, from a widget made for it and removed after. */
export async function humanToken(action: HumanAction, siteKey: string, deps: HumanDeps = {}): Promise<string> {
  const turnstile = await (deps.load ?? loadTurnstile)()
  const parent = (deps.where ?? (() => host))()
  if (!parent) throw new HumanCheckError()
  const box = parent.ownerDocument.createElement('div')
  parent.appendChild(box)
  let id: string | undefined
  try {
    return await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new HumanCheckError('The check that you’re a person took too long. Try again.')), deps.wait ?? 120_000)
      const fail = (e: HumanCheckError) => {
        clearTimeout(timer)
        reject(e)
      }
      id = turnstile.render(box, {
        sitekey: siteKey,
        action,
        appearance: 'interaction-only',
        callback: token => {
          clearTimeout(timer)
          resolve(token)
        },
        // Handled here (true), so the widget doesn't also throw it on the page.
        'error-callback': () => (fail(new HumanCheckError()), true),
        'expired-callback': () => fail(new HumanCheckError('The check that you’re a person ran out. Try again.')),
        'timeout-callback': () => fail(new HumanCheckError('The check that you’re a person ran out. Try again.')),
      })
    })
  } finally {
    if (id !== undefined) turnstile.remove(id)
    box.remove()
  }
}
