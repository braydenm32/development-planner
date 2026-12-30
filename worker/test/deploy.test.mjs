import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { chooseAccount, deployConfig } from '../deploy/prepare.mjs'

describe('the deploy’s preparation', () => {
  it('uses the account named, or the only one the token can see, and says what to do otherwise', () => {
    expect(chooseAccount('acc1', [{ id: 'acc1' }, { id: 'acc2' }])).toBe('acc1')
    expect(chooseAccount('acc1', [])).toBe('acc1')
    expect(chooseAccount('', [{ id: 'only' }])).toBe('only')
    expect(() => chooseAccount('', [])).toThrow(/CLOUDFLARE_ACCOUNT_ID/)
    expect(() => chooseAccount('', [{ id: 'a' }, { id: 'b' }])).toThrow(/2 Cloudflare accounts/)
    expect(() => chooseAccount('nope', [{ id: 'a' }])).toThrow(/can’t reach/)
  })

  it('fills in the real ids and the account, leaving the rest of wrangler.toml as it is', () => {
    const toml = readFileSync(new URL('../../wrangler.toml', import.meta.url), 'utf8')
    const out = deployConfig(toml, { accountId: 'acct-id', databaseId: 'db-uuid', kvId: 'kv-id' })
    expect(out).toMatch(/^account_id = "acct-id"$/m)
    expect(out).toMatch(/^database_id = "db-uuid"$/m)
    expect(out).toMatch(/\[\[kv_namespaces\]\]\nbinding = "BLOBS"\nid = "kv-id"/)
    expect(out.indexOf('account_id')).toBeLessThan(out.indexOf('['))
    expect(out).toContain('run_worker_first = ["/api/*"]')
    expect(out).toContain('migrations_dir = "worker/migrations"')
    // The hourly clean-up of deleted accounts, and the free plan's storage limit per person.
    expect(out).toMatch(/^\[triggers\]\ncrons = \["17 \* \* \* \*"\]$/m)
    expect(out).toMatch(/^QUOTA_MB = "50"$/m)
    expect(out).not.toMatch(/0{32}|00000000-0000/)
  })

  it('is served only at its own address, never workers.dev, and leaves the domain attached in Cloudflare alone', () => {
    const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
    const out = deployConfig(read('wrangler.toml'), { accountId: 'a', databaseId: 'd', kvId: 'k' })
    expect(out).toMatch(/^workers_dev = false$/m)
    expect(out).toMatch(/^preview_urls = false$/m)
    // A list of routes here would replace the domains attached in the dashboard.
    expect(out).not.toMatch(/^\s*(routes?\s*=|\[\[routes\]\])/m)
    // Nothing the app or its deploy uses is at a workers.dev address.
    for (const file of ['src/cloud/endpoint.ts', 'src-tauri/tauri.conf.json', 'public/_headers', 'worker/src/session.ts', 'worker/src/api.ts']) expect(read(file), file).not.toContain('workers.dev')
  })

  it('tells browsers to use https, for a day at first, for this address only', () => {
    const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')
    expect(headers).toMatch(/^\/\*\n(?: {2}.*\n)* {2}Strict-Transport-Security: max-age=86400\n/m)
    expect(headers.split('\n').filter(l => !l.startsWith('#')).join('\n')).not.toMatch(/preload|includeSubDomains/)
  })

  it('passes the invite codes and the Resend key to the Worker as secrets, without echoing either', () => {
    const yml = readFileSync(new URL('../../.github/workflows/cloudflare.yml', import.meta.url), 'utf8')
    const step = yml.slice(yml.indexOf('- name: Deploy the Worker'), yml.indexOf('- name: Say where it is'))
    expect(step).toContain('INVITE: ${{ secrets.SIGNUP_INVITE_CODE }}')
    expect(step).toContain('RESEND: ${{ secrets.RESEND_API_KEY }}')
    expect(step).toContain('s.INVITE_CODE = e.INVITE')
    expect(step).toContain('s.RESEND_API_KEY = e.RESEND')
    expect(step).toContain('--secrets-file')
    expect(step).not.toMatch(/\becho\b|\bcat\b|set -x/)
  })

  it('builds the app with the Turnstile site key and hands the same key to the Worker', () => {
    const read = name => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8')
    const yml = read('cloudflare.yml')
    const build = yml.slice(yml.indexOf('- run: npx vite build'), yml.indexOf('- name: Find or make'))
    expect(build).toContain("VITE_TURNSTILE_SITE_KEY: ${{ vars.TURNSTILE_SITE_KEY || '0x4AAAAAAGZXkbX7XZsGo_fa' }}")
    const step = yml.slice(yml.indexOf('- name: Deploy the Worker'), yml.indexOf('- name: Say where it is'))
    expect(step).toContain("TURNSTILE_SITE_KEY: ${{ vars.TURNSTILE_SITE_KEY || '0x4AAAAAAGZXkbX7XZsGo_fa' }}")
    expect(step).toContain('--var "TURNSTILE_SITE_KEY:$TURNSTILE_SITE_KEY"')
    // The secret is never in a workflow: it's set in Cloudflare.
    expect(yml).not.toContain('TURNSTILE_SECRET }}')
    for (const name of ['deploy.yml', 'desktop.yml']) expect(read(name), name).toContain("VITE_TURNSTILE_SITE_KEY: ${{ vars.TURNSTILE_SITE_KEY || '0x4AAAAAAGZXkbX7XZsGo_fa' }}")
  })
})
