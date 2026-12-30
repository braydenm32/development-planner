// Is it really the owner? Anyone at an unlocked, signed-in computer has its session, so the steps
// that change who can get in (a new recovery code, adding or removing a passkey, adding, changing
// or removing the email, deleting the account) also need a sign-in in the last ten minutes: with
// a passkey or an emailed code. When that was is kept with the session (sessions.verified). Signing in
// counts; after ten minutes the app asks again, without signing out:
//
//   passkey   options → one of this account's passkeys → verified now
//   email     a code to the account's own address → that code → verified now (./emailAuth.ts)
//
// The desktop app can't use passkeys, and its token is one a script could read, so it never counts: it does
// these on the website. Copies of the app from before this are refused the same way, in words
// they show.

import type { Env } from './env'
import { HttpError } from './http'
import { byToken, requireUser, sessionHash, type User } from './session'

const MINUTE = 60 * 1000
/** How long after signing in these steps still go ahead. */
export const FRESH_MS = 10 * MINUTE

/** Refuse a desktop app (or anything else signed in with a token): these are done in a browser. */
export function browserOnly(req: Request): void {
  if (byToken(req)) throw new HttpError(403, 'website-only', 'To keep your account safe, this is done on the website. Open contourandgable.com in your browser, sign in there, then go to Cloud saves.')
}

/** When this request's session was last checked to be its owner's, or null. */
async function verifiedAt(env: Env, req: Request): Promise<number | null> {
  const row = await env.DB.prepare('SELECT verified FROM sessions WHERE token_hash = ?').bind(await sessionHash(req)).first<{ verified: number | null }>()
  return row?.verified ?? null
}

/** Whether a protected step would go ahead now, for the app to ask first. */
export async function isFresh(env: Env, req: Request, now: number): Promise<boolean> {
  if (byToken(req)) return false
  const at = await verifiedAt(env, req)
  return at !== null && now - at <= FRESH_MS
}

/**
 * Who is signed in, if they signed in (or were checked again) in the last ten minutes. `grace` is
 * for the second half of a step whose first half was checked: the time its code or challenge lasts.
 */
export async function requireFresh(env: Env, req: Request, now: number, grace = 0): Promise<User> {
  const user = await requireUser(env, req, now)
  browserOnly(req)
  const at = await verifiedAt(env, req)
  if (at === null || now - at > FRESH_MS + grace) throw new HttpError(403, 'sign-in-again', 'First check it’s you: it’s been more than 10 minutes since you signed in. If this page doesn’t ask, reload it and try again.')
  return user
}

/** This session's owner has just shown it's them. */
export async function markFresh(env: Env, req: Request, now: number): Promise<void> {
  await env.DB.prepare('UPDATE sessions SET verified = ? WHERE token_hash = ?').bind(now, await sessionHash(req)).run()
}
