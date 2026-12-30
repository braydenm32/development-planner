// The app's side of the Turnstile bot check: Cloudflare's script loads only when asked for, each
// step gets a fresh widget for its own action that's removed after, and the token goes with
// creating an account and asking for an email code only when this build has a site key and the
// Worker says it checks (against the real Worker code, siteverify stubbed with Cloudflare's test keys).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testServer } from '../../../worker/test/fakes'
import { RESEND_KEY, stubResend } from '../../../worker/test/mail'
import { DUMMY_TOKEN, SECRET_PASSES, SITE_KEY_PASSES, stubSiteverify } from '../../../worker/test/siteverify'
import { createCloudApi, CloudError } from '../api'
import { HUMAN_HEADER, humanToken, HumanCheckError, TURNSTILE_SCRIPT, turnstileSiteKey, type TurnstileApi } from '../turnstile'

const h = vi.hoisted(() => ({ desktop: false }))
vi.mock('../../desktop/bridge', () => ({ isDesktop: () => h.desktop, openUrl: async () => {} }))

type Options = Parameters<TurnstileApi['render']>[1]

/** Cloudflare's widget, faked: it remembers what it was asked and answers as told. */
function fakeTurnstile(answer: (o: Options) => void = o => o.callback(DUMMY_TOKEN)) {
  const t = {
    rendered: [] as Options[],
    removed: [] as string[],
    render: (_el: HTMLElement, o: Options) => {
      t.rendered.push(o)
      queueMicrotask(() => answer(o))
      return `w${t.rendered.length}`
    },
    remove: (id: string) => void t.removed.push(id),
  }
  return t
}

/** An element to render into, with just what humanToken uses. */
function fakeHost() {
  const host = {
    kids: [] as unknown[],
    appendChild: (c: unknown) => void host.kids.push(c),
    ownerDocument: {
      createElement: () => {
        const box = { remove: () => void (host.kids = host.kids.filter(k => k !== box)) }
        return box
      },
    },
  }
  return host
}

beforeEach(() => {
  h.desktop = false
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('the widget', () => {
  it('renders for the step’s action, shown only if it wants a click, and goes once it has given its token', async () => {
    const t = fakeTurnstile()
    const host = fakeHost()
    const token = await humanToken('signup', SITE_KEY_PASSES, { load: async () => t, where: () => host as unknown as HTMLElement })
    expect(token).toBe(DUMMY_TOKEN)
    expect(t.rendered).toHaveLength(1)
    expect(t.rendered[0]).toMatchObject({ sitekey: SITE_KEY_PASSES, action: 'signup', appearance: 'interaction-only' })
    expect(t.removed).toEqual(['w1'])
    expect(host.kids).toHaveLength(0)
  })

  it('says so plainly when the check fails, runs out or never answers, and still tidies up', async () => {
    for (const answer of [(o: Options) => void o['error-callback']('600010'), (o: Options) => o['expired-callback'](), (o: Options) => o['timeout-callback'](), () => {}]) {
      const t = fakeTurnstile(answer)
      const host = fakeHost()
      const got = humanToken('email-signin', SITE_KEY_PASSES, { load: async () => t, where: () => host as unknown as HTMLElement, wait: 20 })
      await expect(got).rejects.toBeInstanceOf(HumanCheckError)
      await expect(got).rejects.toThrow(/person/)
      expect(t.removed).toEqual(['w1'])
      expect(host.kids).toHaveLength(0)
    }
    // No sheet open to put it in.
    await expect(humanToken('signup', SITE_KEY_PASSES, { load: async () => fakeTurnstile(), where: () => null })).rejects.toBeInstanceOf(HumanCheckError)
  })

  it('loads Cloudflare’s script once, for explicit rendering, and again only after it failed to load', async () => {
    vi.resetModules()
    const fresh = await import('../turnstile')
    const { loadTurnstile } = fresh
    const added: { src: string; async: boolean; onload?: () => void; onerror?: () => void }[] = []
    const win: { turnstile?: unknown } = {}
    let fail = true
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', {
      createElement: () => ({}),
      head: {
        appendChild: (s: (typeof added)[number]) => {
          added.push(s)
          queueMicrotask(() => (fail ? s.onerror!() : ((win.turnstile = fakeTurnstile()), s.onload!())))
        },
      },
    })
    await expect(loadTurnstile()).rejects.toBeInstanceOf(fresh.HumanCheckError)
    fail = false
    const t = await loadTurnstile()
    expect(await loadTurnstile()).toBe(t)
    expect(added.map(s => [s.src, s.async])).toEqual([
      [TURNSTILE_SCRIPT, true],
      [TURNSTILE_SCRIPT, true],
    ])
    expect(TURNSTILE_SCRIPT).toBe('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit')
  })

  it('takes the site key from the build, and none means off', () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
    expect(turnstileSiteKey()).toBeNull()
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', ` ${SITE_KEY_PASSES} `)
    expect(turnstileSiteKey()).toBe(SITE_KEY_PASSES)
  })
})

describe('the token with each step', () => {
  function setUp(keys: Record<string, string> = { TURNSTILE_SITE_KEY: SITE_KEY_PASSES, TURNSTILE_SECRET: SECRET_PASSES }) {
    stubResend()
    const verify = stubSiteverify()
    const server = testServer({ RESEND_API_KEY: RESEND_KEY, ...keys })
    const sent: (string | null)[] = []
    const fetch: typeof globalThis.fetch = (input, init) => {
      sent.push(new Headers(init?.headers).get(HUMAN_HEADER))
      return server.fetch(input, init)
    }
    const asked: string[] = []
    const token = async (action: string, key: string) => (asked.push(`${action} ${key}`), DUMMY_TOKEN)
    return { server, verify, sent, asked, fetch, token }
  }

  it('goes with creating an account and an email code, once the Worker says it checks', async () => {
    const { verify, sent, asked, fetch, token } = setUp()
    const api = createCloudApi({ fetch, siteKey: SITE_KEY_PASSES, humanToken: token })
    expect((await api.health())?.human).toBe(true)
    verify.action = 'signup'
    expect((await api.signupOptions('Ana')).challengeId).toBeTruthy()
    verify.action = 'email-signin'
    await api.emailCode('ana@example.com', null)
    expect(asked).toEqual([`signup ${SITE_KEY_PASSES}`, `email-signin ${SITE_KEY_PASSES}`])
    expect(sent).toEqual([null, DUMMY_TOKEN, DUMMY_TOKEN])
    expect(verify.asked.map(a => a.response)).toEqual([DUMMY_TOKEN, DUMMY_TOKEN])
    // Passkey sign-in asks for none.
    await api.loginOptions()
    expect(asked).toHaveLength(2)
  })

  it('isn’t asked for while the Worker’s check is off, so nothing loads', async () => {
    const { asked, fetch, token } = setUp({})
    const api = createCloudApi({ fetch, siteKey: SITE_KEY_PASSES, humanToken: token })
    expect((await api.health())?.human).toBe(false)
    await api.signupOptions('Ana')
    await api.emailCode('ana@example.com', null)
    expect(asked).toEqual([])
  })

  it('isn’t sent from the desktop window, or by a build with no site key (the Worker then says no, in words)', async () => {
    for (const [desktop, siteKey] of [
      [true, SITE_KEY_PASSES],
      [false, null],
    ] as const) {
      h.desktop = desktop
      const { asked, fetch, token } = setUp()
      const api = createCloudApi({ fetch, siteKey, humanToken: token, base: '/api/' })
      expect((await api.health())?.human).toBe(true)
      const refused = await api.emailCode('ana@example.com', null).catch(e => e)
      expect(refused).toBeInstanceOf(CloudError)
      expect((refused as CloudError).code).toBe('human-check')
      expect(asked).toEqual([])
    }
  })

  it('stops the step with the widget’s own words when it can’t get a token', async () => {
    const { fetch, sent } = setUp()
    const api = createCloudApi({ fetch, siteKey: SITE_KEY_PASSES, humanToken: async () => Promise.reject(new HumanCheckError()) })
    await api.health()
    await expect(api.emailCode('ana@example.com', null)).rejects.toThrow(/couldn’t check that you’re a person/)
    expect(sent).toHaveLength(1)
  })
})
