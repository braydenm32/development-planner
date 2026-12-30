// The account's protections as the app runs them, against the real Worker: the check that it's
// still the owner and what waits for it, removing a passkey, signing out everywhere else, the
// question after a recovery, and the id that comes back with an emailed code.

import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { softPasskey } from '../../../worker/test/authenticator'
import { ORIGIN, testServer } from '../../../worker/test/fakes'
import { RESEND_KEY, stubResend } from '../../../worker/test/mail'

const h = vi.hoisted(() => ({ key: null as null | { create: (o: never) => Promise<unknown>; get: (o: never) => Promise<unknown> } }))
vi.mock('../passkeys', () => ({
  passkeysWork: () => true,
  makePasskey: (o: unknown) => h.key!.create(o as never),
  getPasskey: (o: unknown) => h.key!.get(o as never),
  passkeyTrouble: (e: unknown) => (e as Error)?.message ?? 'trouble',
}))

const LATER = 11 * 60_000
const EMAIL = 'tester@example.com'

async function freshApp(fetch: typeof globalThis.fetch) {
  vi.resetModules()
  const state = await import('../state')
  state.setCloudApi((await import('../api')).createCloudApi({ fetch }))
  return { ...state, now: () => state.useCloud.getState() }
}
type App = Awaited<ReturnType<typeof freshApp>>

beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, String(v)),
    removeItem: (k: string) => void kept.delete(k),
  })
  h.key = softPasskey(ORIGIN)
})
afterEach(() => void vi.unstubAllGlobals())

/** Signed up, with an email when asked for, and looking at the account. */
async function owner({ email = false } = {}) {
  const mail = stubResend()
  const server = testServer({ RESEND_API_KEY: RESEND_KEY })
  const app = await freshApp(server.browser())
  await app.startCloud()
  await app.cloudActions.createAccount('Tester')
  const code = app.now().code!.value
  app.cloudActions.close()
  if (email) {
    await app.cloudActions.addEmail(EMAIL)
    await app.cloudActions.confirmEmail(EMAIL, mail.codeFor(EMAIL))
  }
  app.cloudActions.open('account')
  return { mail, server, app, code, key: h.key! }
}
const passkeys = async (app: App) => (await app.cloudActions.account()).passkeys

describe('checking it’s still the owner', () => {
  it('asks for nothing within 10 minutes of signing in', async () => {
    const { app } = await owner()
    await app.cloudActions.openGuarded('delete')
    expect(app.now()).toMatchObject({ sheet: 'delete', confirm: null })
    app.cloudActions.open('account')
    await app.cloudActions.newRecoveryCode()
    expect(app.now()).toMatchObject({ sheet: 'code', confirm: null })
  })

  it('later, asks for the passkey, then does what waited', async () => {
    const { server, app, code } = await owner()
    server.clock.now += LATER
    await app.cloudActions.newRecoveryCode()
    expect(app.now()).toMatchObject({ sheet: 'confirm', confirm: { why: 'code', passkey: true, email: null }, code: null, problem: null })
    await app.cloudActions.checkPasskey()
    expect(app.now()).toMatchObject({ sheet: 'code', confirm: null, problem: null })
    expect(app.now().code!.value).not.toBe(code)
  })

  it('opens a sheet for typing in only after the check, and leaves everything alone on Cancel', async () => {
    const { server, app } = await owner()
    server.clock.now += LATER
    await app.cloudActions.openGuarded('email-add')
    expect(app.now()).toMatchObject({ sheet: 'confirm', confirm: { why: 'email' } })
    app.cloudActions.cancelCheck()
    expect(app.now()).toMatchObject({ sheet: 'account', confirm: null })
    await app.cloudActions.openGuarded('email-add')
    await app.cloudActions.checkPasskey()
    expect(app.now()).toMatchObject({ sheet: 'email-add', confirm: null })
  })

  it('takes a code sent to the account’s email instead; a wrong one goes nowhere', async () => {
    const { mail, server, app } = await owner({ email: true })
    server.clock.now += LATER
    await app.cloudActions.openGuarded('delete')
    expect(app.now().confirm).toMatchObject({ why: 'delete', email: EMAIL })
    expect(await app.cloudActions.checkEmail()).toBe(true)
    const code = mail.codeFor(EMAIL)
    expect(await app.cloudActions.checkCode(code === '000000' ? '111111' : '000000')).toBe(false)
    expect(app.now()).toMatchObject({ sheet: 'confirm', busy: false })
    expect(app.now().problem).toMatch(/didn’t work/)
    expect(await app.cloudActions.checkCode(code)).toBe(true)
    expect(app.now()).toMatchObject({ sheet: 'delete', confirm: null, problem: null })
  })

  it('stays on the check when another account’s passkey answers', async () => {
    const { server, app } = await owner()
    server.clock.now += LATER
    await app.cloudActions.newRecoveryCode()
    h.key = softPasskey(ORIGIN)
    await app.cloudActions.checkPasskey()
    expect(app.now()).toMatchObject({ sheet: 'confirm', code: null })
    expect(app.now().problem).toBeTruthy()
  })

  it('offers the new passkey’s own button after the check', async () => {
    const { server, app } = await owner()
    server.clock.now += LATER
    expect(await app.cloudActions.addPasskey()).toBe(false)
    expect(app.now().sheet).toBe('confirm')
    await app.cloudActions.checkPasskey()
    expect(app.now().sheet).toBe('passkey-offer')
    h.key = softPasskey(ORIGIN)
    expect(await app.cloudActions.addPasskey()).toBe(true)
    expect(await passkeys(app)).toHaveLength(2)
  })
})

describe('passkeys and other devices', () => {
  it('removes a passkey, and the last one once there’s another way in', async () => {
    const { app } = await owner({ email: true })
    const first = (await passkeys(app))[0].id!
    h.key = softPasskey(ORIGIN)
    await app.cloudActions.addPasskey()
    expect(await app.cloudActions.removePasskey(first)).toBe(true)
    const [left] = await passkeys(app)
    expect(left.id).not.toBe(first)
    expect(await app.cloudActions.removePasskey(left.id!)).toBe(true)
    expect(await passkeys(app)).toEqual([])
  })

  it('says what was done in the sheet that stays open, where a message under it would be missed', async () => {
    const { app } = await owner()
    const { useSafety } = await import('../../safety/store')
    useSafety.setState({ toast: null })
    await app.cloudActions.signOutOthers()
    expect(app.now()).toMatchObject({ sheet: 'account', said: 'No other device was signed in. This one stays signed in.' })
    expect(useSafety.getState().toast).toBeNull()
    // The next thing done, or closing the sheet, clears it.
    app.cloudActions.close()
    expect(app.now().said).toBeNull()
    // With no sheet to say it in, it's the app's message.
    await app.cloudActions.signOutOthers()
    expect(useSafety.getState().toast?.text).toMatch(/^No other device/)
  })

  it('signs out every other browser and not this one', async () => {
    const { server, app } = await owner()
    const other = await freshApp(server.browser())
    await other.startCloud()
    await other.cloudActions.signIn()
    expect(other.now().phase).toBe('signed-in')
    await app.cloudActions.signOutOthers()
    expect(app.now()).toMatchObject({ phase: 'signed-in', problem: null })
    expect((await app.cloudActions.account()).passkeys.length).toBeGreaterThan(0)
    await expect(other.cloudActions.account()).rejects.toMatchObject({ status: 401 })
  })
})

describe('after a recovery code', () => {
  /** Recovered in a new browser, with the first one still signed in. */
  async function recovered() {
    const first = await owner()
    const old = (await passkeys(first.app))[0].id!
    h.key = softPasskey(ORIGIN)
    const app = await freshApp(first.server.browser())
    await app.startCloud()
    await app.cloudActions.recover(first.code)
    expect(app.now()).toMatchObject({ phase: 'signed-in', sheet: 'code', code: { first: false, recovered: expect.any(String) } })
    return { ...first, before: first.app, app, old }
  }

  it('ticked: the other devices are signed out and the old passkeys go, the new one stays', async () => {
    const { app, before, old } = await recovered()
    const made = app.now().code!.recovered
    await app.cloudActions.recovered(true)
    expect(app.now()).toMatchObject({ phase: 'signed-in', code: null, problem: null })
    expect(app.now().sheet).not.toBe('code')
    const left = (await passkeys(app)).map(k => k.id)
    expect(left).toEqual([made])
    expect(left).not.toContain(old)
    await expect(before.cloudActions.account()).rejects.toMatchObject({ status: 401 })
  })

  it('unticked: everything stays', async () => {
    const { app, before } = await recovered()
    await app.cloudActions.recovered(false)
    expect(app.now().code).toBeNull()
    expect(await passkeys(app)).toHaveLength(2)
    expect((await before.cloudActions.account()).passkeys.length).toBeGreaterThan(0)
  })

  it('left open too long: checks first, then does it', async () => {
    const { server, app, before } = await recovered()
    server.clock.now += LATER
    await app.cloudActions.recovered(true)
    expect(app.now()).toMatchObject({ sheet: 'confirm', confirm: { why: 'recovered' } })
    await app.cloudActions.checkPasskey()
    expect(app.now()).toMatchObject({ code: null, confirm: null, problem: null })
    expect(['confirm', 'code']).not.toContain(app.now().sheet)
    expect(await passkeys(app)).toHaveLength(1)
    await expect(before.cloudActions.account()).rejects.toMatchObject({ status: 401 })
  })

  it('into an account being deleted: the new code first, then keep it or not', async () => {
    const { server, app: first, code } = await owner()
    await first.cloudActions.openGuarded('delete')
    await first.cloudActions.deleteAccount()
    h.key = softPasskey(ORIGIN)
    const app = await freshApp(server.browser())
    await app.startCloud()
    await app.cloudActions.recover(code)
    expect(app.now().sheet).toBe('code')
    await app.cloudActions.recovered(false)
    expect(app.now()).toMatchObject({ sheet: 'deleting', code: null })
  })
})

describe('an emailed sign-in code', () => {
  it('works in the browser that asked, however many wrong tries a stranger makes, and not without the id', async () => {
    const { mail, server } = await owner({ email: true })
    const sent: unknown[] = []
    const mine = server.browser()
    const app = await freshApp((input, init) => {
      if (String(input).includes('/auth/email/')) sent.push(JSON.parse(String(init?.body ?? '{}')))
      return mine(input, init)
    })
    await app.startCloud()
    await app.cloudActions.emailCode(EMAIL)
    const code = mail.codeFor(EMAIL)
    const wrong = code === '000000' ? '111111' : '000000'

    const stranger = await freshApp(server.browser())
    await stranger.startCloud()
    for (let i = 0; i < 6; i++) expect(await stranger.cloudActions.emailSignIn(EMAIL, wrong)).toBe(false)
    // Even the right code is no good to a browser that didn't ask for it.
    expect(await stranger.cloudActions.emailSignIn(EMAIL, code)).toBe(false)

    expect(await app.cloudActions.emailSignIn(EMAIL, code)).toBe(true)
    expect(app.now()).toMatchObject({ phase: 'signed-in', problem: null })
    expect(sent.at(-1)).toMatchObject({ ask: expect.stringMatching(/.{20,}/) })
  })
})
