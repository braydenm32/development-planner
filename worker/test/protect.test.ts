// The account's protections: signing out everywhere else, removing a passkey, the question after a
// recovery, a fresh sign-in before anything that changes who can get in, the word to an old email
// address, and sign-in codes that a stranger who knows the address can't block. Each is tried the
// way it should work and the ways it should be refused, and never touches anyone else's account.

import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ASK_TRIES_A_DAY, CODE_TRIES, CONFIRMS_A_DAY, EMAILS_A_DAY } from '../src/emailAuth'
import { FRESH_MS } from '../src/fresh'
import worker from '../src/index'
import { APP_ORIGINS } from '../src/session'
import { softPasskey } from './authenticator'
import { ORIGIN, post, type TestServer } from './fakes'
import { RESEND_KEY, stubResend } from './mail'
import { DAY, INVITE, person, rowsOf, server, type Person } from './people'

type Fetch = typeof fetch
type Mail = ReturnType<typeof stubResend>
const MINUTE = 60_000
const from = (ip: string, init: RequestInit): RequestInit => ({ ...init, headers: { ...(init.headers as Record<string, string>), 'cf-connecting-ip': ip } })
const body = async (r: Response | Promise<Response>) => (await r).json()
const notThe = (code: string) => (code === '000000' ? '111111' : '000000')
const signedInAs = async (f: Fetch) => (await body(f('/api/session'))).user?.name ?? null
const passkeysOf = async (f: Fetch) => (await body(f('/api/account'))).passkeys as { id: string; created: number }[]

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function setUp() {
  const mail = stubResend()
  const s = server({ RESEND_API_KEY: RESEND_KEY })
  return { s, mail, ana: await person(s, 'Ana'), ben: await person(s, 'Ben') }
}

/** Sign in on another browser with a passkey. */
async function signIn(f: Fetch, key: Person['key']) {
  const o = await body(f('/api/auth/login/options', post({})))
  return f('/api/auth/login/verify', post({ challengeId: o.challengeId, response: await key.get(o.options) }))
}

/** Add a passkey made by another device to the account signed in on `f`. */
async function addPasskey(f: Fetch, key = softPasskey(ORIGIN)) {
  const o = await body(f('/api/auth/passkey/options', post({})))
  expect((await f('/api/auth/passkey/verify', post({ challengeId: o.challengeId, response: await key.create(o.options) }))).status).toBe(200)
  return key
}

/** The desktop app, let in by the browser `f`: its requests, with its token and no cookie. */
async function desktop(s: TestServer, f: Fetch): Promise<Fetch> {
  const origin = [...APP_ORIGINS][0]
  const as = (token?: string): Fetch => (input, init) => s.browser()(input, { ...init, headers: { ...(init?.headers as Record<string, string>), origin, ...(token ? { authorization: `Bearer ${token}` } : {}) } })
  const l = await body(as()('/api/app/link', post({})))
  expect((await f(`/api/app/link/${l.code}/approve`, post({}))).status).toBe(200)
  return as((await body(as()('/api/app/link/claim', post({ code: l.code, secret: l.secret })))).token)
}

async function addEmail(f: Fetch, mail: Mail, email: string) {
  expect((await f('/api/account/email/start', post({ email }))).status).toBe(200)
  expect((await f('/api/account/email/confirm', post({ email, code: mail.codeFor(email) }))).status).toBe(200)
}

/** Check again it's the owner, with a passkey. */
async function check(f: Fetch, key: Person['key']) {
  const o = await body(f('/api/auth/fresh/options', post({})))
  return f('/api/auth/fresh/verify', post({ challengeId: o.challengeId, response: await key.get(o.options) }))
}

describe('signing out everywhere else', () => {
  it('ends every other browser and desktop app, one let in but not yet signed in too, and keeps this one', async () => {
    const { s, ana, ben } = await setUp()
    const lost = s.browser()
    expect((await signIn(lost, ana.key)).status).toBe(200)
    const app = await desktop(s, lost)
    expect(await signedInAs(app)).toBe('Ana')
    // The lost browser lets another app in, which hasn't collected its token yet.
    const pending = await body(s.browser()('/api/app/link', { ...post({}), headers: { ...(post({}).headers as Record<string, string>), origin: 'tauri://localhost' } }))
    expect((await lost(`/api/app/link/${pending.code}/approve`, post({}))).status).toBe(200)
    const bens = rowsOf(s, ben.id)

    const res = await ana.fetch('/api/auth/logout/others', post({}))
    expect(await res.json()).toEqual({ ok: true, signedOut: 2, passkeysRemoved: 0 })
    expect(await signedInAs(ana.fetch)).toBe('Ana')
    for (const f of [lost, app]) {
      expect(await signedInAs(f)).toBeNull()
      expect((await f('/api/projects')).status).toBe(401)
    }
    expect((await s.browser()('/api/app/link/claim', post({ code: pending.code, secret: pending.secret }))).status).toBe(404)
    expect(rowsOf(s, ben.id)).toEqual(bens)
    // Her passkeys are as they were, and doing it again is harmless.
    expect(await passkeysOf(ana.fetch)).toHaveLength(1)
    expect((await body(ana.fetch('/api/auth/logout/others', post({})))).signedOut).toBe(0)
  })

  it('can be done from the desktop app, long after signing in, and needs a session and the app’s header', async () => {
    const { s, ana } = await setUp()
    const app = await desktop(s, ana.fetch)
    s.clock.now += DAY
    expect((await body(app('/api/auth/logout/others', post({})))).signedOut).toBe(1)
    expect(await signedInAs(ana.fetch)).toBeNull()
    expect(await signedInAs(app)).toBe('Ana')
    expect((await s.browser()('/api/auth/logout/others', post({}))).status).toBe(401)
    expect((await ana.fetch('/api/auth/logout/others', { method: 'POST', body: '{}' })).status).toBe(403)
  })
})

describe('removing a passkey', () => {
  it('stops that passkey signing in, and leaves the others', async () => {
    const { s, ana, ben } = await setUp()
    const phone = await addPasskey(ana.fetch)
    const keys = await passkeysOf(ana.fetch)
    expect(keys).toHaveLength(2)
    const bens = rowsOf(s, ben.id)
    const phoneId = keys.find(k => k.id !== ana.key.credentials.map(c => Buffer.from(c.id).toString('base64url'))[0])!.id
    expect((await ana.fetch('/api/auth/passkey/remove', post({ id: phoneId }))).status).toBe(200)
    expect((await body(signIn(s.browser(), phone))).error).toBe('unknown-passkey')
    expect((await signIn(s.browser(), ana.key)).status).toBe(200)
    // It's gone already; someone else's, and nonsense, are refused.
    expect((await ana.fetch('/api/auth/passkey/remove', post({ id: phoneId }))).status).toBe(404)
    const [benKey] = await passkeysOf(ben.fetch)
    expect((await ana.fetch('/api/auth/passkey/remove', post({ id: benKey.id }))).status).toBe(404)
    for (const id of [undefined, '', 7, 'x'.repeat(2000)]) expect((await ana.fetch('/api/auth/passkey/remove', post({ id }))).status).toBe(400)
    expect(rowsOf(s, ben.id)).toEqual(bens)
  })

  it('refuses the last one unless a recovery code or an email that codes can reach is there', async () => {
    const { s, mail, ana } = await setUp()
    const [{ id }] = await passkeysOf(ana.fetch)
    const remove = () => ana.fetch('/api/auth/passkey/remove', post({ id }))
    const db = s.env.DB.sqlite
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(ana.id)
    const no = await remove()
    expect(no.status).toBe(400)
    expect(await no.json()).toEqual({ error: 'last-passkey', message: 'This is your only way in, so it can’t be removed. Make a recovery code or add an email first.' })
    expect(await passkeysOf(ana.fetch)).toHaveLength(1)
    // An email counts only while codes can be sent.
    await addEmail(ana.fetch, mail, 'ana@example.com')
    s.env.RESEND_API_KEY = undefined
    expect((await remove()).status).toBe(400)
    s.env.RESEND_API_KEY = RESEND_KEY
    expect((await remove()).status).toBe(200)
    expect(await passkeysOf(ana.fetch)).toEqual([])
    // With a recovery code alone, it can go too.
    const cara = await person(s, 'Cara')
    expect((await cara.fetch('/api/auth/passkey/remove', post({ id: (await passkeysOf(cara.fetch))[0].id }))).status).toBe(200)
  })

  it('can’t take the last two at the same moment', async () => {
    const { s, ana } = await setUp()
    await addPasskey(ana.fetch)
    s.env.DB.sqlite.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(ana.id)
    const res = await Promise.all((await passkeysOf(ana.fetch)).map(k => ana.fetch('/api/auth/passkey/remove', post({ id: k.id }))))
    expect(res.map(r => r.status).sort()).toEqual([200, 400])
  })
})

describe('after a recovery code', () => {
  async function recovered() {
    const { s, ana, ben } = await setUp()
    const code = (await body(ana.fetch('/api/auth/recovery-code', post({})))).recoveryCode as string
    await addPasskey(ana.fetch)
    const app = await desktop(s, ana.fetch)
    const f = s.browser()
    const key = softPasskey(ORIGIN)
    const o = await body(f('/api/auth/recover/options', post({ code })))
    const back = await body(f('/api/auth/recover/verify', post({ challengeId: o.challengeId, response: await key.create(o.options) })))
    return { s, ana, ben, app, f, key, back }
  }

  it('signs out the other devices and removes the old passkeys, keeping the new one', async () => {
    const { s, ana, ben, app, f, key, back } = await recovered()
    expect(back.passkey).toMatch(/^[\w-]{10,}$/)
    expect(await passkeysOf(f)).toHaveLength(3)
    const bens = rowsOf(s, ben.id)
    expect(await body(f('/api/auth/logout/others', post({ keepPasskey: back.passkey })))).toEqual({ ok: true, signedOut: 2, passkeysRemoved: 2 })
    expect((await passkeysOf(f)).map(k => k.id)).toEqual([back.passkey])
    for (const gone of [ana.fetch, app]) expect(await signedInAs(gone)).toBeNull()
    expect((await body(signIn(s.browser(), ana.key))).error).toBe('unknown-passkey')
    expect((await signIn(s.browser(), key)).status).toBe(200)
    expect(rowsOf(s, ben.id)).toEqual(bens)
  })

  it('changes nothing when it isn’t asked for, or names a passkey that isn’t the account’s', async () => {
    const { s, ana, ben, app, f } = await recovered()
    const before = rowsOf(s, ana.id)
    const [benKey] = await passkeysOf(ben.fetch)
    for (const keepPasskey of [benKey.id, 'nothing', '', null, 7]) expect((await f('/api/auth/logout/others', post({ keepPasskey }))).status, String(keepPasskey)).toBe(400)
    expect(rowsOf(s, ana.id)).toEqual(before)
    expect(await signedInAs(app)).toBe('Ana')
    expect(await signedInAs(ana.fetch)).toBe('Ana')
  })

  it('needs a fresh sign-in to take the passkeys, as removing one does', async () => {
    const { s, app, f, key, back } = await recovered()
    expect((await body(app('/api/auth/logout/others', post({ keepPasskey: back.passkey })))).error).toBe('website-only')
    s.clock.now += FRESH_MS + 1
    expect((await body(f('/api/auth/logout/others', post({ keepPasskey: back.passkey })))).error).toBe('sign-in-again')
    expect(await passkeysOf(f)).toHaveLength(3)
    expect((await check(f, key)).status).toBe(200)
    expect((await f('/api/auth/logout/others', post({ keepPasskey: back.passkey }))).status).toBe(200)
  })
})

describe('a fresh sign-in before what changes who can get in', () => {
  /** Every guarded step, as [path, body]. None gets as far as doing anything when it's refused. */
  const guarded: [string, unknown][] = [
    ['/api/auth/recovery-code', {}],
    ['/api/auth/passkey/options', {}],
    ['/api/auth/passkey/verify', { challengeId: 'x', response: {} }],
    ['/api/auth/passkey/remove', { id: 'x' }],
    ['/api/account/email/start', { email: 'thief@example.com' }],
    ['/api/account/email/confirm', { email: 'thief@example.com', code: '123456' }],
    ['/api/account/email/remove', {}],
    ['/api/account/delete', {}],
  ]

  it('refuses each once ten minutes have passed, changing and sending nothing, and says the same to the app', async () => {
    const { s, mail, ana } = await setUp()
    await addEmail(ana.fetch, mail, 'ana@example.com')
    expect((await body(ana.fetch('/api/account'))).fresh).toBe(true)
    // Past the longest a step already begun may take, so the second halves are refused too.
    s.clock.now += FRESH_MS + 10 * MINUTE + 1
    expect((await body(ana.fetch('/api/account'))).fresh).toBe(false)
    const before = rowsOf(s, ana.id)
    const sent = mail.sent.length
    for (const [path, what] of guarded) {
      const res = await ana.fetch(path, post(what))
      expect(res.status, path).toBe(403)
      const said = await res.json()
      expect(said.error, path).toBe('sign-in-again')
      expect(said.message, path).toMatch(/check it’s you/)
    }
    expect(rowsOf(s, ana.id)).toEqual(before)
    expect(mail.sent).toHaveLength(sent)
    // Using the account otherwise doesn't ask, and doesn't count as signing in.
    expect((await ana.fetch('/api/projects')).status).toBe(200)
    expect((await body(ana.fetch('/api/account'))).fresh).toBe(false)
  })

  it('lets them through up to ten minutes after signing in, and not a moment later', async () => {
    const { s, ana } = await setUp()
    s.clock.now += FRESH_MS
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(200)
    s.clock.now += 1
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(403)
    // Signing in again, on this browser, starts the ten minutes again.
    expect((await ana.signIn()).status).toBe(200)
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(200)
  })

  it('lets a passkey or an email that was begun in time be finished', async () => {
    const { s, mail, ana } = await setUp()
    s.clock.now += FRESH_MS - MINUTE
    const o = await body(ana.fetch('/api/auth/passkey/options', post({})))
    expect((await ana.fetch('/api/account/email/start', post({ email: 'ana@example.com' }))).status).toBe(200)
    s.clock.now += 4 * MINUTE
    expect((await ana.fetch('/api/auth/passkey/verify', post({ challengeId: o.challengeId, response: await softPasskey(ORIGIN).create(o.options) }))).status).toBe(200)
    expect((await ana.fetch('/api/account/email/confirm', post({ email: 'ana@example.com', code: mail.codeFor('ana@example.com') }))).status).toBe(200)
    expect((await ana.fetch('/api/auth/passkey/options', post({}))).status).toBe(403)
  })

  it('takes one of the account’s own passkeys, for this browser only', async () => {
    const { s, ana, ben } = await setUp()
    const other = s.browser()
    await signIn(other, ana.key)
    s.clock.now += FRESH_MS + 1
    const o = await body(ana.fetch('/api/auth/fresh/options', post({})))
    expect(o.options.allowCredentials).toHaveLength(1)
    // Someone else's passkey, a good one, isn't this account's owner.
    const wrong = await ana.fetch('/api/auth/fresh/verify', post({ challengeId: o.challengeId, response: await ben.key.get(o.options) }))
    expect(wrong.status).toBe(400)
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(403)
    // A check begun by someone else, or one meant for signing in, doesn't do either.
    await ben.signIn()
    const bens = await body(ben.fetch('/api/auth/fresh/options', post({})))
    expect((await ana.fetch('/api/auth/fresh/verify', post({ challengeId: bens.challengeId, response: await ana.key.get(bens.options) }))).status).toBe(400)
    const login = await body(ana.fetch('/api/auth/login/options', post({})))
    expect((await ana.fetch('/api/auth/fresh/verify', post({ challengeId: login.challengeId, response: await ana.key.get(login.options) }))).status).toBe(400)
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(403)

    expect((await check(ana.fetch, ana.key)).status).toBe(200)
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(200)
    expect((await other('/api/auth/recovery-code', post({}))).status).toBe(403)
    expect((await s.browser()('/api/auth/fresh/options', post({}))).status).toBe(401)
  })

  it('takes a code emailed to the account’s own address, five tries at it', async () => {
    const { s, mail, ana } = await setUp()
    await addEmail(ana.fetch, mail, 'ana@example.com')
    s.clock.now += FRESH_MS + 1
    const start = () => ana.fetch('/api/auth/fresh/email/start', post({}))
    const enter = (code: string) => ana.fetch('/api/auth/fresh/email/verify', post({ code }))
    expect((await start()).status).toBe(200)
    expect(mail.sent.at(-1)).toMatchObject({ to: 'ana@example.com' })
    expect(mail.sent.at(-1)!.text).toContain('to show it’s you')
    const first = mail.codeFor('ana@example.com')
    // It isn't a sign-in code, and a sign-in code isn't one of these.
    expect((await s.browser()('/api/auth/email/verify', post({ email: 'ana@example.com', code: first }))).status).toBe(400)
    for (let i = 0; i < CODE_TRIES; i++) expect((await enter(notThe(first))).status).toBe(400)
    expect((await enter(first)).status).toBe(400)
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(403)
    await start()
    const code = mail.codeFor('ana@example.com')
    expect((await enter(code)).status).toBe(200)
    expect((await enter(code)).status).toBe(400)
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(200)
  })

  it('limits those codes by account, so strangers asking for sign-in codes can’t use them up', async () => {
    const { s, mail, ana, ben } = await setUp()
    await addEmail(ana.fetch, mail, 'ana@example.com')
    for (let i = 0; i < 12; i++) await s.browser()('/api/auth/email/start', from(`198.51.100.${i}`, post({ email: 'ana@example.com', ask: null })))
    const statuses = []
    for (let i = 0; i <= CONFIRMS_A_DAY; i++) statuses.push((await ana.fetch('/api/auth/fresh/email/start', from(`203.0.113.${i}`, post({})))).status)
    expect(statuses).toEqual([...Array(CONFIRMS_A_DAY).fill(200), 429])
    // No address, no code; and nothing without a session.
    expect((await body(ben.fetch('/api/auth/fresh/email/start', post({})))).error).toBe('no-email')
    expect((await ben.fetch('/api/auth/fresh/email/verify', post({ code: '123456' }))).status).toBe(400)
    expect((await s.browser()('/api/auth/fresh/email/start', post({}))).status).toBe(401)
  })

  it('sends the desktop app to the website, however lately it signed in, and whatever way its token is sent', async () => {
    const { s, mail, ana } = await setUp()
    await addEmail(ana.fetch, mail, 'ana@example.com')
    const app = await desktop(s, ana.fetch)
    const before = rowsOf(s, ana.id)
    const paths: [string, unknown][] = [...guarded, ['/api/auth/fresh/options', {}], ['/api/auth/fresh/verify', {}], ['/api/auth/fresh/email/start', {}], ['/api/auth/fresh/email/verify', { code: '123456' }]]
    for (const [path, what] of paths) {
      const res = await app(path, post(what))
      expect(res.status, path).toBe(403)
      const said = await res.json()
      expect(said.error, path).toBe('website-only')
      expect(said.message, path).toContain('contourandgable.com')
    }
    expect((await body(app('/api/account'))).fresh).toBe(false)
    expect(rowsOf(s, ana.id)).toEqual(before)

    // A token from an app signed in by email, sent as a website's cookie, is no fresher.
    const inApp = { origin: 'tauri://localhost' }
    const send = (path: string, what: unknown) => s.browser()(path, { ...post(what), headers: { ...(post(what).headers as Record<string, string>), ...inApp } })
    await send('/api/auth/email/start', { email: 'ana@example.com' })
    const { token } = await body(send('/api/auth/email/verify', { email: 'ana@example.com', code: mail.codeFor('ana@example.com') }))
    const asCookie: RequestInit = { ...post({}), headers: { ...(post({}).headers as Record<string, string>), cookie: `__Host-bhp_session=${token}` } }
    expect((await s.browser()('/api/projects', { headers: { cookie: `__Host-bhp_session=${token}` } })).status).toBe(200)
    expect((await body(s.browser()('/api/auth/recovery-code', asCookie))).error).toBe('sign-in-again')
  })

  it('counts a session from before this as not fresh, until it’s checked', async () => {
    const { s, ana } = await setUp()
    s.env.DB.sqlite.prepare('UPDATE sessions SET verified = NULL').run()
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(403)
    expect((await check(ana.fetch, ana.key)).status).toBe(200)
    expect((await ana.fetch('/api/auth/recovery-code', post({}))).status).toBe(200)
  })
})

describe('the word to an old email address', () => {
  it('goes when the address is changed or removed, and says neither the new one nor whose account', async () => {
    const { mail, ana } = await setUp()
    await addEmail(ana.fetch, mail, 'old@example.com')
    // Nothing for a first address, nor for the same one proved again.
    await addEmail(ana.fetch, mail, 'old@example.com')
    const about = () => mail.sent.filter(m => !/\d{6}/.test(m.subject))
    expect(about()).toEqual([])
    await addEmail(ana.fetch, mail, 'new@example.com')
    expect(about()).toHaveLength(1)
    expect(about()[0]).toMatchObject({ to: 'old@example.com', subject: 'The email on your Contour & Gable account was changed' })
    expect((await ana.fetch('/api/account/email/remove', post({}))).status).toBe(200)
    expect(about()).toHaveLength(2)
    expect(about()[1]).toMatchObject({ to: 'new@example.com', subject: 'Your email was removed from your Contour & Gable account' })
    for (const m of about())
      for (const text of [m.text, m.html]) {
        expect(text).not.toMatch(/Ana|new@|old@|https?:|href/)
        expect(text).toContain('If it wasn’t, someone else may be in your account.')
      }
    // Nothing to remove, no one to tell.
    await ana.fetch('/api/account/email/remove', post({}))
    expect(about()).toHaveLength(2)
  })

  it('still goes when the day’s emails are used up, after the reply, and a failure doesn’t undo the change or name the address', async () => {
    const { s, mail, ana } = await setUp()
    await addEmail(ana.fetch, mail, 'old@example.com')
    s.env.DB.sqlite.prepare("UPDATE rate_limits SET count = ? WHERE key = 'email-sent'").run(EMAILS_A_DAY)
    const logs: string[] = []
    vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(' ')))
    mail.status = 500
    let letGo!: () => void
    mail.hold = new Promise<void>(r => (letGo = r))
    // Through the Worker itself, whose clock is the real one, so its session is made fresh by that.
    s.env.DB.sqlite.prepare('UPDATE sessions SET verified = ?, expires = ?').run(Date.now(), Date.now() + DAY)
    const { token } = await cookieOf(s, ana)
    const later: Promise<unknown>[] = []
    const res = await worker.fetch(new Request(`${ORIGIN}/api/account/email/remove`, { ...post({}), headers: { ...(post({}).headers as Record<string, string>), cookie: token } }), s.env, { waitUntil: p => void later.push(p) })
    expect(res.status).toBe(200)
    expect(later).toHaveLength(1)
    const n = mail.sent.length
    letGo()
    await Promise.all(later)
    expect(mail.sent.slice(n).map(m => m.to)).toEqual(['old@example.com'])
    expect(logs).toHaveLength(1)
    expect(logs[0]).not.toContain('example')
    expect((await body(ana.fetch('/api/account'))).email).toBeNull()
  })
})

/** A cookie header for a new session of someone's, fresh by the real clock. */
async function cookieOf(s: TestServer, p: Person) {
  const { sessionInsert, sessionCookie } = await import('../src/session')
  const made = await sessionInsert(s.env, p.id, Date.now())
  await made.stmt.run()
  return { token: sessionCookie(made.token).split(';')[0] }
}

describe('sign-in codes a stranger can’t block', () => {
  const ask = async (f: Fetch, email: string, ip = '198.51.100.7', before: unknown = null) => (await body(f('/api/auth/email/start', from(ip, post({ email, ask: before }))))).ask as string
  const enter = (f: Fetch, email: string, code: string, id: unknown, ip = '198.51.100.7') => f('/api/auth/email/verify', from(ip, post({ email, code, ...(id === undefined ? {} : { ask: id }) })))

  async function withEmail() {
    const all = await setUp()
    await addEmail(all.ana.fetch, all.mail, 'ana@example.com')
    return all
  }

  it('signs in with the code and the id that browser was given, once', async () => {
    const { s, mail } = await withEmail()
    const f = s.browser()
    const id = await ask(f, 'ana@example.com')
    expect(id).toMatch(/^[\w-]{32}$/)
    const code = mail.codeFor('ana@example.com')
    const dump = JSON.stringify(s.env.DB.sqlite.prepare('SELECT * FROM email_asks').all())
    for (const secret of [id, code, 'ana@example.com']) expect(dump).not.toContain(secret)
    expect((await enter(f, 'ana@example.com', code, id)).status).toBe(200)
    expect(await signedInAs(f)).toBe('Ana')
    expect((await enter(s.browser(), 'ana@example.com', code, id)).status).toBe(400)
  })

  it('refuses the right code without its id, with another’s, or for another address', async () => {
    const { s, mail } = await withEmail()
    const id = await ask(s.browser(), 'ana@example.com')
    const code = mail.codeFor('ana@example.com')
    const theirs = await ask(s.browser(), 'stranger@example.com')
    for (const wrong of [undefined, null, '', 'x', 7, 'A'.repeat(32), theirs]) expect((await enter(s.browser(), 'ana@example.com', code, wrong)).status, String(wrong)).toBe(400)
    expect((await enter(s.browser(), 'stranger@example.com', code, id)).status).toBe(400)
    expect((await enter(s.browser(), 'ana@example.com', code, id)).status).toBe(200)
  })

  it('lets the owner in however many wrong codes a stranger types, with ids of their own or none', async () => {
    const { s, mail } = await withEmail()
    const id = await ask(s.browser(), 'ana@example.com', '203.0.113.1')
    const code = mail.codeFor('ana@example.com')
    // The stranger asks too, which doesn't replace the owner's code, and tries well past every limit there was.
    const theirs = await ask(s.browser(), 'ana@example.com', '198.51.100.1')
    const elsewhere = await ask(s.browser(), 'stranger@example.com', '198.51.100.1')
    let ip = 0
    const guess = (with_: unknown) => enter(s.browser(), 'ana@example.com', notThe(code), with_, `198.18.${ip % 250}.${1 + Math.floor(ip++ / 250)}`)
    for (const with_ of [theirs, elsewhere, undefined, 'A'.repeat(32)]) for (let i = 0; i < 130; i++) await guess(with_)
    expect((await guess(undefined)).status).toBe(429)
    expect((await enter(s.browser(), 'ana@example.com', code, id, '203.0.113.1')).status).toBe(200)
  })

  it('dies after five wrong tries with its id, and a new ask starts again', async () => {
    const { s, mail } = await withEmail()
    const f = s.browser()
    const id = await ask(f, 'ana@example.com')
    const code = mail.codeFor('ana@example.com')
    for (let i = 0; i < CODE_TRIES; i++) expect((await enter(f, 'ana@example.com', notThe(code), id)).status).toBe(400)
    expect((await enter(f, 'ana@example.com', code, id)).status).toBe(400)
    const next = await ask(f, 'ana@example.com', undefined, id)
    expect((await enter(f, 'ana@example.com', mail.codeFor('ana@example.com'), next)).status).toBe(200)
  })

  it('stops a code when the same browser asks for another, and after ten minutes', async () => {
    const { s, mail } = await withEmail()
    const f = s.browser()
    const id = await ask(f, 'ana@example.com')
    const code = mail.codeFor('ana@example.com')
    const next = await ask(f, 'ana@example.com', undefined, id)
    expect((await enter(f, 'ana@example.com', code, id)).status).toBe(400)
    s.clock.now += 10 * MINUTE
    expect((await enter(f, 'ana@example.com', mail.codeFor('ana@example.com'), next)).status).toBe(400)
  })

  it('keeps a higher daily limit for an address as a backstop', async () => {
    const { s, mail } = await withEmail()
    const id = await ask(s.browser(), 'ana@example.com')
    const db = s.env.DB.sqlite
    await enter(s.browser(), 'ana@example.com', notThe(mail.codeFor('ana@example.com')), id)
    expect(ASK_TRIES_A_DAY).toBeGreaterThan(20)
    expect(db.prepare("UPDATE rate_limits SET count = ? WHERE key LIKE 'email-ask-day:%'").run(ASK_TRIES_A_DAY).changes).toBe(1)
    const res = await enter(s.browser(), 'ana@example.com', mail.codeFor('ana@example.com'), id)
    expect(res.status).toBe(429)
    expect((await res.json()).message).toMatch(/Too many wrong codes for this email today/)
  })

  it('says nothing about whether an address has an account: the asks and the tries go the same way', async () => {
    const { s, mail } = await withEmail()
    const shape = async (r: Response) => ({ status: r.status, headers: [...r.headers], body: (await r.text()).replace(/"ask":"[\w-]{32}"/, '"ask":"…"') })
    const seen = []
    for (const [email, ip] of [['ana@example.com', '192.0.2.1'], ['nobody@example.com', '192.0.2.2']]) {
      const f = s.browser()
      const started = await f('/api/auth/email/start', from(ip, post({ email, ask: null })))
      const id = (await started.clone().json()).ask
      const tries = []
      for (let i = 0; i < 7; i++) tries.push(await shape(await enter(f, email, notThe(mail.codeFor('ana@example.com')), id, ip)))
      seen.push([await shape(started), tries, (s.env.DB.sqlite.prepare("SELECT MAX(count) AS n FROM rate_limits WHERE key LIKE 'email-ask-day:%'").get() as { n: number }).n])
    }
    expect(seen[1]).toEqual(seen[0])
    expect(mail.to('nobody@example.com')).toEqual([])
  })

  it('goes when the address does', async () => {
    const { s, mail, ana } = await withEmail()
    const id = await ask(s.browser(), 'ana@example.com')
    const code = mail.codeFor('ana@example.com')
    expect((await ana.fetch('/api/account/email/remove', post({}))).status).toBe(200)
    expect((await enter(s.browser(), 'ana@example.com', code, id)).status).toBe(400)
    expect(s.env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM email_asks').get()).toEqual({ n: 0 })
  })

  it('gives a copy of the app that sends no id no id back, and its code works as it did', async () => {
    const { s, mail } = await withEmail()
    const f = s.browser()
    expect(await body(f('/api/auth/email/start', from('198.51.100.7', post({ email: 'ana@example.com' }))))).toEqual({ ok: true })
    expect((await enter(f, 'ana@example.com', mail.codeFor('ana@example.com'), undefined)).status).toBe(200)
  })
})

describe('the database change', () => {
  it('only adds, and the Worker from before it still signs people in beside it', () => {
    const dir = new URL('../migrations/', import.meta.url)
    const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
    const sql = readFileSync(new URL('0011_account_protection.sql', dir), 'utf8')
    const statements = sql.replace(/--.*$/gm, '').split(';').map(x => x.trim()).filter(Boolean)
    for (const st of statements) expect(st).toMatch(/^(CREATE (TABLE|INDEX) |ALTER TABLE \w+ ADD COLUMN \w+ INTEGER$)/)
    const db = new DatabaseSync(':memory:')
    for (const f of files) db.exec(readFileSync(new URL(f, dir), 'utf8'))
    db.prepare('INSERT INTO users (id, name, created) VALUES (?, ?, ?)').run('u', 'Ana', 1)
    // As the Worker before this wrote a session.
    db.prepare('INSERT INTO sessions (token_hash, user_id, created, expires, seen) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)').run('h', 'u', 1, 2, 1, 'u')
    expect(db.prepare('SELECT verified FROM sessions').get()).toEqual({ verified: null })
  })
})

describe('opening accounts to everyone', () => {
  const wrangler = readFileSync(new URL('../../wrangler.toml', import.meta.url), 'utf8')
  const SIGNUP = /^SIGNUP = "(\w+)"$/m.exec(wrangler)?.[1]

  it('the Worker’s settings say open, and it still asks for an invite while the INVITE_CODE secret is there', async () => {
    expect(SIGNUP).toBe('open')
    expect(wrangler).not.toMatch(/^INVITE_CODE/m)
    const s = server({ SIGNUP })
    const signup = async () => (await body(s.fetch('/api/health'))).signup
    expect(await signup()).toBe('invite')
    expect((await body(s.fetch('/api/auth/signup/options', post({ name: 'Dee' })))).error).toBe('invite')
    expect((await body(s.fetch('/api/auth/signup/options', post({ name: 'Dee', invite: 'wrong' })))).error).toBe('invite')
    await person(s, 'Ana')

    // The owner's last step: the secret deleted. Anyone can make an account, and those already here are as they were.
    delete s.env.INVITE_CODE
    expect(await signup()).toBe('open')
    const f = s.browser()
    const key = softPasskey(ORIGIN)
    const o = await body(f('/api/auth/signup/options', post({ name: 'Dee' })))
    expect((await f('/api/auth/signup/verify', post({ challengeId: o.challengeId, response: await key.create(o.options) }))).status).toBe(200)
    expect(s.env.DB.sqlite.prepare('SELECT name, invite FROM users ORDER BY created, name').all()).toEqual([
      { name: 'Ana', invite: expect.stringMatching(/^#/) },
      { name: 'Dee', invite: null },
    ])
    // Someone who still has a code can type it; it just isn't asked for.
    expect((await s.browser()('/api/auth/signup/options', post({ name: 'Eli', invite: INVITE }))).status).toBe(200)
  })
})
