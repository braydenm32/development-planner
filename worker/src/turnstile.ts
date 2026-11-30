// Cloudflare Turnstile, the bot check on what a script could abuse with no account: asking for an
// email sign-in code (it sends email), creating an account (it guesses invite codes), and starting
// a desktop app link. The app runs Cloudflare's widget, sends its token in the X-BHP-Human header,
// and here it's checked with siteverify before anything else happens. The rate limits stay as
// they were, behind it.
//
// Off (the app works as before) until both halves are set: the site key (TURNSTILE_SITE_KEY, the
// same public key the app is built with, passed by the deploy) and the secret
// (wrangler secret put TURNSTILE_SECRET). Once on, a missing, bad or reused token, or a siteverify
// that can't be reached, is refused.
//
// https://developers.cloudflare.com/turnstile/get-started/server-side-validation/

import type { Env } from './env'
import { HttpError } from './http'

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

/** The header the app sends the widget's token in. */
export const HUMAN_HEADER = 'x-bhp-human'

/** What each protected step asks the widget for, so a token made for one can't be used for another. */
export type HumanAction = 'signup' | 'email-signin' | 'app-link'

/** Turnstile's tokens are at most 2048 characters. */
const TOKEN_MAX = 2048

/** Whether the check is on: both the site key and the secret are set. */
export const turnstileOn = (env: Env) => !!(env.TURNSTILE_SECRET?.trim() && env.TURNSTILE_SITE_KEY?.trim())

let saidOff = false

/** For tests: say it's off again, as a new Worker would. */
export function resetTurnstileNote() {
  saidOff = false
}

/** Said once per Worker instance, so the logs show why there's no check without filling up. */
function noteOff(env: Env) {
  if (saidOff) return
  saidOff = true
  const missing = [!env.TURNSTILE_SITE_KEY?.trim() && 'TURNSTILE_SITE_KEY', !env.TURNSTILE_SECRET?.trim() && 'TURNSTILE_SECRET'].filter(Boolean).join(' and ')
  console.log(`The Turnstile bot check is off: ${missing} not set.`)
}

const notHuman = () => new HttpError(403, 'human-check', 'We couldn’t check that you’re a person. Try again.')

/** What siteverify answers (only the fields used here). */
interface Verdict {
  success?: boolean
  hostname?: string
  action?: string
  'error-codes'?: string[]
}

/**
 * Siteverify, once more if the first try can't be reached or fails on Cloudflare's side. Both tries
 * carry the same idempotency key, so the retry isn't refused as a token used twice. Null when
 * neither got an answer.
 */
async function siteverify(body: Record<string, string>): Promise<Verdict | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(SITEVERIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) })
      if (res.ok) return (await res.json()) as Verdict
      await res.body?.cancel().catch(() => {})
      if (res.status < 500) return null
    } catch {
      // Not reached: try once more.
    }
  }
  return null
}

/**
 * Check the request's Turnstile token for this action, when the check is on; throws if it doesn't
 * pass. The token has to be good, made on this site's own address, and made for this action.
 */
export async function checkHuman(env: Env, req: Request, action: HumanAction): Promise<void> {
  if (!turnstileOn(env)) return noteOff(env)
  const token = req.headers.get(HUMAN_HEADER)?.trim()
  if (!token || token.length > TOKEN_MAX) throw notHuman()
  // The visitor's own address, whole (the rate limits' key shortens IPv6 ones).
  const ip = req.headers.get('cf-connecting-ip')
  const verdict = await siteverify({
    secret: env.TURNSTILE_SECRET!.trim(),
    response: token,
    ...(ip ? { remoteip: ip } : {}),
    idempotency_key: crypto.randomUUID(),
  })
  if (!verdict) throw new HttpError(500, 'human-check-down', 'The check that you’re a person couldn’t be done just now. Try again in a minute.')
  const codes = verdict['error-codes'] ?? []
  // Ours to fix, not the visitor's: the secret is wrong, or Cloudflare had trouble. Only the codes, never the token.
  if (codes.some(c => c === 'invalid-input-secret' || c === 'missing-input-secret' || c === 'internal-error')) console.warn('Turnstile siteverify said:', codes.join(', '))
  if (verdict.success !== true || verdict.hostname !== new URL(req.url).hostname || verdict.action !== action) throw notHuman()
}
