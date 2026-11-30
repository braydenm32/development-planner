// Turnstile's siteverify, stubbed for tests, with Cloudflare's documented test keys: nothing reaches
// the network. The secret decides the answer, as Cloudflare's test secrets do (always passes,
// always fails, token already spent); the hostname and action it reports can be set, to see each
// check. Any other fetch goes on to what the global fetch was before (Resend's stub, ./mail.ts).
// https://developers.cloudflare.com/turnstile/troubleshooting/testing/

import { vi } from 'vitest'
import { SITEVERIFY_URL } from '../src/turnstile'
import { ORIGIN } from './fakes'

/** Cloudflare's test site keys: always passes, always blocks. */
export const SITE_KEY_PASSES = '1x00000000000000000000AA'
export const SITE_KEY_BLOCKS = '2x00000000000000000000AB'
/** Cloudflare's test secrets: always passes, always fails, and "token already spent". */
export const SECRET_PASSES = '1x0000000000000000000000000000000AA'
export const SECRET_FAILS = '2x0000000000000000000000000000000AA'
export const SECRET_SPENT = '3x0000000000000000000000000000000AA'
/** The token the test site keys' widget gives. */
export const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'

export interface Asked {
  secret: string
  response: string
  remoteip?: string
  idempotency_key?: string
  contentType: string | null
}

export function stubSiteverify() {
  const before = globalThis.fetch
  const box = {
    asked: [] as Asked[],
    /** What a passing answer says the token was made on, and for (the widget's action). */
    hostname: new URL(ORIGIN).hostname,
    action: '',
    /** Tries that fail to connect, then a status to answer with (200 by default). */
    unreachable: 0,
    status: 200,
  }
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url !== SITEVERIFY_URL) return before(input, init)
    const body = JSON.parse(String(init?.body)) as Omit<Asked, 'contentType'>
    box.asked.push({ ...body, contentType: new Headers(init?.headers).get('content-type') })
    if (box.unreachable > 0) {
      box.unreachable--
      throw new TypeError('fetch failed')
    }
    if (box.status !== 200) return new Response('{}', { status: box.status })
    const pass = body.secret === SECRET_PASSES && body.response.length > 0
    const codes = pass ? [] : body.secret === SECRET_SPENT ? ['timeout-or-duplicate'] : body.secret === SECRET_FAILS ? ['invalid-input-response'] : ['invalid-input-secret']
    return Response.json({ success: pass, 'error-codes': codes, ...(pass ? { hostname: box.hostname, action: box.action, challenge_ts: new Date(0).toISOString() } : {}) })
  })
  vi.stubGlobal('fetch', fetch)
  return Object.assign(box, { fetch })
}
