// The desktop app signing in through the browser, both ends against the real Worker code: the
// app asks for a link and shows its code, the website (signed in) lets it in, and the app then
// has its own token, the cloud's projects, and saves back. Its requests never carry a cookie.

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { softPasskey } from '../../../worker/test/authenticator'
import { ORIGIN, testServer } from '../../../worker/test/fakes'

const h = vi.hoisted(() => ({
  desktop: false,
  opened: [] as string[],
  key: null as null | { create: (o: never) => Promise<unknown>; get: (o: never) => Promise<unknown> },
}))
vi.mock('../../desktop/bridge', () => ({
  isDesktop: () => h.desktop,
  openUrl: async (url: string) => void h.opened.push(url),
}))
vi.mock('../passkeys', () => ({
  passkeysWork: () => !h.desktop,
  makePasskey: (o: unknown) => h.key!.create(o as never),
  getPasskey: (o: unknown) => h.key!.get(o as never),
  passkeyTrouble: (e: unknown) => (e as Error)?.message ?? 'trouble',
}))

const survey = (fileName: string) => ({ survey: { fileName, dxfText: '', roles: {} } })
const APP = 'tauri://localhost'

/** A device: its own storage, and its own modules of the app. `href` is the page's address, on the web. */
async function device(fetch: typeof globalThis.fetch, opts: { desktop: boolean; href?: string }) {
  h.desktop = opts.desktop
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, String(v)),
    removeItem: (k: string) => void kept.delete(k),
  })
  vi.stubGlobal('indexedDB', new IDBFactory())
  const page = { href: opts.href ?? `${ORIGIN}/`, origin: ORIGIN }
  vi.stubGlobal('location', page)
  vi.stubGlobal('history', { state: null, replaceState: (_s: unknown, _t: string, u: URL | string) => void (page.href = String(u)) })
  vi.resetModules()
  const state = await import('../state')
  const session = await import('../../projects/session')
  state.setCloudApi((await import('../api')).createCloudApi({ fetch }))
  state.linkTiming.every = 5
  return { ...state, ...session, kept, page }
}

/** The desktop app's requests as its webview sends them: from its own origin, and no cookies kept. */
function appFetch(server: ReturnType<typeof testServer>, seen: Request[] = []): typeof fetch {
  return (input, init = {}) => {
    const headers = new Headers(init.headers)
    headers.set('origin', APP)
    seen.push(new Request(new URL(String(input), ORIGIN), { ...init, headers, body: undefined }))
    // A new browser each time: nothing set as a cookie ever comes back.
    return server.browser()(input, { ...init, headers })
  }
}

beforeEach(() => {
  h.opened.length = 0
  h.key = softPasskey(ORIGIN)
})

afterEach(() => {
  vi.unstubAllGlobals()
  h.desktop = false
})

describe('signing the desktop app in through the browser', () => {
  it('opens the website with a code, is let in there, and then has the cloud’s projects and saves back', async () => {
    const server = testServer()
    const browser = server.browser()

    // On the website: an account with one project in the cloud.
    let web = await device(browser, { desktop: false })
    await web.ensureProjects()
    const house = await web.projectActions.create(survey('house.dxf'))
    await web.startCloud()
    await web.cloudActions.createAccount('Ana')
    web.cloudActions.close()
    await web.cloudActions.upload([house.id])
    await vi.waitFor(() => expect(web.useCloud.getState().inCloud).toEqual([house.id]), { timeout: 5000 })

    // The desktop app: signed out, and it talks to the website's API.
    const seen: Request[] = []
    const app = await device(appFetch(server, seen), { desktop: true })
    await app.ensureProjects()
    await app.startCloud()
    expect(app.useCloud.getState()).toMatchObject({ phase: 'signed-out', sheet: null })
    expect(app.projectsNow().list).toEqual([])
    const { apiBase } = await import('../endpoint')
    expect(apiBase()).toBe('https://contourandgable.com/api/')

    // Sign in: the browser is opened at the link, and the app shows the code while it waits.
    const signing = app.cloudActions.signInFromBrowser()
    await vi.waitFor(() => expect(app.useCloud.getState().sheet).toBe('app-link'))
    const link = app.useCloud.getState().appLink!
    expect(link.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    expect(h.opened).toEqual([link.url])
    // The address doesn't carry the code: the person types it.
    expect(link.url).toBe('https://contourandgable.com/?app-link')

    // The website, opened at that link in the browser where Ana is signed in: let the app in?
    h.desktop = false
    web = await device(browser, { desktop: false, href: `${ORIGIN}/?app-link` })
    await web.ensureProjects()
    await web.startCloud()
    expect(web.useCloud.getState()).toMatchObject({ phase: 'signed-in', sheet: 'app-approve', approve: { link: null } })
    // Taken out of the address.
    expect(web.page.href).toBe(`${ORIGIN}/`)
    // Nothing to let in until the code is typed, and a wrong one says so.
    await web.cloudActions.approveApp()
    expect((await (await browser(`/api/app/link/${link.code}`)).json()).approved).toBe(false)
    await web.cloudActions.checkAppCode('ZZZZ-ZZZZ')
    expect(web.useCloud.getState().problem).toMatch(/isn’t one a desktop app is showing/)
    await web.cloudActions.checkAppCode('nope')
    expect(web.useCloud.getState().problem).toMatch(/8 letters and numbers/)
    // Typed as it might be: lower case, a space for the dash. When it was asked for comes back to show.
    await web.cloudActions.checkAppCode(link.code.toLowerCase().replace('-', ' '))
    expect(web.useCloud.getState().approve?.link).toMatchObject({ code: link.code, approved: false })
    expect(typeof web.useCloud.getState().approve?.link?.created).toBe('number')
    await web.cloudActions.approveApp()
    expect(web.useCloud.getState()).toMatchObject({ approve: null, problem: null })

    // The app is signed in, with its own token, and the project from the website.
    h.desktop = true
    vi.stubGlobal('localStorage', { getItem: (k: string) => app.kept.get(k) ?? null, setItem: (k: string, v: string) => void app.kept.set(k, v), removeItem: (k: string) => void app.kept.delete(k) })
    await signing
    expect(app.useCloud.getState()).toMatchObject({ phase: 'signed-in', user: { name: 'Ana' }, appLink: null })
    const token = app.kept.get('cloud-app-token-v1')
    expect(token).toBeTruthy()
    await vi.waitFor(() => expect(app.useCloud.getState().inCloud).toEqual([house.id]), { timeout: 5000 })
    // Signed-in requests carry the token and never a cookie.
    const signedIn = seen.filter(r => r.headers.get('authorization'))
    expect(signedIn.length).toBeGreaterThan(0)
    expect(signedIn.every(r => r.headers.get('authorization') === `Bearer ${token}` && !r.headers.get('cookie'))).toBe(true)

    // Signing out of the app forgets its token; the website stays signed in.
    await app.cloudActions.signOut()
    expect(app.useCloud.getState().phase).toBe('signed-out')
    expect(app.kept.has('cloud-app-token-v1')).toBe(false)
    expect((await (await browser('/api/session')).json()).user.name).toBe('Ana')
    expect((await (await server.browser()('/api/session', { headers: { authorization: `Bearer ${token}` } })).json()).user).toBeNull()
  })

  it('asks the website to sign in first when it isn’t, then offers to let the app in', async () => {
    const server = testServer()
    const browser = server.browser()
    let web = await device(browser, { desktop: false })
    await web.ensureProjects()
    await web.startCloud()
    await web.cloudActions.createAccount('Ana')
    web.cloudActions.close()
    await web.cloudActions.signOut()

    const app = await device(appFetch(server), { desktop: true })
    await app.ensureProjects()
    await app.startCloud()
    void app.cloudActions.signInFromBrowser()
    await vi.waitFor(() => expect(app.useCloud.getState().sheet).toBe('app-link'))
    const link = app.useCloud.getState().appLink!
    // Closing the sheet stops the app waiting.
    app.cloudActions.close()
    expect(app.useCloud.getState()).toMatchObject({ sheet: null, appLink: null })

    h.desktop = false
    // An older app's link, with the code in it: the code is ignored, and still has to be typed.
    web = await device(browser, { desktop: false, href: `${ORIGIN}/?app-link=${link.code}` })
    await web.ensureProjects()
    await web.startCloud()
    expect(web.useCloud.getState()).toMatchObject({ phase: 'signed-out', sheet: 'sign-in', reason: 'app', approve: { link: null } })
    await web.cloudActions.signIn()
    expect(web.useCloud.getState()).toMatchObject({ phase: 'signed-in', sheet: 'app-approve' })
    // Don't: nothing is approved.
    web.cloudActions.close()
    expect(web.useCloud.getState()).toMatchObject({ sheet: null, approve: null })
    expect((await (await browser(`/api/app/link/${link.code}`)).json()).approved).toBe(false)
  })

  it('asks to let the app in before the cloud’s projects have downloaded to a new browser', async () => {
    const server = testServer()
    // On the website: an account with two projects in the cloud.
    const web = await device(server.browser(), { desktop: false })
    await web.ensureProjects()
    const one = await web.projectActions.create(survey('one.dxf'))
    const two = await web.projectActions.create(survey('two.dxf'))
    await web.startCloud()
    await web.cloudActions.createAccount('Ana')
    web.cloudActions.close()
    await web.cloudActions.upload([one.id, two.id])
    await vi.waitFor(() => expect(web.useCloud.getState().inCloud).toHaveLength(2), { timeout: 5000 })

    // A browser never used here, opened at the desktop app's link, on a slow connection: its downloads wait.
    let release!: () => void
    const slow = new Promise<void>(r => (release = r))
    const downloads: string[] = []
    const other = server.browser()
    const fresh = await device(
      async (input, init) => {
        if (String(input).includes('/blobs/') && (init?.method ?? 'GET') === 'GET') {
          downloads.push(String(input))
          await slow
        }
        return other(input, init)
      },
      { desktop: false, href: `${ORIGIN}/?app-link` },
    )
    await fresh.ensureProjects()
    await fresh.startCloud()
    expect(fresh.useCloud.getState()).toMatchObject({ phase: 'signed-out', sheet: 'sign-in', reason: 'app' })
    const signing = fresh.cloudActions.signIn()
    await vi.waitFor(() => expect(downloads.length).toBeGreaterThan(0))
    // Signed in, and asked at once, while the projects are still coming down.
    expect(fresh.useCloud.getState()).toMatchObject({ phase: 'signed-in', sheet: 'app-approve', approve: { link: null } })
    release()
    await signing
    expect(fresh.useCloud.getState().sheet).toBe('app-approve')
    expect(fresh.projectsNow().list.map(m => m.id).sort()).toEqual([one.id, two.id].sort())
  })

  it('never asks to let an app in from a page inside another site’s frame', async () => {
    const server = testServer()
    const web = await device(server.browser(), { desktop: false, href: `${ORIGIN}/?app-link=K7QX-3MPA` })
    expect(web.framed()).toBe(false)
    // Framed: the page's window isn't the top one. Stubbed after the modules load, which set up page listeners when there is a window.
    const me = {}
    vi.stubGlobal('window', { top: {}, self: me })
    expect(web.framed()).toBe(true)
    await web.ensureProjects()
    await web.startCloud()
    expect(web.useCloud.getState().approve).toBeNull()
    expect(web.useCloud.getState().sheet).not.toBe('app-approve')
    vi.stubGlobal('window', { top: me, self: me })
    expect(web.framed()).toBe(false)
  })

  it('says so when the link has run out', async () => {
    const server = testServer()
    const app = await device(appFetch(server), { desktop: true })
    await app.ensureProjects()
    await app.startCloud()
    const signing = app.cloudActions.signInFromBrowser()
    await vi.waitFor(() => expect(app.useCloud.getState().sheet).toBe('app-link'))
    server.clock.now += 11 * 60_000
    await signing
    const s = app.useCloud.getState()
    expect(s).toMatchObject({ phase: 'signed-out', sheet: 'app-link', appLink: null })
    expect(s.problem).toMatch(/run out|already used/)
  })
})

describe('a desktop app’s code as typed', () => {
  it('reads back however it is typed, and refuses what can’t be one', async () => {
    const { typedLinkCode } = await import('../state')
    expect(typedLinkCode('k7qx 3mpa')).toBe('K7QX-3MPA')
    expect(typedLinkCode(' K7QX-3MPA ')).toBe('K7QX-3MPA')
    expect(typedLinkCode('K7QX-3MP0')).toBeNull()
    expect(typedLinkCode('K7QX')).toBeNull()
  })
})
