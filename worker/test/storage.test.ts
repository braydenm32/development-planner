// What the cloud keeps, and lets go of: a save's old copies never fill the account and stop its
// saving, a project deleted for good takes its records with it at once, and nothing a project
// (or a save on its way) uses is ever let go. An hour of steady drawing, through the app's own
// cloud store, is in src/cloud/__tests__/cloudStore.test.ts.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { CSRF_HEADER } from '../src/api'
import worker from '../src/index'
import { GRACE_MS, INLINE_MAX, REPLACED_MS, type RecordRef } from '../src/projects'
import { post, type TestServer } from './fakes'
import { DAY, hashOf, linkBlob, meta, openLink, person, rowsOf, server, type Person } from './people'

const MB = 1024 * 1024
const stored = (s: TestServer) => (s.env.DB.sqlite.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM blobs').get() as { n: number }).n
const hashes = (s: TestServer) => (s.env.DB.sqlite.prepare('SELECT hash FROM blobs').all() as { hash: string }[]).map(r => r.hash).sort()
const save = (p: Person, id: string, base: number, records: Record<string, RecordRef | null>, extra = {}) => p.fetch(`/api/projects/${id}/commit`, post({ base, meta: meta('House', extra), records }))
const del = (p: Person, id: string, base: number) => p.fetch(`/api/projects/${id}?base=${base}`, { method: 'DELETE', headers: { [CSRF_HEADER]: '1' } })
const put = (p: Person, text: string) => p.fetch(`/api/blobs/${hashOf(text)}/0?parts=1&size=${text.length}`, { method: 'PUT', headers: { [CSRF_HEADER]: '1' }, body: text })
const text = (letter: string, size: number) => JSON.stringify(letter.repeat(size - 2))

afterEach(() => void vi.useRealTimers())

describe('old copies and the account’s quota', () => {
  it('starts saving again in an account that old copies had already filled', async () => {
    const s = server({ QUOTA_MB: '2' })
    const ana = await person(s, 'Ana')
    await ana.save('p_home', 'House', { plan: await ana.upload('"plan"') })
    // Copies replaced before this was fixed: in the way, with nothing to say they were replaced.
    const add = s.env.DB.sqlite.prepare("INSERT INTO blobs (user_id, hash, size, parts, got, inline, used) VALUES (?, ?, ?, 1, 1, 'x', ?)")
    for (let i = 0; i < 200; i++) add.run(ana.id, `old${i}`, 10_480, s.clock.now)
    const next = text('n', 100_000)
    // For an hour one of them could belong to a save on its way, so they stay.
    expect((await put(ana, next)).status).toBe(413)
    s.clock.now += GRACE_MS + 1000
    expect((await put(ana, next)).status).toBe(200)
    expect((await save(ana, 'p_home', 1, { plan: { hash: hashOf(next), size: next.length, parts: 1 } })).status).toBe(200)
  })

  it('makes room from replaced copies at once when the quota is close, and refuses only what truly doesn’t fit', async () => {
    const s = server({ QUOTA_MB: '1' })
    const ana = await person(s, 'Ana')
    await ana.save('p_home', 'House', { plan: await ana.upload(text('0', 400_000)) })
    for (let i = 1; i < 6; i++) expect((await save(ana, 'p_home', i, { plan: await ana.upload(text(String(i), 400_000)) })).status).toBe(200)
    // The account sheet counts what the projects use, not the copy just replaced.
    const { storage } = await (await ana.fetch('/api/account')).json()
    expect(storage.used).toBeGreaterThan(400_000)
    expect(storage.used).toBeLessThan(402_000)
    // Room for one more of that size beside it (the replaced copy goes), but not for two: those are not old copies.
    const waiting = await ana.upload(text('a', 400_000))
    const over = await put(ana, text('b', 400_000))
    expect(over.status).toBe(413)
    expect((await over.json()).error).toBe('quota')
    expect(hashes(s)).toEqual([hashOf(text('5', 400_000)), waiting.hash].sort())
    expect(stored(s)).toBeLessThan(MB)
  })

  it('makes room for a project’s summary too', async () => {
    const s = server({ QUOTA_MB: '1' })
    const ana = await person(s, 'Ana')
    await ana.save('p_home', 'House', { plan: await ana.upload(text('0', 500_000)) })
    expect((await save(ana, 'p_home', 1, { plan: await ana.upload(text('1', 500_000)) })).status).toBe(200)
    expect((await save(ana, 'p_two', 0, {}, { thumbnail: 'x'.repeat(60_000) })).status).toBe(200)
    expect(hashes(s)).toEqual([hashOf(text('1', 500_000))])
  })

  it('keeps a replaced copy for a few minutes, so another device part way through opening it can finish', async () => {
    const s = server()
    const ana = await person(s, 'Ana')
    const first = await ana.upload('"first"')
    await ana.save('p_home', 'House', { plan: first })
    expect((await save(ana, 'p_home', 1, { plan: await ana.upload('"second"') })).status).toBe(200)
    expect((await ana.fetch(`/api/blobs/${first.hash}/0`)).status).toBe(200)
    s.clock.now += REPLACED_MS + 1000
    expect((await save(ana, 'p_home', 2, {})).status).toBe(200)
    expect((await ana.fetch(`/api/blobs/${first.hash}/0`)).status).toBe(404)
  })

  it('keeps a copy that comes back into use, by undo or in another project', async () => {
    const s = server()
    const ana = await person(s, 'Ana')
    const first = await ana.upload('"first"')
    const second = await ana.upload('"second"')
    await ana.save('p_home', 'House', { plan: first })
    await ana.save('p_copy', 'Copy', { plan: second })
    expect((await save(ana, 'p_home', 1, { plan: second })).status).toBe(200)
    // Undo: the first plan again, named straight away.
    expect((await save(ana, 'p_home', 2, { plan: first })).status).toBe(200)
    s.clock.now += GRACE_MS + 1000
    expect((await save(ana, 'p_home', 3, {})).status).toBe(200)
    expect(hashes(s)).toEqual([first.hash, second.hash].sort())
    expect(s.env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM blobs WHERE used < 0').get()).toEqual({ n: 0 })
  })

  it('replaces 40 records in one save, the most it takes, and lets the old ones go when room is needed', async () => {
    const s = server({ QUOTA_MB: '1' })
    const ana = await person(s, 'Ana')
    const forty = async (letter: string) => Object.fromEntries(await Promise.all(Array.from({ length: 40 }, async (_, i) => [`kind-${i}`, await ana.upload(text(letter, 10_000 + i))] as const)))
    await ana.save('p_home', 'House', await forty('a'))
    for (const [i, letter] of ['b', 'c', 'd'].entries()) expect((await save(ana, 'p_home', i + 1, await forty(letter))).status).toBe(200)
    const { records } = (await (await ana.fetch('/api/projects/p_home')).json()).project as { records: Record<string, RecordRef> }
    expect(records).toEqual(await forty('d'))
    for (const r of Object.values(records)) expect((await ana.fetch(`/api/blobs/${r.hash}/0`)).status).toBe(200)
  })

  it('never saves a project that names a record let go between the check and the save', async () => {
    const s = server()
    const ana = await person(s, 'Ana')
    const first = await ana.upload('"first"')
    await ana.save('p_home', 'House', { plan: first })
    const next = await ana.upload('"next"')
    const db = s.env.DB
    const batch = db.batch
    db.batch = async statements => {
      db.batch = batch
      db.sqlite.prepare('DELETE FROM blobs WHERE hash = ?').run(next.hash)
      return batch(statements)
    }
    const res = await save(ana, 'p_home', 1, { plan: next })
    expect(res.status).toBe(422)
    expect((await res.json()).missing).toEqual([next.hash])
    expect((await (await ana.fetch('/api/projects/p_home')).json()).project).toMatchObject({ revision: 1, records: { plan: first } })
  })
})

describe('deleting a project for good', () => {
  it('takes its survey, plan and old copies out of the cloud at once', async () => {
    const s = server()
    const ana = await person(s, 'Ana')
    const ben = await person(s, 'Ben')
    await ben.save('p_ben', 'Ben’s', { plan: await ben.upload('"plan"') })
    const before = rowsOf(s, ben.id)
    const survey = await ana.upload(text('s', INLINE_MAX + 100))
    const old = await ana.upload('"old plan"')
    const plan = await ana.upload('"plan"')
    await ana.save('p_home', 'House', { survey, plan: old })
    const { token } = await ana.share('p_home')
    expect((await save(ana, 'p_home', 1, { plan }, { archived: true })).status).toBe(200)
    expect((await linkBlob(s, token, plan.hash)).status).toBe(200)
    expect((await del(ana, 'p_home', 2)).status).toBe(200)
    expect(rowsOf(s, ana.id)).toMatchObject({ blobs: [], project_records: [], kv: [] })
    for (const r of [survey, plan, old]) expect((await ana.fetch(`/api/blobs/${r.hash}/0`)).status).toBe(404)
    expect((await openLink(s, token)).status).toBe(404)
    expect(rowsOf(s, ben.id)).toEqual(before)
  })

  it('leaves what another project uses, and an upload whose save is on its way', async () => {
    const s = server()
    const ana = await person(s, 'Ana')
    const survey = await ana.upload(text('s', INLINE_MAX + 100))
    const plan = await ana.upload('"plan"')
    await ana.save('p_home', 'House', { survey, plan })
    await ana.save('p_copy', 'Copy', { survey })
    expect((await save(ana, 'p_home', 1, {}, { archived: true })).status).toBe(200)
    const waiting = await ana.upload('"waiting"')
    expect((await del(ana, 'p_home', 2)).status).toBe(200)
    expect(hashes(s)).toEqual([survey.hash, waiting.hash].sort())
    expect((await ana.fetch(`/api/blobs/${survey.hash}/0`)).status).toBe(200)
    expect((await save(ana, 'p_copy', 1, { plan: waiting })).status).toBe(200)
  })

  it('keeps track of a record KV failed to delete, so the next save or delete takes it', async () => {
    const s = server()
    const ana = await person(s, 'Ana')
    const survey = await ana.upload(text('s', INLINE_MAX + 100))
    await ana.save('p_home', 'House', { survey })
    expect((await save(ana, 'p_home', 1, {}, { archived: true })).status).toBe(200)
    const kvDelete = s.env.BLOBS.delete
    s.env.BLOBS.delete = async () => {
      throw new Error('KV DELETE failed: 429 Too Many Requests')
    }
    // The project is gone either way, so the app is told so.
    expect((await del(ana, 'p_home', 2)).status).toBe(200)
    expect(hashes(s)).toEqual([survey.hash])
    s.env.BLOBS.delete = kvDelete
    await ana.save('p_other', 'Other', {})
    expect(hashes(s)).toEqual([])
    expect(s.env.BLOBS.map.size).toBe(0)
  })
})

describe('the hourly clean-up', () => {
  it('clears rate-limit counters (which can hold an IP address) after a day, and sessions and challenges that ran out', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const s = server()
    const ana = await person(s, 'Ana')
    await ana.fetch('/api/auth/login/options', post({}))
    const count = (table: string) => (s.env.DB.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
    const run = async () => {
      vi.setSystemTime(s.clock.now)
      const waits: Promise<unknown>[] = []
      await worker.scheduled({}, s.env, { waitUntil: p => void waits.push(p) })
      await Promise.all(waits)
    }
    await run()
    expect([count('rate_limits') > 0, count('sessions'), count('challenges')]).toEqual([true, 1, 1])
    s.clock.now += 2 * DAY
    await run()
    expect([count('rate_limits'), count('sessions'), count('challenges')]).toEqual([0, 1, 0])
    s.clock.now += 40 * DAY
    await run()
    expect(count('sessions')).toBe(0)
    expect(rowsOf(s, ana.id).users).toHaveLength(1)
  })
})
