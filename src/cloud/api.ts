// The cloud API (worker/src/api.ts), from the app: same origin, the session in an HttpOnly
// cookie the app never sees, and the X-BHP header on every change (the CSRF guard). The desktop
// app calls the website's API with a token instead (./endpoint.ts).
//
// On GitHub Pages there is no /api/: health() says so and nothing else is ever called.

import type { ProjectMeta } from '../projects/types'
import { isDesktop } from '../desktop/bridge'
import { apiBase, signedInWith } from './endpoint'
import { HUMAN_HEADER, humanToken, turnstileSiteKey, type HumanAction } from './turnstile'

export const CSRF_HEADER = 'x-bhp'
/** Records are uploaded in parts of this size (the Worker's PART_MAX). */
export const PART_SIZE = 20 * 1024 * 1024
export const partsFor = (size: number) => Math.max(1, Math.ceil(size / PART_SIZE))

export interface CloudUser {
  id: string
  name: string
  /** When the account goes, if its owner asked to delete it (ms); null or missing otherwise. */
  deleteAfter?: number | null
}

export type Signup = 'open' | 'invite' | 'closed'

export interface RecordRef {
  hash: string
  size: number
  parts: number
  /** On a share link's survey: it comes without its file's name, so it's the stated size but not the bytes the hash is of (worker/src/surveyName.ts). */
  unnamed?: boolean
}

/** A project as the server has it (a tombstone when deleted). `revision` is the server's. */
export interface RemoteProject {
  id: string
  revision: number
  deleted: boolean
  meta: ProjectMeta
  records: Record<string, RecordRef>
}

export interface Account {
  user: CloudUser
  /** The address sign-in codes go to; null (or missing, from an older Worker) when there's none. */
  email?: string | null
  /** `id` is missing from an older Worker, which can't remove one. */
  passkeys: { id?: string; created: number; lastUsed: number | null; synced: boolean }[]
  recoveryCodeCreated: number | null
  /** What the account keeps in the cloud, and the most it may, in bytes. */
  storage: { used: number; limit: number }
  deleteAfter: number | null
  /** Whether what changes who can get in would go ahead now; false: a passkey or an emailed code first (worker/src/fresh.ts). Missing from an older Worker, which never asks. */
  fresh?: boolean
}

/** The server said no, in words for people (`message`) and a code for the app. */
export class CloudError extends Error {
  status: number
  code: string
  body: Record<string, unknown>
  constructor(status: number, body: Record<string, unknown> | null) {
    super(typeof body?.message === 'string' ? body.message : `The cloud said no (${status}).`)
    this.name = 'CloudError'
    this.status = status
    this.code = typeof body?.error === 'string' ? body.error : 'error'
    this.body = body ?? {}
  }
}

/** The project moved on (or went) on the server since this device saw it. */
export class ConflictError extends CloudError {
  project: RemoteProject | null
  constructor(body: Record<string, unknown>) {
    super(409, body)
    this.name = 'ConflictError'
    this.project = (body.project as RemoteProject | null) ?? null
  }
}

/** The server couldn't be reached: no network, or it is down for a moment. */
export class OfflineError extends Error {
  constructor() {
    super('Offline. Changes are kept on this device and sent when you’re back online.')
    this.name = 'OfflineError'
  }
}

export const isOffline = (e: unknown) => e instanceof OfflineError
/** The Worker wants a passkey or an emailed code again before this (worker/src/fresh.ts). */
export const needsFresh = (e: unknown) => e instanceof CloudError && e.code === 'sign-in-again'
export const isSignedOut = (e: unknown) => e instanceof CloudError && e.status === 401

export interface Health {
  signup: Signup
  /** Whether this cloud can email sign-in codes (worker/src/emailAuth.ts). */
  email: boolean
  /** Whether creating an account and asking for an email code need the Turnstile check (worker/src/turnstile.ts). */
  human: boolean
}

/** A sign-in link for the desktop app (worker/src/appLink.ts). */
export interface AppLink {
  code: string
  secret: string
  /** The page to open in a browser. */
  url: string
  expires: number
}

/** A desktop app's link as the browser checks it before letting the app in. */
export interface LinkCheck {
  code: string
  /** When the app asked for it (ms). */
  created: number
  expires: number
  /** The country the request came from, roughly (two letters), or null. */
  country: string | null
  approved: boolean
}

export interface CloudApi {
  health(): Promise<Health | null>
  session(): Promise<CloudUser | null>
  signupOptions(name: string, invite?: string): Promise<{ challengeId: string; options: unknown }>
  signupVerify(challengeId: string, response: unknown, invite?: string): Promise<{ user: CloudUser; recoveryCode: string }>
  loginOptions(): Promise<{ challengeId: string; options: unknown }>
  loginVerify(challengeId: string, response: unknown): Promise<{ user: CloudUser }>
  recoverOptions(code: string): Promise<{ challengeId: string; options: unknown }>
  /** `passkey`: the id of the one just made (missing from an older Worker). */
  recoverVerify(challengeId: string, response: unknown): Promise<{ user: CloudUser; recoveryCode: string; passkey?: string }>
  passkeyOptions(): Promise<{ challengeId: string; options: unknown }>
  passkeyVerify(challengeId: string, response: unknown): Promise<void>
  passkeyRemove(id: string): Promise<void>
  newRecoveryCode(): Promise<string>
  /** Signed in: check it's still the owner, with a passkey (options, then its answer) or a code to the account's own email. */
  freshOptions(): Promise<{ challengeId: string; options: unknown }>
  freshVerify(challengeId: string, response: unknown): Promise<void>
  freshEmail(): Promise<void>
  freshEmailVerify(code: string): Promise<void>
  /** Sign out every other browser and desktop app; with `keepPasskey`, remove the account's other passkeys too. How many of each went. */
  signOutOthers(keepPasskey?: string): Promise<{ signedOut: number; passkeysRemoved: number }>
  /**
   * Signed out: email a sign-in code to the address, if an account has it (the reply can't say).
   * The id to send back with the code (null from an older Worker); `before` is the last one, whose code stops working.
   */
  emailCode(email: string, before: string | null): Promise<string | null>
  /** Signed out: the address, its code and the id from asking start a session. */
  emailSignIn(email: string, code: string, ask: string | null): Promise<{ user: CloudUser; token?: string }>
  /** The desktop app: ask for a sign-in link to open in a browser (a code to show, a secret to keep). */
  linkStart(): Promise<AppLink>
  /** The desktop app: has the browser approved it yet? The session token and who, once it has; null while waiting. */
  linkClaim(code: string, secret: string): Promise<{ token: string; user: CloudUser } | null>
  /** The browser, signed in, with the code typed: is this link still good, and when and roughly where was it asked for? Null when it ran out, was used or isn't one. */
  linkCheck(code: string): Promise<LinkCheck | null>
  /** The browser, signed in: let the desktop app showing this code in. */
  linkApprove(code: string): Promise<void>
  /** Signed in: email a code to an address being added, to check it's theirs. The address as kept. */
  emailAdd(email: string): Promise<string>
  /** Signed in: that code makes the address the account's. */
  emailConfirm(email: string, code: string): Promise<string>
  emailRemove(): Promise<void>
  account(): Promise<Account>
  /** Ask for the account to be deleted (30 days on); signs out everywhere. When it goes. */
  deleteAccount(): Promise<number>
  /** Keep an account that is waiting to be deleted. */
  keepAccount(): Promise<CloudUser>
  logout(): Promise<void>
  projects(): Promise<RemoteProject[]>
  project(id: string): Promise<RemoteProject | null>
  commit(id: string, body: { base: number; meta: ProjectMeta; records: Record<string, RecordRef | null> }): Promise<RemoteProject>
  remove(id: string, base: number): Promise<void>
  missing(hashes: string[]): Promise<string[]>
  putPart(hash: string, part: number, size: number, bytes: Uint8Array<ArrayBuffer>): Promise<{ next: number; complete: boolean }>
  getPart(hash: string, part: number): Promise<Uint8Array>
}

export interface ApiOptions {
  /** Where the API is: the app's own base + api/ (so a build for a sub-path finds it too). */
  base?: string
  fetch?: typeof fetch
  /** The Turnstile site key (this build's VITE_TURNSTILE_SITE_KEY unless given; null for none). */
  siteKey?: string | null
  /** Gets a Turnstile token for a step (Cloudflare's widget unless given). */
  humanToken?: (action: HumanAction, siteKey: string) => Promise<string>
}

export function createCloudApi(opts: ApiOptions = {}): CloudApi {
  const base = opts.base ?? apiBase()
  const doFetch = opts.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))
  const siteKey = opts.siteKey !== undefined ? opts.siteKey : turnstileSiteKey()
  const getToken = opts.humanToken ?? humanToken
  /** What health() last said: whether the Worker checks tokens. */
  let checks = false

  /** The token header for a guarded step, when both this build and the Worker have the check on. The desktop window can't run the widget. */
  async function human(action: HumanAction): Promise<Record<string, string>> {
    if (!checks || !siteKey || isDesktop()) return {}
    return { [HUMAN_HEADER]: await getToken(action, siteKey) }
  }

  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    const method = init.method ?? 'GET'
    const who = signedInWith()
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>), ...who.headers }
    if (method !== 'GET' && method !== 'HEAD') headers[CSRF_HEADER] = '1'
    if (typeof init.body === 'string') headers['content-type'] = 'application/json'
    let res: Response
    try {
      res = await doFetch(base + path, { ...init, method, headers, credentials: who.credentials, cache: 'no-store' })
    } catch {
      throw new OfflineError()
    }
    // A gateway between here and the Worker is down: the same as offline, for now.
    if (res.status === 502 || res.status === 503 || res.status === 504) throw new OfflineError()
    return res
  }

  async function json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await call(path, init)
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
    if (res.status === 409 && body) throw new ConflictError(body)
    if (!res.ok) throw new CloudError(res.status, body)
    return body as T
  }

  const post = <T,>(path: string, body: unknown = {}, headers?: Record<string, string>) => json<T>(path, { method: 'POST', body: JSON.stringify(body), headers })
  const enc = encodeURIComponent

  return {
    // null when this copy of the app has no API (GitHub Pages); throws OfflineError when it can't tell.
    async health() {
      const res = await call('health')
      if (!res.ok || !res.headers.get('content-type')?.includes('json')) return null
      const body = (await res.json().catch(() => null)) as { app?: string; signup?: Signup; email?: boolean; human?: boolean } | null
      if (body?.app !== 'block-and-house-planner') return null
      checks = body.human === true
      return { signup: body.signup ?? 'closed', email: body.email === true, human: checks }
    },
    session: async () => (await json<{ user: CloudUser | null }>('session')).user,
    signupOptions: async (name, invite) => post('auth/signup/options', { name, invite }, await human('signup')),
    signupVerify: (challengeId, response, invite) => post('auth/signup/verify', { challengeId, response, invite }),
    loginOptions: () => post('auth/login/options'),
    loginVerify: (challengeId, response) => post('auth/login/verify', { challengeId, response }),
    recoverOptions: code => post('auth/recover/options', { code }),
    recoverVerify: (challengeId, response) => post('auth/recover/verify', { challengeId, response }),
    passkeyOptions: () => post('auth/passkey/options'),
    passkeyVerify: async (challengeId, response) => void (await post('auth/passkey/verify', { challengeId, response })),
    newRecoveryCode: async () => (await post<{ recoveryCode: string }>('auth/recovery-code')).recoveryCode,
    passkeyRemove: async id => void (await post('auth/passkey/remove', { id })),
    freshOptions: () => post('auth/fresh/options'),
    freshVerify: async (challengeId, response) => void (await post('auth/fresh/verify', { challengeId, response })),
    freshEmail: async () => void (await post('auth/fresh/email/start')),
    freshEmailVerify: async code => void (await post('auth/fresh/email/verify', { code })),
    signOutOthers: keepPasskey => post('auth/logout/others', { keepPasskey }),
    emailCode: async (email, before) => (await post<{ ask?: string }>('auth/email/start', { email, ask: before }, await human('email-signin'))).ask ?? null,
    emailSignIn: (email, code, ask) => post('auth/email/verify', { email, code, ...(ask ? { ask } : {}) }),
    linkStart: () => post('app/link'),
    async linkClaim(code, secret) {
      const res = await call('app/link/claim', { method: 'POST', body: JSON.stringify({ code, secret }) })
      const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
      if (res.status === 202) return null
      if (!res.ok) throw new CloudError(res.status, body)
      return body as { token: string; user: CloudUser }
    },
    async linkCheck(code) {
      try {
        return await json<LinkCheck>(`app/link/${enc(code)}`)
      } catch (e) {
        if (e instanceof CloudError && e.status === 404) return null
        throw e
      }
    },
    linkApprove: async code => void (await post(`app/link/${enc(code)}/approve`)),
    emailAdd: async email => (await post<{ email: string }>('account/email/start', { email })).email,
    emailConfirm: async (email, code) => (await post<{ email: string }>('account/email/confirm', { email, code })).email,
    emailRemove: async () => void (await post('account/email/remove')),
    account: () => json('account'),
    deleteAccount: async () => (await post<{ deleteAfter: number }>('account/delete')).deleteAfter,
    keepAccount: async () => (await post<{ user: CloudUser }>('account/keep')).user,
    logout: async () => void (await post('auth/logout')),
    projects: async () => (await json<{ projects: RemoteProject[] }>('projects')).projects,
    async project(id) {
      try {
        return (await json<{ project: RemoteProject }>(`projects/${enc(id)}`)).project
      } catch (e) {
        if (e instanceof CloudError && e.status === 404) return null
        throw e
      }
    },
    commit: async (id, body) => (await post<{ project: RemoteProject }>(`projects/${enc(id)}/commit`, body)).project,
    remove: async (id, base) => void (await json(`projects/${enc(id)}?base=${base}`, { method: 'DELETE' })),
    missing: async hashes => (await post<{ missing: string[] }>('blobs/missing', { hashes })).missing,
    async putPart(hash, part, size, bytes) {
      return json(`blobs/${hash}/${part}?parts=${partsFor(size)}&size=${size}`, { method: 'PUT', body: bytes, headers: { 'content-type': 'application/octet-stream' } })
    },
    async getPart(hash, part) {
      const res = await call(`blobs/${hash}/${part}`)
      if (!res.ok) throw new CloudError(res.status, (await res.json().catch(() => null)) as Record<string, unknown> | null)
      return new Uint8Array(await res.arrayBuffer())
    },
  }
}
