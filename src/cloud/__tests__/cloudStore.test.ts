import 'fake-indexeddb/auto'
import { createStore } from 'idb-keyval'
import { describe, expect, it } from 'vitest'
import { softPasskey } from '../../../worker/test/authenticator'
import { ORIGIN, testServer } from '../../../worker/test/fakes'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { createLocalProjectStore } from '../../projects/localStore'
import { createMemoryProjectStore } from '../../projects/memoryStore'
import { EMPTY_NUMBERS, type ProjectMeta } from '../../projects/types'
import { ConflictError, createCloudApi } from '../api'
import { createCloudProjectStore, metaOf } from '../cloudStore'
import { decodeRecord, encodeForCloud, encodeRecord } from '../codec'
import { projectStoreContract } from './storeContract'

/** The Worker in-process (real SQL, a KV map), an account signed in, and the cloud store on it. */
async function signedInCloud() {
  const server = testServer()
  const api = createCloudApi({ fetch: server.fetch })
  const key = softPasskey(ORIGIN)
  const o = await api.signupOptions('Test Person')
  await api.signupVerify(o.challengeId, await key.create(o.options as never))
  return { server, api, key, store: createCloudProjectStore(api) }
}

/** A project's index entry as the app keeps one. */
const metaFor = (id: string, name: string, extra: Partial<ProjectMeta> = {}): ProjectMeta => ({ id, name, created: 1, updated: 1, revision: 1, archived: false, surveyFileName: null, thumbnail: null, numbers: EMPTY_NUMBERS, ...extra })
/** Records as sync puts them: each encoded, or null to remove it. */
const encoded = async (records: Record<string, unknown>) => Object.fromEntries(await Promise.all(Object.entries(records).map(async ([k, v]) => [k, v === null ? null : await encodeForCloud(v)])))
const survey = { fileName: 'plane.dxf', dxfText: '0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n', roles: { CONTOURS: 'contours' } }

let n = 0
projectStoreContract('the in-memory store', async () => {
  const clock = { t: 1_000_000 }
  return { store: createMemoryProjectStore(() => clock.t), tick: ms => (clock.t += ms) }
})

projectStoreContract('this browser’s store (IndexedDB)', async () => {
  const clock = { t: 1_000_000 }
  return { store: createLocalProjectStore({ db: createStore(`contract-${++n}`, 'projects'), now: () => clock.t }), tick: ms => (clock.t += ms) }
})

describe('putting a whole project in place (cloud sync’s download)', () => {
  it('writes it only while the project is at the revision expected', async () => {
    const local = createLocalProjectStore({ db: createStore(`whole-${++n}`, 'projects') })
    const p = await local.create({ name: 'Here', records: { plan: { v: 1 }, prefs: { a: 1 } } })
    const theirs = { ...p, name: 'From the cloud' }
    // Someone saved first: nothing changes.
    await local.save(p.id, { records: { plan: { v: 2 } } })
    expect(await local.putWhole(theirs, { plan: { v: 9 } }, p.revision)).toBeNull()
    expect((await local.read(p.id))?.plan).toEqual({ v: 2 })
    // At the right revision: exactly these records, and the revision moves on.
    const put = await local.putWhole(theirs, { plan: { v: 9 }, site: { s: 1 } }, 2)
    expect(put).toMatchObject({ name: 'From the cloud', revision: 3 })
    expect(await local.read(p.id)).toEqual({ plan: { v: 9 }, site: { s: 1 } })
    // A new one only while it isn't here.
    expect(await local.putWhole({ ...p, id: 'p_new' }, {}, null)).toMatchObject({ id: 'p_new', revision: 1 })
    expect(await local.putWhole({ ...p, id: 'p_new' }, {}, null)).toBeNull()
  })
})

describe('the record codec', () => {
  it('reads back what it writes, with JSON’s rules', () => {
    const value = { a: 1, b: [1, 'two', null, true], c: { d: 'é “x”' }, e: undefined, f: NaN, g: [undefined], h: new Date(0), '1': 'num key', '\u0001odd': 'escaped' }
    expect(decodeRecord(encodeRecord(value))).toEqual({ a: 1, b: [1, 'two', null, true], c: { d: 'é “x”' }, f: null, g: [null], h: '1970-01-01T00:00:00.000Z', '1': 'num key', '\u0001odd': 'escaped' })
    expect(decodeRecord(encodeRecord(null))).toBeNull()
    expect(decodeRecord(encodeRecord('text'))).toBe('text')
    expect(decodeRecord(encodeRecord({ '\u0001': 5 }))).toEqual({ '\u0001': 5 })
  })

  it('writes shared parts once, and shares them again on reading', () => {
    // An undo history: each step a new plan object that shares everything it didn't change.
    const base = garageFloor()
    const steps = Array.from({ length: 100 }, (_, i) => ({ ...base, name: `step ${i}` }))
    const history = { version: 1, past: steps, present: steps[99], future: [] }
    const text = encodeRecord(history)
    expect(text.length).toBeLessThan(JSON.stringify(history).length / 5)
    const back = decodeRecord(text) as typeof history
    expect(back).toEqual(JSON.parse(JSON.stringify(history)))
    expect(back.past[0].walls).toBe(back.past[50].walls)
    expect(back.past[0]).not.toBe(back.past[50])
    expect(back.present).toBe(back.past[99])
  })

  it('copes with a loop, and with a key named __proto__', () => {
    const a: Record<string, unknown> = { name: 'a' }
    a.self = a
    const back = decodeRecord(encodeRecord(a)) as Record<string, unknown>
    expect(back.self).toBe(back)
    const tricky = decodeRecord(encodeRecord(JSON.parse('{"__proto__": {"polluted": true}}'))) as Record<string, unknown>
    expect(Object.keys(tricky)).toEqual(['__proto__'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('refuses text that isn’t one of its records', () => {
    expect(() => decodeRecord('{"walls":[]}')).toThrow(/can read/)
    expect(() => decodeRecord('{"bhp":1,"v":{"\\u0001":3}}')).toThrow(/refers/)
  })
})

describe('the cloud store on the Worker', () => {
  it('puts a project and reads it back as it was, the revision moved on, only from the revision it saw', async () => {
    const { store } = await signedInCloud()
    // A record it knows nothing about comes back as it went, too.
    const site = { version: 1, features: [{ id: 't1', kind: 'tree', at: [1, 2] }], note: 'ünïcödé “quotes”' }
    const made = await store.put('p_one', 0, metaFor('p_one', 'First'), await encoded({ survey, plan: garageFloor(), site }))
    expect(made).toMatchObject({ id: 'p_one', revision: 1, deleted: false, meta: { name: 'First' } })
    expect(await store.remotes()).toEqual([made])
    expect(await store.remote('p_one')).toEqual(made)
    expect(await store.remote('p_missing')).toBeNull()
    expect(await store.fetch(made.records)).toEqual({ survey, plan: garageFloor(), site })
    // A record put as null goes; those not named stay.
    const next = await store.put('p_one', 1, { ...metaOf(made), name: 'First, renamed' }, await encoded({ survey: null }))
    expect(next).toMatchObject({ revision: 2, meta: { name: 'First, renamed' } })
    expect(await store.fetch(next.records)).toEqual({ plan: garageFloor(), site })
    // From a revision the server has moved past, or as new over one that's there: refused, and nothing changes.
    await expect(store.put('p_one', 1, metaOf(made), {})).rejects.toBeInstanceOf(ConflictError)
    await expect(store.put('p_one', 0, metaFor('p_one', 'Again'), {})).rejects.toBeInstanceOf(ConflictError)
    expect(await store.remote('p_one')).toEqual(next)
  })

  it('deletes only an archived project, at the revision it saw, leaving a tombstone', async () => {
    const { store } = await signedInCloud()
    const p = await store.put('p_d', 0, metaFor('p_d', 'Doomed'), await encoded({ plan: garageFloor() }))
    await expect(store.deleteAt('p_d', 1)).rejects.toMatchObject({ code: 'not-archived' })
    const archived = await store.put('p_d', 1, { ...metaOf(p), archived: true }, {})
    await expect(store.deleteAt('p_d', 1)).rejects.toBeInstanceOf(ConflictError)
    await store.deleteAt('p_d', archived.revision)
    expect(await store.remotes()).toEqual([{ id: 'p_d', revision: 3, deleted: true, records: {}, meta: { id: 'p_d', name: 'Doomed' } }])
  })

  it('keeps small records out of KV, and puts a large one there', async () => {
    const { server, store } = await signedInCloud()
    const p = await store.put('p_sizes', 0, metaFor('p_sizes', 'Sizes'), await encoded({ plan: garageFloor(), 'site-files': { version: 1, drawings: { d1: { image: 'data:image/png;base64,' + 'A'.repeat(700_000) } } } }))
    expect(server.env.BLOBS.writes).toBe(1)
    const back = await store.fetch({ 'site-files': p.records['site-files'] })
    expect((back['site-files'] as { drawings: { d1: { image: string } } }).drawings.d1.image).toHaveLength(700_000 + 22)
  })

  it('doesn’t upload a record the server already has', async () => {
    const { server, store } = await signedInCloud()
    const big = await encoded({ survey: { dxfText: 'x'.repeat(600_000) } })
    await store.put('p_a', 0, metaFor('p_a', 'A'), big)
    await store.put('p_b', 0, metaFor('p_b', 'B'), big)
    await store.put('p_a', 1, metaFor('p_a', 'A2'), big)
    expect(server.env.BLOBS.writes).toBe(1)
  })

  it('notices a record that arrives changed', async () => {
    const { server, store } = await signedInCloud()
    const p = await store.put('p_bad', 0, metaFor('p_bad', 'Bad'), await encoded({ survey: { dxfText: 'y'.repeat(600_000) } }))
    const [key] = server.env.BLOBS.map.keys()
    server.env.BLOBS.map.set(key, new TextEncoder().encode(new TextDecoder().decode(server.env.BLOBS.map.get(key)).replace('yyy', 'yyz')))
    await expect(store.fetch(p.records)).rejects.toThrow(/didn’t arrive whole/)
  })

  it('says nothing to the server but “are you there?” before signing in', async () => {
    const server = testServer()
    const seen: string[] = []
    const api = createCloudApi({
      fetch: (input, init) => {
        seen.push(`${init?.method ?? 'GET'} ${String(input)}`)
        return server.fetch(input, init)
      },
    })
    expect(await api.health()).toEqual({ signup: 'open', email: false, human: false })
    expect(await api.session()).toBeNull()
    expect(seen).toEqual(['GET /api/health', 'GET /api/session'])
  })

  it('tells an app with no API (GitHub Pages) that there is none', async () => {
    const pages = createCloudApi({ fetch: async () => new Response('<!doctype html><title>404</title>', { status: 404, headers: { 'content-type': 'text/html' } }) })
    expect(await pages.health()).toBeNull()
    const spa = createCloudApi({ fetch: async () => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }) })
    expect(await spa.health()).toBeNull()
    // Offline, it can't tell: the app carries on as it was last time.
    const offline = createCloudApi({ fetch: async () => Promise.reject(new TypeError('Failed to fetch')) })
    await expect(offline.health()).rejects.toThrow(/Offline/)
  })
})

describe('steady drawing', () => {
  // The pre-publish audit's simulation: one edit then one save, over and over. A 70-wall plan is
  // about 17 KB and its undo history 160 KB. When the copies each save replaced were kept for an
  // hour, this filled the account's 50 MB in under half an hour and it never saved again.
  it('keeps saving through an hour of an edit every five seconds, and never fills the account', async () => {
    const { server, store } = await signedInCloud()
    const m = metaFor('p_draw', 'House')
    await store.put('p_draw', 0, m, await encoded({ survey: 's'.repeat(1.5 * 1024 * 1024) }))
    const pad = { plan: 'p'.repeat(17_000), history: 'h'.repeat(160_000) }
    const stored = server.env.DB.sqlite.prepare('SELECT SUM(size) AS n FROM blobs')
    let peak = 0
    for (let i = 1; i <= 720; i++) {
      server.clock.now += 5000
      const r = await store.put('p_draw', i, m, await encoded({ plan: [i, pad.plan], history: [i, pad.history] }))
      expect(r.revision).toBe(i + 1)
      peak = Math.max(peak, (stored.get() as { n: number }).n)
    }
    expect(peak).toBeLessThan(15 * 1024 * 1024)
    // The project is whole: every record it names reads back.
    expect(await store.fetch((await store.remote('p_draw'))!.records)).toMatchObject({ plan: [720, pad.plan], history: [720, pad.history] })
  }, 120_000)
})
