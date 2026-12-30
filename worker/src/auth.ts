// Passkey sign-in (WebAuthn, through @simplewebauthn/server) and the one-time recovery code.
//
//   sign up      name (+ invite code when the gate asks) → a passkey → account, session, recovery code
//   sign in      a passkey this site knows (discoverable, so no name to type) → session
//   recover      the recovery code → a new passkey on this device → session and a new code
//   add passkey  signed in → another passkey (a second device)
//   check again  signed in → one of the account's own passkeys → the steps that change who can get
//                in go ahead for ten minutes (./fresh.ts)
//   sign out     this browser; or everywhere else, with the old passkeys too after a recovery
//   email code   the backup: a 6-digit code to an address added from the account (./emailAuth.ts)
//
// Challenges are single use and last five minutes. Every endpoint here is rate limited.

import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { emailOn } from './email'
import type { Env } from './env'
import { browserOnly, markFresh, requireFresh } from './fresh'
import { b64url, fromB64url, HttpError, json, randomBytes, randomId, readJson, sameSecret, sha256Hex } from './http'
import { checkHuman } from './turnstile'
import { clearedCookie, clientIp, endSession, LIVE_ACCOUNT, rateLimit, requireUser, sessionCookie, sessionHash, sessionInsert, type User } from './session'

const RP_NAME = 'Contour & Gable'
const CHALLENGE_MS = 5 * 60 * 1000
const MINUTE = 60 * 1000
/** EdDSA, ES256 and RS256: what platform passkeys use. Fixed, so options and checks agree. */
const ALGORITHMS = [-8, -7, -257]

export type Signup = 'open' | 'invite' | 'closed'

/** Who may create an account now (see Env.SIGNUP). */
export async function signupState(env: Env): Promise<Signup> {
  const mode = (env.SIGNUP ?? 'first').trim().toLowerCase()
  if (mode === 'closed') return 'closed'
  if (env.INVITE_CODE) return 'invite'
  if (mode === 'open') return 'open'
  const any = await env.DB.prepare('SELECT 1 AS x FROM users LIMIT 1').first()
  return any ? 'closed' : 'open'
}

function relyingParty(env: Env, req: Request) {
  const url = new URL(req.url)
  return { rpID: env.RP_ID || url.hostname, origin: url.origin }
}

/** Every sign-in endpoint's limit, per address (IP). */
export async function limitAuth(env: Env, req: Request, now: number) {
  await rateLimit(env, `auth:${clientIp(req)}`, 40, 10 * MINUTE, now)
}

// ---------------------------------------------------------------------------
// Recovery codes: 20 characters of Crockford base32 (100 random bits), in groups of four.

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

function newRecoveryCode(): string {
  const bytes = randomBytes(20)
  let s = ''
  for (let i = 0; i < 20; i++) s += ALPHABET[bytes[i] & 31]
  return s.match(/.{4}/g)!.join('-')
}

/** The code as typed, made comparable: case, spaces, dashes and look-alike letters don't matter. */
export function normalizeCode(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
}

const codeHash = (code: string) => sha256Hex(`bhp-recovery:${normalizeCode(code)}`)

// ---------------------------------------------------------------------------
// Challenges.

async function saveChallenge(env: Env, kind: string, challenge: string, now: number, userId: string | null, data: unknown = null): Promise<string> {
  const id = randomId(16)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM challenges WHERE expires < ?').bind(now),
    env.DB.prepare('INSERT INTO challenges (id, kind, challenge, user_id, data, expires) VALUES (?, ?, ?, ?, ?, ?)').bind(
      id,
      kind,
      challenge,
      userId,
      data === null ? null : JSON.stringify(data),
      now + CHALLENGE_MS,
    ),
  ])
  return id
}

interface Challenge {
  challenge: string
  user_id: string | null
  data: string | null
  expires: number
}

/** Take a challenge (it can be answered once). */
async function takeChallenge(env: Env, id: unknown, kind: string, now: number): Promise<Challenge> {
  if (typeof id !== 'string' || id.length > 64) throw new HttpError(400, 'bad-request', 'The request was not readable.')
  const row = await env.DB.prepare('DELETE FROM challenges WHERE id = ? AND kind = ? RETURNING challenge, user_id, data, expires').bind(id, kind).first<Challenge>()
  if (!row || row.expires < now) throw new HttpError(400, 'expired', 'That took too long. Try again.')
  return row
}

function cleanName(name: unknown): string {
  const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : ''
  if (!n) throw new HttpError(400, 'name', 'Give the account a name, so your passkey is easy to find.')
  if (n.length > 60 || /\p{Cc}/u.test(n)) throw new HttpError(400, 'name', 'Use a shorter name (60 letters at most).')
  return n
}

/** The reply that starts a session: the user, and the cookie. */
export const signedIn = (user: User, token: string, extra: Record<string, unknown> = {}) => json({ user, ...extra }, 200, { 'set-cookie': sessionCookie(token) })

/** An account past its 30 days after asking to delete it: going, or gone, for good. */
export const accountGone = () => new HttpError(403, 'account-deleted', 'This account was deleted, with everything saved in the cloud for it.')

const notVerified = (e?: unknown) => {
  if (e) console.warn('passkey check failed:', (e as Error)?.message)
  return new HttpError(400, 'passkey', 'That passkey didn’t check out. Try again.')
}

async function userCredentials(env: Env, userId: string) {
  const rows = await env.DB.prepare('SELECT id, transports FROM credentials WHERE user_id = ?').bind(userId).all<{ id: string; transports: string | null }>()
  return rows.results.map(r => ({ id: r.id, transports: r.transports ? (JSON.parse(r.transports) as string[]) : undefined }))
}

function registrationOptions(env: Env, req: Request, user: User, exclude: { id: string; transports?: string[] }[] = []) {
  return generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: relyingParty(env, req).rpID,
    userName: user.name,
    userDisplayName: user.name,
    userID: fromB64url(user.id),
    attestationType: 'none',
    excludeCredentials: exclude,
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    supportedAlgorithmIDs: ALGORITHMS,
  })
}

async function checkRegistration(env: Env, req: Request, response: unknown, challenge: string) {
  const { rpID, origin } = relyingParty(env, req)
  let result
  try {
    result = await verifyRegistrationResponse({
      response: response as RegistrationResponseJSON,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      supportedAlgorithmIDs: ALGORITHMS,
    })
  } catch (e) {
    throw notVerified(e)
  }
  if (!result.verified) throw notVerified()
  const { credential, credentialBackedUp } = result.registrationInfo
  return { credential, backedUp: credentialBackedUp }
}

function credentialInsert(env: Env, userId: string, c: { credential: { id: string; publicKey: Uint8Array; counter: number; transports?: string[] }; backedUp: boolean }, now: number) {
  return env.DB.prepare(
    'INSERT INTO credentials (id, user_id, public_key, counter, transports, backed_up, created) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)',
  ).bind(c.credential.id, userId, b64url(c.credential.publicKey), c.credential.counter, c.credential.transports ? JSON.stringify(c.credential.transports) : null, c.backedUp ? 1 : 0, now, userId)
}

// ---------------------------------------------------------------------------
// Sign up.

export async function signupOptions(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const body = await readJson<{ name?: unknown; invite?: unknown }>(req)
  const name = cleanName(body.name)
  // Before the invite code is checked, so a script can't guess at codes. Verify needs this step's challenge.
  await checkHuman(env, req, 'signup')
  await checkGate(env, body.invite)
  const user = { id: randomId(16), name, deleteAfter: null }
  const options = await registrationOptions(env, req, user)
  const challengeId = await saveChallenge(env, 'signup', options.challenge, now, user.id, { name })
  return json({ challengeId, options })
}

// ---------------------------------------------------------------------------
// Invite codes. INVITE_CODE holds one, or several separated by commas or new lines, each
// optionally named `label:CODE`. Each account notes which it came in with, so a code that's
// been passed around can be taken out of the list without touching the others or anyone's account.

export interface Invite {
  /** What the account notes: the label, or `#` and the first 8 hex characters of the code's SHA-256. */
  label: string | null
  code: string
  /** The entry as written, `label:CODE` and all. */
  entry: string
}

/** The invite codes INVITE_CODE holds, in order. */
export function inviteCodes(raw: string | undefined): Invite[] {
  return (raw ?? '')
    .split(/[,\r\n]+/)
    .map(e => e.trim())
    .filter(Boolean)
    .map(entry => {
      const m = /^([^:]{1,40}):(.+)$/.exec(entry)
      const label = m?.[1].trim() || null
      const code = m && label ? m[2].trim() : entry
      return { label, code, entry }
    })
}

/**
 * The invite a typed code is, or null. A code matches as its own words, or as its whole entry,
 * so one code set before lists existed (even one with a colon or a comma) still works as it did.
 */
async function matchInvite(env: Env, typed: unknown): Promise<string | null> {
  if (typeof typed !== 'string' || !env.INVITE_CODE) return null
  const t = typed.trim()
  if (!t) return null
  const whole = env.INVITE_CODE.trim()
  let found: string | null = null
  // Every code is compared, in time that doesn't depend on which one (if any) matches.
  for (const i of inviteCodes(whole)) if ((sameSecret(t, i.code) || sameSecret(t, i.entry)) && found === null) found = i.label ?? (await codeTag(i.code))
  if (found === null && sameSecret(t, whole)) found = await codeTag(whole)
  return found
}

const codeTag = async (code: string) => `#${(await sha256Hex(code)).slice(0, 8)}`

async function checkGate(env: Env, typed: unknown): Promise<{ state: Signup; invite: string | null }> {
  const state = await signupState(env)
  if (state === 'closed') throw new HttpError(403, 'signup-closed', 'New accounts aren’t open here. Sign in with your passkey, or use your recovery code.')
  const invite = state === 'invite' ? await matchInvite(env, typed) : null
  if (state === 'invite' && invite === null) throw new HttpError(403, 'invite', 'That invite code isn’t right.')
  return { state, invite }
}

export async function signupVerify(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const body = await readJson<{ challengeId?: unknown; response?: unknown; invite?: unknown }>(req)
  const ch = await takeChallenge(env, body.challengeId, 'signup', now)
  const { state, invite } = await checkGate(env, body.invite)
  const reg = await checkRegistration(env, req, body.response, ch.challenge)
  const user: User = { id: ch.user_id!, name: (JSON.parse(ch.data ?? '{}') as { name: string }).name, deleteAfter: null }
  const code = newRecoveryCode()
  const session = await sessionInsert(env, user.id, now)
  // With the default gate, only the very first account gets in, even if two race.
  const userInsert =
    state === 'open' && (env.SIGNUP ?? 'first').trim().toLowerCase() !== 'open'
      ? env.DB.prepare('INSERT INTO users (id, name, created) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM users)').bind(user.id, user.name, now)
      : env.DB.prepare('INSERT INTO users (id, name, created, invite) VALUES (?, ?, ?, ?)').bind(user.id, user.name, now, invite)
  const results = await env.DB.batch([
    userInsert,
    credentialInsert(env, user.id, reg, now),
    env.DB.prepare('INSERT INTO recovery_codes (user_id, hash, created) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)').bind(user.id, await codeHash(code), now, user.id),
    session.stmt,
  ])
  if (!results[0].meta.changes) throw new HttpError(403, 'signup-closed', 'Someone else made the account here first. Sign in with your passkey instead.')
  return signedIn(user, session.token, { recoveryCode: code })
}

// ---------------------------------------------------------------------------
// Sign in.

export async function loginOptions(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const options = await generateAuthenticationOptions({ rpID: relyingParty(env, req).rpID, userVerification: 'required', allowCredentials: [] })
  const challengeId = await saveChallenge(env, 'login', options.challenge, now, null)
  return json({ challengeId, options })
}

interface KnownPasskey {
  id: string
  user_id: string
  name: string
  delete_after: number | null
  /** The count the passkey gave this time, to keep. */
  newCounter: number
}

/** Whose passkey answered `challenge`: one this site knows, its signature checked. */
async function checkAssertion(env: Env, req: Request, response: AuthenticationResponseJSON | undefined, challenge: string, now: number): Promise<KnownPasskey> {
  if (!response || typeof response.id !== 'string' || response.id.length > 1024) throw notVerified()
  const cred = await env.DB.prepare(
    'SELECT c.id AS id, c.user_id AS user_id, c.public_key AS public_key, c.counter AS counter, c.transports AS transports, u.name AS name, u.delete_after AS delete_after FROM credentials c JOIN users u ON u.id = c.user_id WHERE c.id = ?',
  )
    .bind(response.id)
    .first<{ id: string; user_id: string; public_key: string; counter: number; transports: string | null; name: string; delete_after: number | null }>()
  if (!cred) throw new HttpError(400, 'unknown-passkey', 'This site doesn’t know that passkey. If you made it for another account, use your recovery code.')
  if (cred.delete_after !== null && cred.delete_after <= now) throw accountGone()
  // The passkey says whose it is; it has to be the account it was made for.
  if (response.response?.userHandle && response.response.userHandle !== cred.user_id) throw notVerified()
  const { rpID, origin } = relyingParty(env, req)
  let result
  try {
    result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: { id: cred.id, publicKey: fromB64url(cred.public_key), counter: cred.counter, transports: cred.transports ? JSON.parse(cred.transports) : undefined },
      requireUserVerification: true,
    })
  } catch (e) {
    throw notVerified(e)
  }
  if (!result.verified) throw notVerified()
  return { id: cred.id, user_id: cred.user_id, name: cred.name, delete_after: cred.delete_after, newCounter: result.authenticationInfo.newCounter }
}

const passkeyUsed = (env: Env, cred: KnownPasskey, now: number) => env.DB.prepare('UPDATE credentials SET counter = ?, last_used = ? WHERE id = ?').bind(cred.newCounter, now, cred.id)

export async function loginVerify(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const body = await readJson<{ challengeId?: unknown; response?: AuthenticationResponseJSON }>(req)
  const ch = await takeChallenge(env, body.challengeId, 'login', now)
  const cred = await checkAssertion(env, req, body.response, ch.challenge, now)
  const session = await sessionInsert(env, cred.user_id, now)
  await env.DB.batch([passkeyUsed(env, cred, now), session.stmt])
  return signedIn({ id: cred.user_id, name: cred.name, deleteAfter: cred.delete_after }, session.token)
}

// ---------------------------------------------------------------------------
// Signed in already: check again that it's the owner, with one of the account's own passkeys (./fresh.ts).

export async function freshOptions(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const user = await requireUser(env, req, now)
  browserOnly(req)
  const keys = await userCredentials(env, user.id)
  if (!keys.length) throw new HttpError(400, 'no-passkeys', 'This account has no passkeys. Use a code by email, or sign out and use your recovery code.')
  const options = await generateAuthenticationOptions({ rpID: relyingParty(env, req).rpID, userVerification: 'required', allowCredentials: keys as { id: string }[] })
  const challengeId = await saveChallenge(env, 'fresh', options.challenge, now, user.id)
  return json({ challengeId, options })
}

export async function freshVerify(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const user = await requireUser(env, req, now)
  browserOnly(req)
  const body = await readJson<{ challengeId?: unknown; response?: AuthenticationResponseJSON }>(req)
  const ch = await takeChallenge(env, body.challengeId, 'fresh', now)
  if (ch.user_id !== user.id) throw notVerified()
  const cred = await checkAssertion(env, req, body.response, ch.challenge, now)
  // Someone else's passkey is a good one, but says nothing about whose account this is.
  if (cred.user_id !== user.id) throw new HttpError(400, 'passkey', 'That passkey is for another account. Use one of this account’s.')
  await passkeyUsed(env, cred, now).run()
  await markFresh(env, req, now)
  return json({ ok: true })
}

// ---------------------------------------------------------------------------
// Recover with the code: a new passkey on this device, and a new code (the old one is used up).

export async function recoverOptions(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  // Per address only: a code has 100 random bits, so a limit for the whole site would add no
  // safety, and a few addresses could fill it and lock everyone out.
  await rateLimit(env, `recover:${clientIp(req)}`, 8, 60 * MINUTE, now)
  const body = await readJson<{ code?: unknown }>(req)
  if (typeof body.code !== 'string' || normalizeCode(body.code).length !== 20) throw new HttpError(400, 'recovery-code', 'A recovery code has 20 letters and numbers, like ABCD-EFGH-JKMN-PQRS-TVWX.')
  const hash = await codeHash(body.code)
  const row = await env.DB.prepare('SELECT u.id AS id, u.name AS name, u.delete_after AS deleteAfter FROM recovery_codes r JOIN users u ON u.id = r.user_id WHERE r.hash = ?').bind(hash).first<User>()
  if (!row) throw new HttpError(400, 'recovery-code', 'That recovery code isn’t right. Check it and try again.')
  if (row.deleteAfter !== null && row.deleteAfter <= now) throw accountGone()
  const options = await registrationOptions(env, req, row, await userCredentials(env, row.id))
  const challengeId = await saveChallenge(env, 'recover', options.challenge, now, row.id, { hash })
  return json({ challengeId, options })
}

export async function recoverVerify(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const body = await readJson<{ challengeId?: unknown; response?: unknown }>(req)
  const ch = await takeChallenge(env, body.challengeId, 'recover', now)
  const reg = await checkRegistration(env, req, body.response, ch.challenge)
  const userId = ch.user_id!
  const oldHash = (JSON.parse(ch.data ?? '{}') as { hash: string }).hash
  const code = newRecoveryCode()
  const newHash = await codeHash(code)
  // Each code works once: the passkey and the session land only if this request is the one that
  // swapped the code it used for the new one.
  const guard = { sql: 'EXISTS (SELECT 1 FROM recovery_codes WHERE user_id = ? AND hash = ?)', args: [userId, newHash] }
  const session = await sessionInsert(env, userId, now, guard)
  const results = await env.DB.batch([
    env.DB.prepare('UPDATE recovery_codes SET hash = ?, created = ? WHERE user_id = ? AND hash = ?').bind(newHash, now, userId, oldHash),
    env.DB.prepare(
      `INSERT INTO credentials (id, user_id, public_key, counter, transports, backed_up, created) SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${guard.sql}`,
    ).bind(reg.credential.id, userId, b64url(reg.credential.publicKey), reg.credential.counter, reg.credential.transports ? JSON.stringify(reg.credential.transports) : null, reg.backedUp ? 1 : 0, now, ...guard.args),
    session.stmt,
  ])
  if (!results[0].meta.changes) throw new HttpError(400, 'recovery-code', 'That recovery code has already been used.')
  const user = await env.DB.prepare(`SELECT u.id AS id, u.name AS name, u.delete_after AS deleteAfter FROM users u WHERE u.id = ? AND ${LIVE_ACCOUNT}`).bind(userId, now).first<User>()
  if (!user) throw accountGone()
  // `passkey`: the one just made, for the question that comes next (keep it, remove the old ones: signOutOthers).
  return signedIn(user, session.token, { recoveryCode: code, passkey: reg.credential.id })
}

// ---------------------------------------------------------------------------
// Signed in: add or remove a passkey, make a new recovery code, sign out (the account itself: ./account.ts).

export async function passkeyOptions(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const user = await requireFresh(env, req, now)
  const options = await registrationOptions(env, req, user, await userCredentials(env, user.id))
  const challengeId = await saveChallenge(env, 'add', options.challenge, now, user.id)
  return json({ challengeId, options })
}

export async function passkeyVerify(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  // Checked when it was asked for: a slow passkey prompt isn't refused at the end.
  const user = await requireFresh(env, req, now, CHALLENGE_MS)
  const body = await readJson<{ challengeId?: unknown; response?: unknown }>(req)
  const ch = await takeChallenge(env, body.challengeId, 'add', now)
  if (ch.user_id !== user.id) throw notVerified()
  const reg = await checkRegistration(env, req, body.response, ch.challenge)
  await credentialInsert(env, user.id, reg, now).run()
  return json({ ok: true })
}

/**
 * Remove one of the account's passkeys. Not the last, unless there's another way back in: a
 * recovery code, or an email (where codes can be sent). Checked as it's deleted, so two removals
 * at the same moment can't take the last two.
 */
export async function passkeyRemove(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const user = await requireFresh(env, req, now)
  const { id } = await readJson<{ id?: unknown }>(req)
  if (typeof id !== 'string' || !id || id.length > 1024) throw new HttpError(400, 'bad-request', 'The request was not readable.')
  const res = await env.DB.prepare(
    `DELETE FROM credentials WHERE id = ? AND user_id = ? AND (
      EXISTS (SELECT 1 FROM credentials o WHERE o.user_id = ? AND o.id <> ?)
      OR EXISTS (SELECT 1 FROM recovery_codes WHERE user_id = ?)
      OR (? = 1 AND EXISTS (SELECT 1 FROM users WHERE id = ? AND email IS NOT NULL)))`,
  )
    .bind(id, user.id, user.id, id, user.id, emailOn(env) ? 1 : 0, user.id)
    .run()
  if (!res.meta.changes) {
    const there = await env.DB.prepare('SELECT 1 AS x FROM credentials WHERE id = ? AND user_id = ?').bind(id, user.id).first()
    if (!there) throw new HttpError(404, 'not-found', 'That passkey isn’t one of this account’s now.')
    throw new HttpError(400, 'last-passkey', 'This is your only way in, so it can’t be removed. Make a recovery code or add an email first.')
  }
  return json({ ok: true })
}

export async function newCode(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const user = await requireFresh(env, req, now)
  const code = newRecoveryCode()
  await env.DB.prepare('INSERT INTO recovery_codes (user_id, hash, created) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET hash = excluded.hash, created = excluded.created')
    .bind(user.id, await codeHash(code), now)
    .run()
  return json({ recoveryCode: code })
}

export async function logout(env: Env, req: Request): Promise<Response> {
  await endSession(env, req)
  return json({ ok: true }, 200, { 'set-cookie': clearedCookie() })
}

/**
 * Sign out every other browser and desktop app, and any desktop app let in but not signed in yet;
 * this one stays. With `keepPasskey` (the one just made with the recovery code), the account's
 * other passkeys go too, which needs a fresh sign-in as removing one does.
 */
export async function signOutOthers(env: Env, req: Request, now: number): Promise<Response> {
  await limitAuth(env, req, now)
  const { keepPasskey } = await readJson<{ keepPasskey?: unknown }>(req)
  const user = keepPasskey === undefined ? await requireUser(env, req, now) : await requireFresh(env, req, now)
  if (keepPasskey !== undefined) {
    const mine = typeof keepPasskey === 'string' && (await env.DB.prepare('SELECT 1 AS x FROM credentials WHERE id = ? AND user_id = ?').bind(keepPasskey, user.id).first())
    if (!mine) throw new HttpError(400, 'bad-request', 'The passkey to keep isn’t one of this account’s.')
  }
  const [, ended, removed] = await env.DB.batch([
    env.DB.prepare('DELETE FROM app_links WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(user.id, await sessionHash(req)),
    ...(keepPasskey !== undefined ? [env.DB.prepare('DELETE FROM credentials WHERE user_id = ? AND id <> ? AND EXISTS (SELECT 1 FROM credentials k WHERE k.id = ? AND k.user_id = ?)').bind(user.id, keepPasskey, keepPasskey, user.id)] : []),
  ])
  return json({ ok: true, signedOut: ended.meta.changes, passkeysRemoved: removed?.meta.changes ?? 0 })
}
