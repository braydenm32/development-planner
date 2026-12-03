// The changes made to features read from a DXF are kept by the feature's id (store.ts `edits`).
// Until December 2026 that id was the feature's number on its layer ('dxf:FENCE:1'), and every
// tree on a layer had the same one ('dxf:TREES:0'), so a change to one tree was made to them all,
// and a revised survey with one more fence moved each change to the next fence. Ids come from
// where each feature is now (fromDxf.ts): here, each project's changes saved under the old ids
// move to the new ones, once, and the changes a new survey would keep are counted.

import { parseDxf, parseDxfOnce } from '../lib/dxf'
import type { LayerRole } from '../lib/survey'
import { featuresFromDxf, type OldIds } from './fromDxf'
import type { FeatureEdit, SiteData } from './store'

/** A DXF and its layers' roles, as the project has them. `name`: the second DXF's file name, for the note. */
export interface DxfSource {
  text: string
  roles: Record<string, LayerRole>
  name?: string
}

/** An old id: `dxf:FENCE:1`, `dxf2:TREES:0`. A new one never ends in `:<digits>`. */
const OLD_ID = /^dxf2?:.*:\d+$/

/**
 * What one old record on a tree layer was for: every tree on it took it. Remove, sizes and
 * hidden were shown on them all, so each keeps them; a move or a name was made on the tree the
 * panel showed, always the first, so only it keeps those.
 */
const EVERY_TREE = ['remove', 'trunk', 'canopy', 'height', 'hidden'] as const

/** A tree layer whose trees all took one record, for the note. `file`: on the second DXF. */
export interface SharedTrees {
  layer: string
  trees: number
  file?: string
}

function oldIdsOf(src: DxfSource | null, prefix: 'dxf' | 'dxf2'): OldIds {
  const ids: OldIds = new Map()
  if (!src?.text) return ids
  try {
    // The survey's own text is read once for the whole app; the second DXF's isn't kept.
    featuresFromDxf(prefix === 'dxf' ? parseDxfOnce(src.text) : parseDxf(src.text), src.roles ?? {}, prefix, ids)
  } catch {
    // Unreadable: nothing to match.
  }
  return ids
}

/**
 * The project's site data with its changes under old ids moved to the new ones, given its survey
 * (`main`) and second DXF (`extra`) as they read now; null when there's nothing to move, or it
 * was done before (`dxfIds`). A change under an old id that names nothing now (a layer read as
 * something else, or no longer there) stays as it is, so nothing is lost; once moved, it's left
 * alone. `trees`: the tree layers whose trees all took one record, for the note.
 */
export function moveOldDxfEdits(data: SiteData, main: DxfSource | null, extra: DxfSource | null): { data: SiteData; trees: SharedTrees[] } | null {
  if (data.dxfIds) return null
  const keys = Object.keys(data.edits)
  if (!keys.some(k => OLD_ID.test(k))) return null
  const old = new Map([...oldIdsOf(main, 'dxf'), ...oldIdsOf(extra, 'dxf2')])
  const edits: Record<string, FeatureEdit> = {}
  for (const k of keys) if (!old.has(k)) edits[k] = data.edits[k]
  // A change already under the new id (made in this app, then an older copy of the app saved over
  // it under the old id) was made to the right feature: it wins.
  const put = (id: string, e: FeatureEdit) => {
    edits[id] = { ...e, ...edits[id] }
  }
  const trees: SharedTrees[] = []
  for (const k of keys) {
    const was = old.get(k)
    if (!was) continue
    const e = data.edits[k]
    const [first, ...rest] = was.ids
    put(first, e)
    if (!was.tree || !rest.length) continue
    const shared: FeatureEdit = {}
    for (const f of EVERY_TREE) if (e[f] !== undefined) Object.assign(shared, { [f]: e[f] })
    if (Object.keys(shared).length) for (const id of rest) put(id, shared)
    trees.push({ layer: was.layer, trees: was.ids.length, ...(k.startsWith('dxf2:') && extra?.name ? { file: extra.name } : {}) })
  }
  return { data: { ...data, edits, dxfIds: 2 }, trees }
}

/** The one note for the tree layers whose trees all took one record; null when there are none. */
export function sharedTreesNote(list: SharedTrees[]): string | null {
  if (!list.length) return null
  const where = (t: SharedTrees) => (t.file ? `${t.layer} in ${t.file}` : t.layer)
  const check = 'Check each tree’s trunk size and removal mark.'
  if (list.length === 1) return `Changes to trees on layer ${where(list[0])} were applied to all ${list[0].trees} trees because of an error, now fixed. ${check}`
  const names = list.map(t => `${where(t)} (${t.trees} trees)`)
  return `Changes to trees on layers ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} were applied to every tree on the layer because of an error, now fixed. ${check}`
}

const surveyIds = (src: DxfSource | null): Set<string> => {
  if (!src?.text) return new Set()
  try {
    return new Set(featuresFromDxf(parseDxfOnce(src.text), src.roles ?? {}, 'dxf').map(f => f.id))
  } catch {
    return new Set()
  }
}

/**
 * The changes made to the survey's own DXF features, with another survey in its place: `kept`
 * where the new file has a feature with the same id (one the surveyor left where it was), `lost`
 * where one showed before and nothing in the new file matches it. Those stay in the data,
 * unshown, should a later survey have the feature again.
 */
export function surveyEditsWith(edits: Record<string, FeatureEdit>, before: DxfSource | null, after: DxfSource | null): { kept: number; lost: number } {
  const mine = Object.keys(edits).filter(k => k.startsWith('dxf:'))
  if (!mine.length) return { kept: 0, lost: 0 }
  const was = surveyIds(before)
  const now = surveyIds(after)
  let kept = 0
  let lost = 0
  for (const k of mine) {
    if (now.has(k)) kept++
    else if (was.has(k)) lost++
  }
  return { kept, lost }
}
