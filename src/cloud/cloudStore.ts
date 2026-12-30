// Projects in the cloud, for cloud sync (./sync.ts), which copies them to and from this browser's
// store (src/projects): what the server has (remotes, remote), records downloaded and checked
// (fetch), and `put` and `deleteAt`, which change a project only if the server is still at the
// revision this device last saw, and otherwise throw ConflictError with what the server has.

import type { ProjectMeta, ProjectRecords } from '../projects/types'
import { ConflictError, CloudError, PART_SIZE, partsFor, type CloudApi, type RecordRef, type RemoteProject } from './api'
import { decodeRecord, sha256Hex, type Encoded } from './codec'

export interface CloudProjectStore {
  api: CloudApi
  /** Everything the server has for this account, deleted projects (tombstones) included. */
  remotes(): Promise<RemoteProject[]>
  remote(id: string): Promise<RemoteProject | null>
  /**
   * Upload the records the server doesn't have yet, then commit `meta` and the record changes
   * (null removes one; records not named stay as they are) if the server is still at `base`
   * (0: the project is new there). Throws ConflictError otherwise, and nothing changes.
   */
  put(id: string, base: number, meta: ProjectMeta, records: Record<string, Encoded | null>): Promise<RemoteProject>
  /** Download records, each checked against its hash. */
  fetch(refs: Record<string, RecordRef>): Promise<ProjectRecords>
  /** Delete for good, if the server is still at `base`. */
  deleteAt(id: string, base: number): Promise<void>
}

const ref = (e: Encoded): RecordRef => ({ hash: e.hash, size: e.bytes.byteLength, parts: partsFor(e.bytes.byteLength) })

/** The index entry as the app knows it: the server's revision, its id. */
export const metaOf = (r: RemoteProject): ProjectMeta => ({ ...r.meta, id: r.id, revision: r.revision })

/**
 * Download records part by part, each checked against its hash and size (its size alone when the
 * cloud took the survey file's name out on the way, for a share link), and decode them. A
 * shared project (src/share-links) reads its records this way too, through its own `getPart`.
 */
export async function readRecords(refs: Record<string, RecordRef>, getPart: (hash: string, part: number) => Promise<Uint8Array>): Promise<ProjectRecords> {
  const out: ProjectRecords = {}
  for (const [kind, r] of Object.entries(refs)) {
    const chunks: Uint8Array[] = []
    for (let p = 0; p < r.parts; p++) chunks.push(await getPart(r.hash, p))
    const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0))
    let at = 0
    for (const c of chunks) {
      bytes.set(c, at)
      at += c.byteLength
    }
    if (bytes.byteLength !== r.size || (!r.unnamed && (await sha256Hex(bytes)) !== r.hash)) throw new Error(`The cloud copy of this project’s ${kind} didn’t arrive whole. Try again.`)
    out[kind] = decodeRecord(new TextDecoder().decode(bytes))
  }
  return out
}

export function createCloudProjectStore(api: CloudApi): CloudProjectStore {
  async function upload(records: Record<string, Encoded | null>) {
    const list = Object.values(records).filter((e): e is Encoded => !!e)
    const byHash = new Map(list.map(e => [e.hash, e]))
    const hashes = [...byHash.keys()]
    const missing: string[] = []
    for (let i = 0; i < hashes.length; i += 64) missing.push(...(await api.missing(hashes.slice(i, i + 64))))
    for (const h of missing) {
      const e = byHash.get(h)!
      const size = e.bytes.byteLength
      for (let part = 0; part < partsFor(size); ) {
        try {
          const r = await api.putPart(h, part, size, e.bytes.slice(part * PART_SIZE, (part + 1) * PART_SIZE))
          part = r.complete ? partsFor(size) : r.next
        } catch (err) {
          // Parts go in order; the server says where to carry on (after a dropped connection, say).
          if (err instanceof ConflictError && typeof err.body.next === 'number') part = err.body.next
          else throw err
        }
      }
    }
  }

  async function put(id: string, base: number, meta: ProjectMeta, records: Record<string, Encoded | null>): Promise<RemoteProject> {
    const refs = Object.fromEntries(Object.entries(records).map(([k, e]) => [k, e ? ref(e) : null]))
    await upload(records)
    try {
      return await api.commit(id, { base, meta, records: refs })
    } catch (e) {
      // A blob was tidied away between the check and the commit: send it again, once.
      if (!(e instanceof CloudError && e.code === 'missing-blobs')) throw e
      await upload(records)
      return api.commit(id, { base, meta, records: refs })
    }
  }

  const fetchRecords = (refs: Record<string, RecordRef>) => readRecords(refs, (hash, part) => api.getPart(hash, part))

  const store: CloudProjectStore = {
    api,
    remotes: () => api.projects(),
    remote: id => api.project(id),
    put,
    fetch: fetchRecords,
    async deleteAt(id, base) {
      await api.remove(id, base)
    },
  }
  return store
}
