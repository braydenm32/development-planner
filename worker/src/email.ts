// Sending the 6-digit codes, through Resend's HTTP API (https://resend.com/docs/api-reference), and
// the one other email: to an address that has just stopped being an account's. Plain text with a
// simple HTML copy, and no links, so they can't be mistaken for (or turned into) a phishing link.
// Without RESEND_API_KEY email sign-in is off.

import type { Env } from './env'

export const RESEND_URL = 'https://api.resend.com/emails'
export const EMAIL_FROM_DEFAULT = 'Contour & Gable <sign-in@contourandgable.com>'

/** verify: an address being added. signin: signing in. confirm: signed in, checking it's still the owner (./fresh.ts). */
export type CodePurpose = 'verify' | 'signin' | 'confirm'

const WHAT_FOR: Record<CodePurpose, string> = {
  signin: 'Type it into Contour & Gable to sign in.',
  verify: 'Type it into Contour & Gable to add this email to your account.',
  confirm: 'Type it into Contour & Gable to show it’s you, before a change to your account.',
}

/** Whether this Worker can send codes (and so whether the app offers email at all). */
export const emailOn = (env: Env) => !!env.RESEND_API_KEY?.trim()

/** The email for a code: its subject, plain text and HTML. Nothing in it comes from what someone typed. */
function codeEmail(code: string, purpose: CodePurpose) {
  const what = WHAT_FOR[purpose]
  const after = 'It works for 10 minutes. If you didn’t ask for it, you can ignore this email.'
  const text = [`Your Contour & Gable code is ${code}`, '', what, '', after, ''].join('\n')
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.5;color:#16181b">',
    '<p>Your Contour &amp; Gable code is</p>',
    `<p style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:28px;letter-spacing:4px;font-weight:600;margin:8px 0 16px">${code}</p>`,
    `<p>${esc(what)}</p>`,
    `<p style="color:#6b7077">${esc(after)}</p>`,
    '</div>',
  ].join('')
  return { subject: `${code} is your Contour & Gable code`, text, html }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Why an email didn't go: Resend refused the address itself, or something else. */
export class SendError extends Error {
  badAddress: boolean
  constructor(status: number) {
    // Only the status: the reply can repeat the address, and nothing here should log it or the code.
    super(`Resend refused the email (${status}).`)
    this.name = 'SendError'
    this.badAddress = status === 422
  }
}

/** Send a code. Throws SendError if Resend says no, or the fetch's own error if it can't be reached. */
export async function sendCode(env: Env, to: string, code: string, purpose: CodePurpose): Promise<void> {
  await send(env, to, codeEmail(code, purpose))
}

/**
 * Tell an address it's no longer the account's: changed to another, or removed. It doesn't say
 * the new address, or whose account. Throws as sendCode does.
 */
export async function sendEmailGone(env: Env, to: string, how: 'changed' | 'removed'): Promise<void> {
  const what = how === 'changed' ? 'The email on your Contour & Gable account was changed to a different one.' : 'This email was removed from your Contour & Gable account.'
  const lines = [
    `${what} Sign-in codes no longer come to this address.`,
    'If that was you, there’s nothing to do.',
    'If it wasn’t, someone else may be in your account. Sign in with your passkey or your recovery code, open Cloud saves, choose Sign out everywhere else, and remove any passkey you don’t know. Then write to hello@contourandgable.com.',
  ]
  await send(env, to, {
    subject: how === 'changed' ? 'The email on your Contour & Gable account was changed' : 'Your email was removed from your Contour & Gable account',
    text: `${lines.join('\n\n')}\n`,
    html: `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.5;color:#16181b">${lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>`,
  })
}

async function send(env: Env, to: string, { subject, text, html }: { subject: string; text: string; html: string }): Promise<void> {
  const res = await fetch(RESEND_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY!.trim()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM?.trim() || EMAIL_FROM_DEFAULT, to: [to], subject, text, html }),
  })
  // What it says isn't needed (and could repeat the address): let it go unread.
  await res.body?.cancel().catch(() => {})
  if (!res.ok) throw new SendError(res.status)
}
