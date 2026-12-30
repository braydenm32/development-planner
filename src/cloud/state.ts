// Cloud saves, for the app: whether this copy of the app has a cloud (the Cloudflare Worker does,
// GitHub Pages doesn't), who is signed in, how saving is going, and what to show. Nothing is sent
// anywhere until he signs in; before that the app only asks "is there a cloud here?".

import { create } from 'zustand'
import { PROJECTS } from '../nav/route'
import { navigate } from '../nav/router'
import { ensureProjects, projectSync } from '../projects/session'
import type { ProjectMeta } from '../projects/types'
import { showToast } from '../safety/store'
import { CloudError, createCloudApi, isOffline, needsFresh, type CloudApi, type CloudUser, type LinkCheck, type Signup } from './api'
import { createCloudProjectStore } from './cloudStore'
import { isDesktop, openUrl } from '../desktop/bridge'
import { setAppToken } from './endpoint'
import { makePasskey, passkeyTrouble, passkeysWork, getPasskey } from './passkeys'
import { createSync, type Sync, type SyncNotice, type SyncState } from './sync'
import { longDate, noticeText, signedOutOthers } from './words'

export type CloudPhase = 'checking' | 'unavailable' | 'signed-out' | 'signed-in'
export type CloudSheet =
  | 'sign-in'
  | 'create'
  | 'recover'
  | 'code'
  | 'upload'
  | 'account'
  | 'delete'
  | 'deleting'
  /** Signed out: sign in with a code emailed to the account's address. */
  | 'email'
  /** Signed in: add or change the address (from the account sheet). */
  | 'email-add'
  /** The same, offered once right after creating an account. */
  | 'email-nudge'
  /** After signing in by email: add a passkey on this device. */
  | 'passkey-offer'
  /** The desktop app, waiting for the browser to let it in (it shows the link's code). */
  | 'app-link'
  /** The website, signed in: let the desktop app showing this code in? */
  | 'app-approve'
  /** Signed in a while ago: a passkey or an emailed code again, before what changes who can get in. */
  | 'confirm'

/** What waits for that check, for the sheet to name. */
export type Guarded = 'code' | 'passkey-add' | 'passkey-remove' | 'email' | 'email-remove' | 'delete' | 'recovered'

/** What asked for the sign-in sheet: it leads with that, rather than the cloud in general. */
export type SignInReason = 'share' | 'app'

export interface CloudState {
  phase: CloudPhase
  signup: Signup
  /** Whether this cloud can email sign-in codes; every email option shows only then. */
  email: boolean
  /** Whether it asks for the Turnstile check on sign-up and email codes (the desktop window then sends email sign-in to the browser). */
  human: boolean
  user: CloudUser | null
  sync: SyncState
  notices: SyncNotice[]
  /** On this device only: never asked about (offered for upload), and kept here by choice. */
  waiting: ProjectMeta[]
  kept: ProjectMeta[]
  inCloud: string[]
  sheet: CloudSheet | null
  /** Why the sign-in sheet opened, when something asked for it (Share's "Sign in to share a link"). */
  reason: SignInReason | null
  /** A recovery code to keep, shown once. `recovered`: the passkey just made with the old code, when that's how it came (the question about other devices keeps it). */
  code: { value: string; first: boolean; recovered?: string } | null
  /** The check that it's still the owner: what it's for, how it can be done, and what happens next. */
  confirm: { why: Guarded; passkey: boolean; email: string | null; then: () => unknown } | null
  /** The desktop app: the sign-in link it is waiting on, with the code to check in the browser. */
  appLink: { code: string; url: string } | null
  /**
   * The website, opened from a desktop app's link: an app is waiting to be let in. `link` is its
   * link once the person has typed the code the app shows and it checked out; the address never
   * carries the code, so a link someone sends can't be let in with a click.
   */
  approve: { link: LinkCheck | null } | null
  /** A passkey step is running. */
  busy: boolean
  /** What went wrong in the open sheet, in plain words. */
  problem: string | null
  /** What was just done from the account's sheet, said at its foot. */
  said: string | null
}

const IDLE: SyncState = { busy: 0, offline: false, signedOut: false, error: null, lastSynced: null }

export const useCloud = create<CloudState>(() => ({
  phase: 'checking',
  signup: 'closed',
  email: false,
  human: false,
  user: null,
  sync: IDLE,
  notices: [],
  waiting: [],
  kept: [],
  inCloud: [],
  sheet: null,
  reason: null,
  code: null,
  confirm: null,
  appLink: null,
  approve: null,
  busy: false,
  problem: null,
  said: null,
}))

const set = useCloud.setState
const get = useCloud.getState

/** Whether this project is in the cloud (so deleting it for good takes it from there too). */
export const useInCloud = (id: string) => useCloud(s => s.phase === 'signed-in' && s.inCloud.includes(id))

let api: CloudApi = createCloudApi()
let sync: Sync | null = null

// Who was signed in here last, so the app knows while offline. The session itself is an
// HttpOnly cookie the app never sees; this is only a name to show.
const HINT = 'cloud-user-v1'
function hint(): CloudUser | null {
  try {
    return JSON.parse(localStorage.getItem(HINT) ?? 'null') as CloudUser | null
  } catch {
    return null
  }
}
function setHint(u: CloudUser | null) {
  try {
    if (u) localStorage.setItem(HINT, JSON.stringify(u))
    else localStorage.removeItem(HINT)
  } catch {
    // a convenience only
  }
}

/** For tests: talk to another API. */
export function setCloudApi(next: CloudApi) {
  api = next
}

// ---------------------------------------------------------------------------
// Starting up.

let starting: Promise<void> | null = null

/** Find out whether there is a cloud here and who is signed in. Runs once. */
export function startCloud(): Promise<void> {
  starting ??= (async () => {
    await ensureProjects()
    // A browser that won't keep anything (some private windows) has nothing to sync from.
    if (!projectSync.local()) return void set({ phase: 'unavailable' })
    let health
    try {
      health = await api.health()
    } catch (e) {
      // Offline now: if he was signed in here, carry on as signed in and sync when back.
      const was = hint()
      if (isOffline(e) && was) {
        set({ phase: 'signed-in', user: was })
        if (was.deleteAfter) set({ sheet: 'deleting' })
        else await begin(was)
      } else {
        set({ phase: 'unavailable' })
        // Offline at the start with no one signed in here: once back online, find out again,
        // so sign-in and share links come back without a reload.
        if (isOffline(e) && typeof window !== 'undefined')
          window.addEventListener(
            'online',
            () => {
              starting = null
              void startCloud()
            },
            { once: true },
          )
      }
      return
    }
    if (!health) return void set({ phase: 'unavailable' })
    set({ signup: health.signup, email: health.email, human: health.human, approve: takeApproval() })
    let user: CloudUser | null
    try {
      user = await api.session()
    } catch (e) {
      // Couldn't tell (offline, or the server failed for a moment): if he was signed in here, carry
      // on as signed in. If the session really has gone, the first sync gets 401 and the chip says
      // "Sign in again".
      user = isOffline(e) || (e instanceof CloudError && e.status >= 500) ? hint() : null
    }
    if (!user) {
      setHint(null)
      set({ phase: 'signed-out' })
      // Opened from the desktop app's link: sign in first, then let it in.
      if (get().approve) set({ sheet: 'sign-in', reason: 'app', problem: null })
      return
    }
    await signedIn(user)
  })()
  return starting
}

/**
 * Whether this page is inside another page's frame. Another site could frame it at
 * /?app-link=CODE and trick a click on "Let the app in", so a framed page never asks.
 */
export function framed(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.top !== window.self
  } catch {
    return true
  }
}

/**
 * Whether this page was opened from the desktop app's link (?app-link), taken out of the address
 * once read. Any code in it (older apps put one there) is ignored: the person types it.
 */
function takeApproval(): { link: null } | null {
  if (typeof location === 'undefined' || isDesktop() || framed()) return null
  const u = new URL(location.href)
  if (!u.searchParams.has('app-link')) return null
  u.searchParams.delete('app-link')
  history.replaceState(history.state, '', u)
  return { link: null }
}

/** A desktop app's code as typed ("k7qx 3mpa"): upper case, with its dash; null if it can't be one. */
export function typedLinkCode(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return /^[A-HJKMNP-Z2-9]{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4)}` : null
}

async function refreshLists() {
  if (!sync) return
  const [{ waiting, kept }, inCloud] = await Promise.all([sync.localOnly(), sync.inCloud()])
  set({ waiting, kept, inCloud: [...inCloud] })
}

/** The Projects home, to see both copies after a conflict. */
function toProjects() {
  navigate(PROJECTS)
}

function heard(n: SyncNotice) {
  set({ notices: [n, ...get().notices].slice(0, 20) })
  if (n.kind === 'conflict') showToast({ text: noticeText(n), link: { label: 'See both', go: toProjects }, ms: 15000 })
  else if (n.kind === 'kept-edited' || n.kind === 'kept-changed') showToast({ text: noticeText(n) })
  void refreshLists()
}

async function begin(user: CloudUser) {
  sync?.stop()
  const local = projectSync.local()
  if (!local) return
  sync = createSync({
    local,
    cloud: createCloudProjectStore(api),
    userId: user.id,
    host: projectSync,
    onState: s => {
      set({ sync: s })
      if (!s.busy) void refreshLists()
    },
    onNotice: heard,
  })
  await sync.syncNow()
  await refreshLists()
}

async function signedIn(user: CloudUser, opts: { offerUpload?: boolean } = {}) {
  setHint(user)
  set({ phase: 'signed-in', user, problem: null })
  // An account waiting to be deleted saves nothing: first, keep it or sign out.
  if (user.deleteAfter) {
    sync?.stop()
    sync = null
    // A new recovery code first: it's shown only once (closing it leads here).
    if (get().sheet !== 'code') set({ sheet: 'deleting' })
    return
  }
  // Opened from the desktop app's link: that first, before the cloud's projects download here
  // (which can take minutes in a new browser, and the app's link runs out in ten).
  const approving = !!get().approve && !get().sheet
  if (approving) set({ sheet: 'app-approve' })
  await begin(user)
  if (approving && get().sheet) return
  // Projects made here before signing in: ask before any of them goes up.
  if ((opts.offerUpload ?? true) && get().waiting.length && !get().sheet) set({ sheet: 'upload' })
}

/** How often the desktop app asks whether the browser has let it in, and for how long (ms). Tests shorten them. */
export const linkTiming = { every: 2000, for: 10 * 60 * 1000 }
let linkRun = 0

// ---------------------------------------------------------------------------
// What the sheets and menus do.

/** What went wrong with an email step: the server's words. */
const emailTrouble = (e: unknown) => (e as Error)?.message || 'That didn’t work. Try again.'

/** Run a passkey step: busy while it runs, a plain problem if it fails, quiet if he closed the prompt. */
async function step<T>(fn: () => Promise<T>, trouble: (e: unknown) => string | null = passkeyTrouble): Promise<T | null> {
  set({ busy: true, problem: null, said: null })
  try {
    return await fn()
  } catch (e) {
    set({ problem: isOffline(e) ? 'You’re offline. Try again when you’re back online.' : trouble(e) })
    return null
  } finally {
    set({ busy: false })
  }
}

/**
 * Say what was done. The app's own messages show under every dialog, so one that comes while the
 * account's sheet stays open (or its check, on the way back to it) is said in the sheet instead.
 */
function tell(text: string) {
  const { sheet } = get()
  if (sheet === 'account' || sheet === 'confirm') set({ said: text })
  else showToast({ text })
}

/**
 * Run a step the Worker does only soon after signing in. When it's been too long, ask for a
 * passkey or an emailed code, then carry on with `then`. Null when it didn't happen (yet).
 */
async function guarded<T>(why: Guarded, fn: () => Promise<T>, then: () => unknown, trouble?: (e: unknown) => string | null): Promise<T | null> {
  let stale = false
  const done = await step(async () => {
    try {
      return await fn()
    } catch (e) {
      if (!needsFresh(e)) throw e
      stale = true
      return null
    }
  }, trouble)
  if (stale) await askAgain(why, then)
  return done
}

/** Open the check that it's still the owner, unless they signed in lately enough (`onlyIfNeeded`). */
async function askAgain(why: Guarded, then: () => unknown, onlyIfNeeded = false) {
  const a = await step(() => api.account(), emailTrouble)
  if (!a) return
  if (onlyIfNeeded && a.fresh !== false) return void then()
  set({ sheet: 'confirm', problem: null, confirm: { why, passkey: a.passkeys.length > 0 && passkeysWork(), email: get().email ? (a.email ?? null) : null, then } })
}

/** It's the owner: on with what waited, and back to the account unless that led somewhere else. */
async function carryOn() {
  const next = get().confirm?.then
  await next?.()
  if (get().sheet === 'confirm') set({ sheet: 'account' })
  set({ confirm: null })
}

/** The id this browser was given with its last emailed sign-in code, to send back with the code. */
let askId: string | null = null

/** Forget the account on this device (its projects stay). */
function signedOutHere() {
  sync?.stop()
  sync = null
  setHint(null)
  setAppToken(null)
  set({ phase: 'signed-out', user: null, sync: IDLE, sheet: null, appLink: null, confirm: null, waiting: [], kept: [], inCloud: [], notices: [] })
  // Whether another account can be made here (it can by invite; not where the first one closed it).
  void api.health().then(
    h => h && set({ signup: h.signup }),
    () => {},
  )
}

export const cloudActions = {
  /** Open a sheet; the sign-in sheet can say why it opened (`reason`), which carries on to Create account. */
  open(sheet: CloudSheet, reason?: SignInReason) {
    set({ sheet, problem: null, said: null, ...(reason !== undefined ? { reason } : sheet === 'sign-in' || sheet === 'create' ? {} : { reason: null }) })
  },
  /** The project menu's and ⌘K's way in: sign in, or the account when signed in. False when there's no cloud here. */
  async openHome(): Promise<boolean> {
    await startCloud()
    const { phase } = get()
    if (phase === 'signed-in') set({ sheet: get().user?.deleteAfter ? 'deleting' : 'account', problem: null })
    else if (phase === 'signed-out') set({ sheet: 'sign-in', problem: null })
    return phase === 'signed-in' || phase === 'signed-out'
  },
  close() {
    const { sheet, code, email } = get()
    // Recovered into an account that's being deleted: the code is kept, now keep the account or not.
    if (sheet === 'code' && get().user?.deleteAfter) return void set({ sheet: 'deleting', code: null, problem: null })
    set({ sheet: null, problem: null, said: null, reason: null, ...(sheet === 'code' ? { code: null } : {}), ...(sheet === 'app-link' ? { appLink: null } : {}), ...(sheet === 'app-approve' ? { approve: null } : {}), ...(sheet === 'confirm' ? { confirm: null, code: null } : {}) })
    // Signed in from the desktop app's link, other sheets done: let it in.
    if (sheet !== 'app-approve' && sheet !== 'sign-in' && get().approve && get().phase === 'signed-in' && !get().user?.deleteAfter) return void set({ sheet: 'app-approve' })
    // A new account, its code kept: once, ask for an email to get back in with (where it works).
    if (sheet === 'code' && code?.first && email) return void set({ sheet: 'email-nudge' })
    // After keeping a code, that ask, or the passkey offer after an email sign-in: offer the upload.
    if ((sheet === 'code' || sheet === 'email-nudge' || sheet === 'passkey-offer') && get().waiting.length) set({ sheet: 'upload' })
  },

  async signIn() {
    const done = await step(async () => {
      const o = await api.loginOptions()
      return api.loginVerify(o.challengeId, await getPasskey(o.options))
    })
    if (!done) return
    set({ sheet: null })
    await signedIn(done.user)
  },

  /**
   * The desktop app: sign in through the browser. Opens the website with a code, shows the same
   * code here, and waits until a signed-in browser lets the app in (worker/src/appLink.ts).
   */
  async signInFromBrowser() {
    const link = await step(() => api.linkStart(), emailTrouble)
    if (!link) return
    const run = ++linkRun
    const until = Date.now() + linkTiming.for
    set({ sheet: 'app-link', appLink: { code: link.code, url: link.url }, problem: null })
    void openUrl(link.url).catch(() => undefined)
    const waiting = () => run === linkRun && get().sheet === 'app-link'
    while (waiting() && Date.now() < until) {
      await new Promise(r => setTimeout(r, linkTiming.every))
      if (!waiting()) return
      try {
        const got = await api.linkClaim(link.code, link.secret)
        if (!got) continue
        setAppToken(got.token)
        set({ sheet: null, appLink: null })
        await signedIn(got.user)
        showToast({ text: `Signed in as ${got.user.name}. Your cloud projects are on this computer now, and stay up to date.` })
        return
      } catch (e) {
        // Offline for a moment: keep asking.
        if (isOffline(e)) continue
        if (waiting()) set({ appLink: null, problem: emailTrouble(e) })
        return
      }
    }
    if (waiting()) set({ appLink: null, problem: 'That took more than ten minutes, so the sign-in ran out. Start again.' })
  },

  /** The desktop app: open the sign-in page again (the browser didn't open, or was closed). */
  reopenLink() {
    const url = get().appLink?.url
    if (url) void openUrl(url).catch(() => undefined)
  },

  /** The website, signed in: check the code the person typed from the desktop app, to show when and where it was asked for. */
  async checkAppCode(typed: string) {
    const code = typedLinkCode(typed)
    if (!code) return void set({ problem: 'A code is 8 letters and numbers, like K7QX-3MPA. Type the one the desktop app shows.' })
    const link = await step(async () => (await api.linkCheck(code)) ?? false, emailTrouble)
    if (link === null) return
    if (link === false) return void set({ problem: 'That code isn’t one a desktop app is showing now. Check it, or start again in the app.' })
    set({ approve: { link }, problem: null })
  },

  /** Back to typing the code (it wasn't the right one). */
  retypeAppCode() {
    if (get().approve) set({ approve: { link: null }, problem: null })
  },

  /** The website, signed in: let in the desktop app whose code was typed and checked. */
  async approveApp() {
    const code = get().approve?.link?.code
    if (!code) return
    const done = await step(async () => (await api.linkApprove(code), true), emailTrouble)
    if (!done) return
    set({ sheet: null, approve: null, problem: null })
    showToast({ text: 'The desktop app is signed in. You can go back to it now.', ms: 15000 })
    if (get().waiting.length) set({ sheet: 'upload' })
  },

  async createAccount(name: string, invite?: string) {
    const done = await step(async () => {
      const o = await api.signupOptions(name, invite)
      return api.signupVerify(o.challengeId, await makePasskey(o.options), invite)
    })
    if (!done) return
    set({ sheet: 'code', code: { value: done.recoveryCode, first: true }, signup: 'closed' })
    await signedIn(done.user, { offerUpload: false })
  },

  async recover(code: string) {
    const done = await step(async () => {
      const o = await api.recoverOptions(code)
      return api.recoverVerify(o.challengeId, await makePasskey(o.options))
    })
    if (!done) return
    set({ sheet: 'code', code: { value: done.recoveryCode, first: false, recovered: done.passkey } })
    await signedIn(done.user, { offerUpload: false })
  },

  /**
   * The new code after a recovery is kept, and the one question answered: `tidy` signs out every
   * other device and removes the passkeys from before. The sheet stays if that couldn't be done.
   */
  async recovered(tidy: boolean) {
    const keep = get().code?.recovered
    if (!tidy || !keep) return cloudActions.close()
    const run = async () => {
      const done = await guarded('recovered', () => api.signOutOthers(keep), run, emailTrouble)
      if (!done) return
      showToast({ text: signedOutOthers(done.signedOut, done.passkeysRemoved) })
      set({ sheet: 'code' })
      cloudActions.close()
    }
    await run()
  },

  /** Sign out every other browser and desktop app; this one stays. */
  async signOutOthers() {
    const done = await step(() => api.signOutOthers(), emailTrouble)
    if (done) tell(signedOutOthers(done.signedOut))
  },

  /** Open the sheet for a guarded step, once it's certain it's the owner (so nothing is typed and then refused). */
  async openGuarded(sheet: 'email-add' | 'delete') {
    await askAgain(sheet === 'delete' ? 'delete' : 'email', () => set({ sheet, problem: null }), true)
  },

  /** Show it's still the owner: with a passkey… */
  async checkPasskey() {
    const done = await step(async () => {
      const o = await api.freshOptions()
      await api.freshVerify(o.challengeId, await getPasskey(o.options))
      return true
    })
    if (done) await carryOn()
  },

  /** Leave it: back to the account, with nothing changed. */
  cancelCheck() {
    set({ sheet: get().user?.deleteAfter ? 'deleting' : 'account', confirm: null, code: null, problem: null })
  },

  /** …or a code to the account's own email. True once it's sent. */
  async checkEmail(): Promise<boolean> {
    return !!(await step(async () => (await api.freshEmail(), true), emailTrouble))
  },

  async checkCode(code: string): Promise<boolean> {
    const done = await step(async () => (await api.freshEmailVerify(code), true), emailTrouble)
    if (done) await carryOn()
    return !!done
  },

  /** True once the passkey is added. */
  async addPasskey(): Promise<boolean> {
    const done = await guarded(
      'passkey-add',
      async () => {
        const o = await api.passkeyOptions()
        await api.passkeyVerify(o.challengeId, await makePasskey(o.options))
        return true
      },
      // Browsers make a passkey only from a click, and the check used that one up: the offer has a button of its own.
      () => set({ sheet: 'passkey-offer' }),
      passkeyTrouble,
    )
    if (done) tell('Passkey added. You can sign in with it on this device now.')
    return !!done
  },

  /** True once the passkey is gone. */
  async removePasskey(id: string): Promise<boolean> {
    const done = await guarded('passkey-remove', async () => (await api.passkeyRemove(id), true), () => cloudActions.removePasskey(id), emailTrouble)
    if (done) tell('Passkey removed. It can’t sign in any more.')
    return !!done
  },

  // Email: the backup to passkeys. Signed out, a code to the account's address signs in;
  // signed in, an address is added (or changed) once a code sent to it is typed in.

  /** Ask for a sign-in code. True once asked: the reply can't say whether an account has the address. */
  async emailCode(email: string): Promise<boolean> {
    return !!(await step(async () => ((askId = await api.emailCode(email.trim(), askId)), true), emailTrouble))
  },

  /** Sign in with the address and its code; then offer a passkey on this device. */
  async emailSignIn(email: string, code: string): Promise<boolean> {
    const done = await step(() => api.emailSignIn(email.trim(), code, askId), emailTrouble)
    if (!done) return false
    askId = null
    // The desktop app is handed its session token (the website's is a cookie).
    if (isDesktop() && done.token) setAppToken(done.token)
    // Signed in without a passkey here: offer one, so next time is Face ID, not an email.
    const offer = passkeysWork()
    set({ sheet: offer ? 'passkey-offer' : null })
    await signedIn(done.user, { offerUpload: !offer })
    return true
  },

  /** Email a code to an address being added. The address as kept (trimmed, lower case), or null. */
  async addEmail(email: string): Promise<string | null> {
    const sheet = get().sheet
    return guarded('email', () => api.emailAdd(email.trim()), () => set({ sheet }), emailTrouble)
  },

  /** The code for that address: it's the account's now. Back to the account, or on from the nudge. */
  async confirmEmail(email: string, code: string): Promise<boolean> {
    const added = await step(() => api.emailConfirm(email, code), emailTrouble)
    if (!added) return false
    if (get().sheet === 'email-nudge') cloudActions.close()
    else set({ sheet: 'account', problem: null })
    tell(`Email added. If you lose this device, you can sign in with a code sent to ${added}.`)
    return true
  },

  async removeEmail(): Promise<boolean> {
    const done = await guarded('email-remove', async () => (await api.emailRemove(), true), () => cloudActions.removeEmail(), emailTrouble)
    if (done) tell('Email removed. Sign in with your passkey, or your recovery code.')
    return !!done
  },

  async newRecoveryCode() {
    const value = await guarded('code', () => api.newRecoveryCode(), () => cloudActions.newRecoveryCode(), emailTrouble)
    if (value) set({ sheet: 'code', code: { value, first: false } })
  },

  account: () => api.account(),

  async signOut() {
    const done = await step(async () => {
      // Send what is waiting first, if it can go quickly; it stays on this device either way.
      await Promise.race([sync?.flush(), new Promise(r => setTimeout(r, 3000))])
      await api.logout()
      return true
    })
    if (!done) return
    signedOutHere()
    showToast({ text: 'Signed out. Your projects are still on this device.' })
  },

  /** Ask for the account to be deleted, 30 days from now: signed out everywhere, this device too. */
  async deleteAccount() {
    const deleteAfter = await guarded('delete', () => api.deleteAccount(), () => cloudActions.deleteAccount(), emailTrouble)
    if (deleteAfter === null) return
    signedOutHere()
    showToast({ text: `Your account will be deleted on ${longDate(deleteAfter)}. Sign in before then to keep it. Your projects are still on this device.`, ms: 15000 })
  },

  /** Keep an account that was waiting to be deleted, and start saving again. */
  async keepAccount() {
    const user = await step(() => api.keepAccount())
    if (!user) return
    set({ sheet: null })
    await signedIn(user)
    showToast({ text: 'Your account is kept, and saving to the cloud has started again.' })
  },

  /** Bring everything up to date both ways (the chip's Sync now, and when the page comes back). */
  async syncNow(opts: { leaveOpen?: boolean } = {}) {
    if (!sync) return
    await sync.syncNow(opts)
    await refreshLists()
  },

  /** The upload review's answer: these go up, the rest stay on this device (and aren't asked about again). */
  async upload(ids: string[], keep: string[] = []) {
    if (!sync) return
    await sync.upload(ids)
    if (keep.length) await sync.keepHere(keep)
    set({ sheet: null })
    await refreshLists()
    if (ids.length) showToast({ text: ids.length === 1 ? 'Uploading 1 project. It stays on this device too.' : `Uploading ${ids.length} projects. They stay on this device too.` })
  },

  /**
   * Put a project in the cloud now and wait for it to land (a share link needs it there): it
   * goes up if it was on this device only, and anything waiting is sent. False when it couldn't
   * go (offline, say); it is then sent when it can be.
   */
  async putInCloud(id: string): Promise<boolean> {
    if (!sync) return false
    if (!get().inCloud.includes(id)) await sync.upload([id])
    await sync.flush()
    await refreshLists()
    const s = sync.state()
    return get().inCloud.includes(id) && !s.offline && !s.error && !s.signedOut
  },

  /** Send what's waiting to the cloud now and wait for it (⌘S). True when the cloud has it all. */
  async flush(): Promise<boolean> {
    if (!sync) return false
    await sync.flush()
    const s = sync.state()
    return !s.offline && !s.error && !s.signedOut && !s.busy
  },

  /** Keep these on this device only (the review's "Not now", or a card's choice). */
  async keepHere(ids: string[]) {
    if (!sync) return
    await sync.keepHere(ids)
    set({ sheet: null })
    await refreshLists()
  },

  dismissNotices() {
    set({ notices: [] })
  },
}

// Back online, or back to the page: catch up. Not from under the editor while he is working.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void cloudActions.syncNow({ leaveOpen: true }))
  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      void sync?.flush()
    } else if (hiddenAt && Date.now() - hiddenAt > 5000) void cloudActions.syncNow()
  })
}
