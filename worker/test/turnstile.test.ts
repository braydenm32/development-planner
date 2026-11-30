// The Turnstile bot check on sign-up, email sign-in codes and desktop app links, with siteverify
// stubbed (./siteverify.ts, Cloudflare's test keys): off until both keys are set, then every
// missing, bad or misplaced token is refused, siteverify trouble fails closed, and the rate limits
// still apply behind it.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HUMAN_HEADER, resetTurnstileNote } from '../src/turnstile'
import { ORIGIN, post } from './fakes'
import { RESEND_KEY, stubResend } from './mail'
import { INVITE, person, server } from './people'
import { DUMMY_TOKEN, SECRET_FAILS, SECRET_PASSES, SECRET_SPENT, SITE_KEY_PASSES, stubSiteverify } from './siteverify'

type Fetch = typeof fetch

const IP = '2001:db8:1:2:3:4:5:6'
/** A request as the app sends it once the widget has given a token (or without one). */
const asked = (body: unknown, token: string | null = DUMMY_TOKEN): RequestInit => {
  const init = post(body)
  return { ...init, headers: { ...(init.headers as Record<string, string>), 'cf-connecting-ip': IP, ...(token ? { [HUMAN_HEADER]: token } : {}) } }
}
const emailCode = (f: Fetch, token?: string | null) => f('/api/auth/email/start', asked({ email: 'ana@example.com' }, token))
const signup = (f: Fetch, token?: string | null, invite = INVITE) => f('/api/auth/signup/options', asked({ name: 'Ben', invite }, token))
const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error

/** A Worker with email on and, unless told otherwise, the bot check on with the test keys. */
function setUp(keys: { TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET?: string } = { TURNSTILE_SITE_KEY: SITE_KEY_PASSES, TURNSTILE_SECRET: SECRET_PASSES }) {
  const mail = stubResend()
  const verify = stubSiteverify()
  const s = server({ RESEND_API_KEY: RESEND_KEY, ...keys })
  return { s, mail, verify }
}

beforeEach(() => resetTurnstileNote())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('without both keys', () => {
  it('is off: no token needed, siteverify never asked, and the Worker says so in its log once', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const { s, verify } = setUp({})
    expect((await (await s.fetch('/api/health')).json()).human).toBe(false)
    // Making an account (the people helper sends no token) and asking for codes work as before.
    await person(s, 'Ana')
    expect((await emailCode(s.browser(), null)).status).toBe(200)
    expect((await emailCode(s.browser(), null)).status).toBe(200)
    expect(verify.fetch.mock.calls.filter(([u]) => String(u).includes('siteverify'))).toHaveLength(0)
    expect(verify.asked).toHaveLength(0)
    const said = log.mock.calls.map(c => String(c[0])).filter(t => /Turnstile/.test(t))
    expect(said).toEqual(['The Turnstile bot check is off: TURNSTILE_SITE_KEY and TURNSTILE_SECRET not set.'])
  })

  it('is off with only one of them, and names the one missing', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const { s, verify } = setUp({ TURNSTILE_SECRET: SECRET_PASSES })
    expect((await (await s.fetch('/api/health')).json()).human).toBe(false)
    expect((await signup(s.browser(), null)).status).toBe(200)
    expect(verify.asked).toHaveLength(0)
    expect(log.mock.calls.map(c => String(c[0]))).toContain('The Turnstile bot check is off: TURNSTILE_SITE_KEY not set.')

    resetTurnstileNote()
    const other = setUp({ TURNSTILE_SITE_KEY: SITE_KEY_PASSES })
    expect((await signup(other.s.browser(), null)).status).toBe(200)
    expect(log.mock.calls.map(c => String(c[0]))).toContain('The Turnstile bot check is off: TURNSTILE_SECRET not set.')
  })
})

describe('with both keys', () => {
  it('says so in health, and an email code goes once siteverify passes the token, with the visitor’s whole address', async () => {
    const { s, mail, verify } = setUp()
    expect((await (await s.fetch('/api/health')).json()).human).toBe(true)
    verify.action = 'email-signin'
    const res = await emailCode(s.browser())
    expect(res.status).toBe(200)
    expect(verify.asked).toHaveLength(1)
    const [a] = verify.asked
    expect(a).toMatchObject({ secret: SECRET_PASSES, response: DUMMY_TOKEN, remoteip: IP, contentType: 'application/json' })
    expect(a.idempotency_key).toMatch(/^[0-9a-f-]{36}$/)
    // No account has the address, so nothing was sent: the reply is the same either way.
    expect(mail.sent).toHaveLength(0)
  })

  it('refuses a request with no token, before siteverify or anything else', async () => {
    const { s, mail, verify } = setUp()
    for (const res of [await emailCode(s.browser(), null), await signup(s.browser(), null)]) {
      expect(res.status).toBe(403)
      expect(await errorOf(res)).toBe('human-check')
    }
    // A token too long to be one isn't sent on either.
    expect((await emailCode(s.browser(), 'x'.repeat(2049))).status).toBe(403)
    expect(verify.asked).toHaveLength(0)
    expect(mail.sent).toHaveLength(0)
  })

  it('refuses a token siteverify fails, or one already spent', async () => {
    for (const secret of [SECRET_FAILS, SECRET_SPENT]) {
      const { s, verify } = setUp({ TURNSTILE_SITE_KEY: SITE_KEY_PASSES, TURNSTILE_SECRET: secret })
      verify.action = 'signup'
      const res = await signup(s.browser())
      expect(res.status).toBe(403)
      expect(await errorOf(res)).toBe('human-check')
      expect(verify.asked).toHaveLength(1)
    }
  })

  it('refuses a passing token made on another site, or for another step', async () => {
    const { s, verify } = setUp()
    verify.action = 'email-signin'
    verify.hostname = 'elsewhere.example.com'
    expect((await emailCode(s.browser())).status).toBe(403)
    verify.hostname = new URL(ORIGIN).hostname
    verify.action = 'signup'
    expect((await emailCode(s.browser())).status).toBe(403)
    verify.action = 'email-signin'
    expect((await emailCode(s.browser())).status).toBe(200)
  })

  it('checks the token before the invite code, so codes can’t be guessed without one', async () => {
    const { s, verify } = setUp()
    const res = await signup(s.browser(), null, 'a-guess')
    expect(await errorOf(res)).toBe('human-check')
    verify.action = 'signup'
    expect(await errorOf(await signup(s.browser(), DUMMY_TOKEN, 'a-guess'))).toBe('invite')
    expect((await signup(s.browser())).status).toBe(200)
  })

  it('tries siteverify once more with the same key when it can’t be reached, and fails closed when it still can’t', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { s, mail, verify } = setUp()
    verify.action = 'email-signin'
    verify.unreachable = 1
    expect((await emailCode(s.browser())).status).toBe(200)
    expect(verify.asked).toHaveLength(2)
    expect(verify.asked[0].idempotency_key).toBe(verify.asked[1].idempotency_key)

    verify.unreachable = 2
    const down = await emailCode(s.browser())
    expect(down.status).toBe(500)
    expect(await errorOf(down)).toBe('human-check-down')

    verify.status = 503
    expect((await emailCode(s.browser())).status).toBe(500)
    expect(mail.sent).toHaveLength(0)
    expect(warn).not.toHaveBeenCalled()
  })

  it('notes a wrong secret in the log (the codes only), and refuses', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { s } = setUp({ TURNSTILE_SITE_KEY: SITE_KEY_PASSES, TURNSTILE_SECRET: 'not-a-secret' })
    expect((await emailCode(s.browser())).status).toBe(403)
    expect(warn).toHaveBeenCalledWith('Turnstile siteverify said:', 'invalid-input-secret')
    expect(JSON.stringify(warn.mock.calls)).not.toContain(DUMMY_TOKEN)
  })

  it('keeps the rate limits behind it', async () => {
    const { s, verify } = setUp()
    verify.action = 'email-signin'
    const statuses = []
    for (let i = 0; i < 4; i++) statuses.push((await emailCode(s.browser())).status)
    expect(statuses).toEqual([200, 200, 200, 429])
  })

  it('lets the desktop app start a link without a token (its window can’t run the widget), but not a page elsewhere', async () => {
    const { s, verify } = setUp()
    const fromApp = await s.fetch('/api/app/link', { ...asked({}, null), headers: { ...(asked({}, null).headers as Record<string, string>), origin: 'tauri://localhost', 'sec-fetch-site': 'cross-site' } })
    expect(fromApp.status).toBe(200)
    expect(verify.asked).toHaveLength(0)
    const fromPage = await s.fetch('/api/app/link', asked({}, null))
    expect(fromPage.status).toBe(403)
    expect(await errorOf(fromPage)).toBe('human-check')
    verify.action = 'app-link'
    expect((await s.fetch('/api/app/link', asked({}))).status).toBe(200)
  })

  it('leaves sign-in with a passkey, and share links, as they were', async () => {
    const { s } = setUp({})
    const ana = await person(s, 'Ana')
    s.env.TURNSTILE_SITE_KEY = SITE_KEY_PASSES
    s.env.TURNSTILE_SECRET = SECRET_PASSES
    expect((await ana.signIn()).status).toBe(200)
    expect((await s.browser()('/api/shared', { headers: { 'x-bhp-share': 'not-a-token' } })).status).not.toBe(403)
  })
})
