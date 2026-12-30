// Signed-in browsers: a random token in an HttpOnly, Secure, SameSite=Lax cookie, with only its
// hash kept in D1. Sessions last 30 days from the last visit (refreshed at most once a day).
// A browser counts the cookie's Max-Age from when it was last set, so the cookie is sent again
// on every page load (GET /api/session) and whenever the session is moved on.
// The desktop app (./appLink.ts) holds the same kind of token and sends it as
// `Authorization: Bearer`; a request from the app never uses a cookie.

import type { Env } from './env'
import { cookie, HttpError, json, randomId, sha256Hex } from './http'

const SESSION_COOKIE = '__Host-bhp_session'
const DAY = 24 * 60 * 60 * 1000
const SESSION_DAYS = 30

export interface User {
  id: string
  name: string
  /** When the account goes, if its owner asked to delete it (ms); null otherwise. */
  deleteAfter: number | null
}

/** An account that is still here: not past the 30 days after asking to delete it (SQL on users `u`, with `now` bound). */
export const LIVE_ACCOUNT = '(u.delete_after IS NULL OR u.delete_after > ?)'

/**
 * The statement that starts a session, for a batch that creates the account or passkey with it:
 * it lands only if `guard` (an SQL condition, the user existing by default) holds by then.
 * `verified` is when its owner showed it's them (./fresh.ts): now, or null for a desktop app's.
 */
export async function sessionInsert(
  env: Env,
  userId: string,
  now: number,
  guard: { sql: string; args: unknown[] } = { sql: 'EXISTS (SELECT 1 FROM users WHERE id = ?)', args: [userId] },
  verified: number | null = now,
) {
  const token = randomId(32)
  const stmt = env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, created, expires, seen, verified) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard.sql}`).bind(
    await sha256Hex(token),
    userId,
    now,
    now + SESSION_DAYS * DAY,
    now,
    verified,
    ...guard.args,
  )
  return { token, stmt }
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 24 * 60 * 60}`
}

export const clearedCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`

/** The desktop app's addresses (Mac and Linux, then Windows): what its requests say they come from. */
export const APP_ORIGINS: ReadonlySet<string> = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'])

/** Whether the request comes from the desktop app, which signs in with a token, never a cookie. */
export const fromApp = (req: Request) => APP_ORIGINS.has(req.headers.get('origin') ?? '')

/** Whether the request signs in with a token (the desktop app's, as Bearer), never the cookie. */
export const byToken = (req: Request) => req.headers.get('authorization') !== null || fromApp(req)

/** The session token: the app's Bearer token if it sent one (or comes from the app), else the browser's cookie. */
function sessionToken(req: Request): string | null {
  if (byToken(req)) {
    const m = /^Bearer ([A-Za-z0-9_-]{1,100})$/.exec(req.headers.get('authorization') ?? '')
    return m ? m[1] : null
  }
  return cookie(req, SESSION_COOKIE)
}

/** Browsers' sessions that readSession moved on, by request: the reply sends the cookie again (renewedCookie). */
const renewed = new WeakMap<Request, string>()

/** The cookie again, for 30 more days, if this request's session is a browser's and was moved on; null otherwise. */
export function renewedCookie(req: Request): string | null {
  const token = renewed.get(req)
  return token ? sessionCookie(token) : null
}

/** Who this request is signed in as, if anyone. */
export async function readSession(env: Env, req: Request, now: number): Promise<User | null> {
  const token = sessionToken(req)
  if (!token || token.length > 100) return null
  // Now and then, let go of sessions that ran out.
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now).run()
  const hash = await sha256Hex(token)
  const row = await env.DB.prepare(
    `SELECT s.user_id AS id, u.name AS name, u.delete_after AS delete_after, s.expires AS expires, s.seen AS seen FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND ${LIVE_ACCOUNT}`,
  )
    .bind(hash, now)
    .first<{ id: string; name: string; delete_after: number | null; expires: number; seen: number }>()
  if (!row) return null
  if (row.expires < now) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run()
    return null
  }
  if (now - row.seen > DAY) {
    await env.DB.prepare('UPDATE sessions SET seen = ?, expires = ? WHERE token_hash = ?').bind(now, now + SESSION_DAYS * DAY, hash).run()
    if (!byToken(req)) renewed.set(req, token)
  }
  return { id: row.id, name: row.name, deleteAfter: row.delete_after }
}

/**
 * GET /api/session, which the app asks on every page load: who is signed in. A signed-in
 * browser gets its cookie again, so it lasts 30 days from this visit, not from signing in.
 */
export async function sessionReply(env: Env, req: Request, now: number): Promise<Response> {
  const user = await readSession(env, req, now)
  const token = user && !byToken(req) ? cookie(req, SESSION_COOKIE) : null
  return json({ user }, 200, token ? { 'set-cookie': sessionCookie(token) } : {})
}

export async function requireUser(env: Env, req: Request, now: number): Promise<User> {
  const user = await readSession(env, req, now)
  if (!user) throw new HttpError(401, 'signed-out', 'Sign in again to save to the cloud. Your work is still saved on this device.')
  return user
}

/** This request's session, as the sessions table names it (its token's hash), or null when it sent none. */
export async function sessionHash(req: Request): Promise<string | null> {
  const token = sessionToken(req)
  return token && token.length <= 100 ? sha256Hex(token) : null
}

export async function endSession(env: Env, req: Request): Promise<void> {
  const hash = await sessionHash(req)
  if (hash) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run()
}

// ---------------------------------------------------------------------------
// Rate limits: a fixed window per key, one D1 row each.

/** Throws 429 once `key` is used more than `limit` times in a window; `message` says so in other words than the usual. */
export async function rateLimit(env: Env, key: string, limit: number, windowMs: number, now: number, message?: string): Promise<void> {
  // The window's start, in ms, so one clean-up works for every key's window.
  const win = Math.floor(now / windowMs) * windowMs
  const row = await env.DB.prepare(
    'INSERT INTO rate_limits (key, win, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN rate_limits.win = excluded.win THEN rate_limits.count + 1 ELSE 1 END, win = excluded.win RETURNING count',
  )
    .bind(key, win)
    .first<{ count: number }>()
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM rate_limits WHERE win < ?').bind(now - DAY).run()
  if ((row?.count ?? 0) > limit) {
    const wait = Math.max(1, Math.ceil((win + windowMs - now) / 60000))
    throw new HttpError(429, 'slow-down', message ?? `Too many tries. Wait ${wait} minute${wait === 1 ? '' : 's'} and try again.`)
  }
}

/**
 * Hourly: counters whose window ended over a day ago (their keys can hold an IP address, which the
 * privacy page says goes after a day or so), and sessions and passkey challenges that ran out.
 * Requests clear these now and then too, but on a quiet site there may be none for weeks.
 */
export async function tidySessions(env: Env, now: number): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rate_limits WHERE win < ?').bind(now - DAY),
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    env.DB.prepare('DELETE FROM challenges WHERE expires < ?').bind(now),
  ])
}

/**
 * The address a request came from (Cloudflare sets it; local runs have none), as the rate limits
 * count it. An IPv6 address counts by its /64: one connection is usually given a whole /64, so
 * counting each address alone would let one person step round every per-address limit.
 */
export const clientIp = (req: Request) => ipKey(req.headers.get('cf-connecting-ip') ?? 'local')

/** An IPv4 address as it is; an IPv6 one as its first four groups and "::/64". */
export function ipKey(ip: string): string {
  if (!ip.includes(':')) return ip
  // An IPv4 address written as IPv6 (::ffff:1.2.3.4) is that IPv4 address.
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip)
  if (mapped) return mapped[1]
  const [head, tail = ''] = ip.toLowerCase().split('%')[0].split('::')
  const a = head ? head.split(':') : []
  const b = tail ? tail.split(':') : []
  const missing = ip.includes('::') ? 8 - a.length - b.length : 0
  const groups = [...a, ...Array<string>(Math.max(0, missing)).fill('0'), ...b]
  if (groups.length < 4 || groups.slice(0, 4).some(g => !/^[0-9a-f]{1,4}$/.test(g))) return ip
  return `${groups
    .slice(0, 4)
    .map(g => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`
}
