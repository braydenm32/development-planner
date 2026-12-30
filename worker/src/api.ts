// The API under /api/. Every request that changes something must carry the X-BHP header and,
// when the browser says where it came from, come from this same origin: a page on another site
// can do neither, so a signed-in browser can't be made to change anything from elsewhere.
// The desktop app is the one other origin let in (with CORS): it signs in with a token it holds,
// never a cookie (./session.ts, ./appLink.ts), so a page elsewhere has nothing to borrow.

import { account, canSave, deleteAccount, keepAccount } from './account'
import { COMMENTER_HEADER, addComment, deleteComment, listComments, resolveComment, restoreComment, setLinkComments, sharedComments } from './comments'
import { freshOptions, freshVerify, loginOptions, loginVerify, logout, newCode, passkeyOptions, passkeyRemove, passkeyVerify, recoverOptions, recoverVerify, signOutOthers, signupOptions, signupState, signupVerify } from './auth'
import { emailOn } from './email'
import { emailAddConfirm, emailAddStart, emailRemove, emailSigninStart, emailSigninVerify, freshEmailStart, freshEmailVerify } from './emailAuth'
import type { Env, WaitUntil } from './env'
import { errorResponse, HttpError, json } from './http'
import { commitProject, deleteProject, getBlob, getProject, listProjects, missingBlobs, putBlob } from './projects'
import { linkApprove, linkCheck, linkClaim, linkStart } from './appLink'
import { APP_ORIGINS, fromApp, renewedCookie, requireUser, sessionReply } from './session'
import { turnstileOn } from './turnstile'
import { createShare, extendShare, listShares, openShared, PUBLIC_HEADERS, restoreShare, revokeShare, SHARE_HEADER, sharedBlob } from './shares'

/** The header the app sends with every change (CSRF guard). */
export const CSRF_HEADER = 'x-bhp'

const SAFE_METHODS = new Set(['GET', 'HEAD'])

function checkSameOrigin(req: Request, url: URL) {
  if (SAFE_METHODS.has(req.method)) return
  if (req.headers.get(CSRF_HEADER) !== '1') throw new HttpError(403, 'csrf', 'This request didn’t come from the app.')
  if (fromApp(req)) return
  const origin = req.headers.get('origin')
  if (origin && origin !== url.origin) throw new HttpError(403, 'csrf', 'This request didn’t come from the app.')
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') throw new HttpError(403, 'csrf', 'This request didn’t come from the app.')
}

type Handler = (env: Env, req: Request, now: number, params: string[], ctx?: WaitUntil) => Promise<Response>

const withUser =
  (fn: (env: Env, req: Request, user: string, now: number, params: string[]) => Promise<Response>): Handler =>
  async (env, req, now, params) =>
    fn(env, req, (await requireUser(env, req, now)).id, now, params)

/** The same, for a change to what the cloud keeps: refused while the account is being deleted. */
const toSave =
  (fn: (env: Env, req: Request, user: string, now: number, params: string[]) => Promise<Response>): Handler =>
  async (env, req, now, params) =>
    fn(env, req, canSave(await requireUser(env, req, now)).id, now, params)

const ROUTES: [method: string, path: RegExp, handler: Handler][] = [
  // `email`: whether sign-in codes can be emailed here (RESEND_API_KEY is set); the app shows email options only then.
  // `human`: whether sign-up, email codes and desktop links need a Turnstile token (./turnstile.ts).
  ['GET', /^\/api\/health$/, async env => json({ ok: true, app: 'block-and-house-planner', api: 1, signup: await signupState(env), email: emailOn(env), human: turnstileOn(env) })],
  ['GET', /^\/api\/session$/, sessionReply],
  ['POST', /^\/api\/auth\/signup\/options$/, signupOptions],
  ['POST', /^\/api\/auth\/signup\/verify$/, signupVerify],
  ['POST', /^\/api\/auth\/login\/options$/, loginOptions],
  ['POST', /^\/api\/auth\/login\/verify$/, loginVerify],
  ['POST', /^\/api\/auth\/recover\/options$/, recoverOptions],
  ['POST', /^\/api\/auth\/recover\/verify$/, recoverVerify],
  ['POST', /^\/api\/auth\/passkey\/options$/, passkeyOptions],
  ['POST', /^\/api\/auth\/passkey\/verify$/, passkeyVerify],
  ['POST', /^\/api\/auth\/passkey\/remove$/, passkeyRemove],
  ['POST', /^\/api\/auth\/recovery-code$/, newCode],
  // Signed in for a while: checking it's still the owner before what changes who can get in (./fresh.ts).
  ['POST', /^\/api\/auth\/fresh\/options$/, freshOptions],
  ['POST', /^\/api\/auth\/fresh\/verify$/, freshVerify],
  ['POST', /^\/api\/auth\/fresh\/email\/start$/, freshEmailStart],
  ['POST', /^\/api\/auth\/fresh\/email\/verify$/, freshEmailVerify],
  ['POST', /^\/api\/auth\/email\/start$/, (env, req, now, _params, ctx) => emailSigninStart(env, req, now, ctx)],
  ['POST', /^\/api\/auth\/email\/verify$/, emailSigninVerify],
  // Signing the desktop app in (./appLink.ts).
  ['POST', /^\/api\/app\/link$/, linkStart],
  ['POST', /^\/api\/app\/link\/claim$/, linkClaim],
  ['GET', /^\/api\/app\/link\/([^/]+)$/, (env, req, now, [code]) => linkCheck(env, req, now, code)],
  ['POST', /^\/api\/app\/link\/([^/]+)\/approve$/, (env, req, now, [code]) => linkApprove(env, req, now, code)],
  ['POST', /^\/api\/auth\/logout$/, (env, req) => logout(env, req)],
  ['POST', /^\/api\/auth\/logout\/others$/, signOutOthers],
  ['GET', /^\/api\/account$/, account],
  ['POST', /^\/api\/account\/delete$/, deleteAccount],
  ['POST', /^\/api\/account\/keep$/, keepAccount],
  ['POST', /^\/api\/account\/email\/start$/, emailAddStart],
  ['POST', /^\/api\/account\/email\/confirm$/, (env, req, now, _params, ctx) => emailAddConfirm(env, req, now, ctx)],
  ['POST', /^\/api\/account\/email\/remove$/, (env, req, now, _params, ctx) => emailRemove(env, req, now, ctx)],
  ['GET', /^\/api\/projects$/, withUser((env, _req, user) => listProjects(env, user))],
  ['GET', /^\/api\/projects\/([^/]+)$/, withUser((env, _req, user, _now, [id]) => getProject(env, user, id))],
  ['POST', /^\/api\/projects\/([^/]+)\/commit$/, toSave((env, req, user, now, [id]) => commitProject(env, req, user, id, now))],
  ['DELETE', /^\/api\/projects\/([^/]+)$/, toSave((env, req, user, now, [id]) => deleteProject(env, req, user, id, now))],
  ['POST', /^\/api\/blobs\/missing$/, toSave((env, req, user, now) => missingBlobs(env, req, user, now))],
  ['PUT', /^\/api\/blobs\/([^/]+)\/([^/]+)$/, toSave((env, req, user, now, [hash, part]) => putBlob(env, req, user, hash, part, now))],
  ['GET', /^\/api\/blobs\/([^/]+)\/([^/]+)$/, withUser((env, _req, user, _now, [hash, part]) => getBlob(env, user, hash, part))],
  // Share links: the owner's side, signed in.
  ['GET', /^\/api\/projects\/([^/]+)\/shares$/, withUser((env, _req, user, now, [id]) => listShares(env, user, id, now))],
  ['POST', /^\/api\/projects\/([^/]+)\/shares$/, toSave((env, req, user, now, [id]) => createShare(env, req, user, id, now))],
  ['DELETE', /^\/api\/projects\/([^/]+)\/shares\/([^/]+)$/, withUser((env, _req, user, now, [id, link]) => revokeShare(env, user, id, link, now))],
  ['POST', /^\/api\/projects\/([^/]+)\/shares\/([^/]+)\/restore$/, toSave((env, _req, user, now, [id, link]) => restoreShare(env, user, id, link, now))],
  ['POST', /^\/api\/projects\/([^/]+)\/shares\/([^/]+)\/extend$/, toSave((env, _req, user, now, [id, link]) => extendShare(env, user, id, link, now))],
  // Comments on share links (./comments.ts): the owner's side, signed in. Deleting works while the account is being deleted, as turning a link off does.
  ['POST', /^\/api\/projects\/([^/]+)\/shares\/([^/]+)\/comments$/, toSave((env, req, user, now, [id, link]) => setLinkComments(env, req, user, id, link, now))],
  ['GET', /^\/api\/projects\/([^/]+)\/comments$/, withUser((env, _req, user, _now, [id]) => listComments(env, user, id))],
  ['POST', /^\/api\/projects\/([^/]+)\/comments\/([^/]+)\/resolve$/, toSave((env, req, user, now, [id, c]) => resolveComment(env, req, user, id, c, now))],
  ['DELETE', /^\/api\/projects\/([^/]+)\/comments\/([^/]+)$/, withUser((env, _req, user, now, [id, c]) => deleteComment(env, user, id, c, now))],
  ['POST', /^\/api\/projects\/([^/]+)\/comments\/([^/]+)\/restore$/, toSave((env, _req, user, now, [id, c]) => restoreComment(env, user, id, c, now))],
  // …and the viewer's, with the token only (in the X-BHP-Share header). GET only, but for a comment.
  ['GET', /^\/api\/shared$/, (env, req, now) => openShared(env, req, now)],
  ['GET', /^\/api\/shared\/blobs\/([^/]+)\/([^/]+)$/, (env, req, now, [hash, part]) => sharedBlob(env, req, hash, part, now)],
  ['GET', /^\/api\/shared\/comments$/, (env, req, now) => sharedComments(env, req, now)],
  ['POST', /^\/api\/shared\/comments$/, (env, req, now) => addComment(env, req, now)],
]

/** The viewer's side of share links: every reply, errors too, is never cached, indexed or passed on. */
const isPublic = (path: string) => path === '/api/shared' || path.startsWith('/api/shared/')

function decodePart(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    throw new HttpError(400, 'bad-request', 'The request was not readable.')
  }
}

/** What the desktop app may send across origins (CORS). */
const APP_CORS = {
  'access-control-allow-methods': 'GET, HEAD, POST, PUT, DELETE',
  'access-control-allow-headers': `authorization, content-type, ${CSRF_HEADER}, ${SHARE_HEADER}, ${COMMENTER_HEADER}`,
  'access-control-max-age': '86400',
}

/** `ctx`: the Worker's, for work after the reply (tests leave it out, and that work is done first). */
export async function handleApi(req: Request, env: Env, now = Date.now(), ctx?: WaitUntil): Promise<Response> {
  const origin = req.headers.get('origin') ?? ''
  const app = APP_ORIGINS.has(origin)
  // The browser's check before the desktop app's request; any other origin gets no CORS at all.
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: app ? { 'access-control-allow-origin': origin, vary: 'Origin', ...APP_CORS } : { vary: 'Origin' } })
  const res = await route(req, env, now, ctx)
  // A browser whose session was moved on gets its cookie again, unless the reply sets it already (signing in or out).
  const again = renewedCookie(req)
  if (again && !res.headers.has('set-cookie')) res.headers.set('set-cookie', again)
  if (isPublic(new URL(req.url).pathname)) for (const [k, v] of Object.entries(PUBLIC_HEADERS)) res.headers.set(k, v)
  if (app) {
    res.headers.set('access-control-allow-origin', origin)
    res.headers.append('vary', 'Origin')
  }
  return res
}

async function route(req: Request, env: Env, now: number, ctx?: WaitUntil): Promise<Response> {
  const url = new URL(req.url)
  try {
    checkSameOrigin(req, url)
    let pathKnown = false
    for (const [method, path, handler] of ROUTES) {
      const m = path.exec(url.pathname)
      if (!m) continue
      pathKnown = true
      if (method === req.method || (method === 'GET' && req.method === 'HEAD')) return await handler(env, req, now, m.slice(1).map(decodePart), ctx)
    }
    throw pathKnown ? new HttpError(405, 'method', 'That isn’t allowed here.') : new HttpError(404, 'not-found', 'There is nothing here.')
  } catch (e) {
    return errorResponse(e)
  }
}
