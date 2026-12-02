// Options of the open project: which are there, which is open, and what a person can do with
// them. The record is loaded with each project (registerRecordKind), like the other features'.

import { create } from 'zustand'
import { useCosts } from '../costs/store'
import type { Plan } from '../plan/model'
import { flushHistory } from '../projects/undoHistory'
import { registerRecordKind, swapPlan } from '../projects/session'
import { forgetFileStep } from '../safety/fileUndo'
import { showToast } from '../safety/store'
import { undoTarget } from '../shell/undoTarget'
import { useSiteStore } from '../site/store'
import {
  copiedFrom,
  freeOptionName,
  MAX_NAME,
  MAX_OPTIONS,
  newOptionId,
  normalizeOptions,
  OPTIONS_KIND,
  singleOption,
  switchedTo,
  type OptionItem,
  type OptionsRecord,
} from './model'

interface OptionsState {
  /** The open project's options (one, "Option 1", for a project that has never had more). */
  rec: OptionsRecord
  /** An option change is being saved; the buttons wait. */
  busy: boolean
}

export const useOptions = create<OptionsState>(() => ({ rec: singleOption(), busy: false }))

const set = useOptions.setState
const get = useOptions.getState

const saveRecord = registerRecordKind<OptionsRecord>(OPTIONS_KIND, value => set({ rec: normalizeOptions(value) ?? singleOption() }))

/** Whether the project has ever had a second option (the Options tab says so in its first words). */
export const hasSeveral = (rec: OptionsRecord) => rec.items.length > 1

async function busy<T>(fn: () => Promise<T>): Promise<T | undefined> {
  if (get().busy) return undefined
  set({ busy: true })
  try {
    return await fn()
  } finally {
    set({ busy: false })
  }
}

/** Whether Undo or Redo has anything to take, anywhere in the project. */
const anyUndo = () => undoTarget('undo').kind !== null || undoTarget('redo').kind !== null

/**
 * Undo starts afresh in the option just opened, everywhere. The plan's steps went with the plan
 * it swapped out (session.swapPlan); the site features' and the Estimate's are the project's, not
 * an option's, but an Undo there right after a switch took back a change made long before in the
 * option left ("Undo: change rate"), and they were never saved past a switch anyway. When there
 * was something to undo, a line says it's gone.
 */
function undoAfresh(had: boolean, text: string) {
  useSiteStore.setState({ past: [], future: [] })
  useCosts.setState({ past: [], future: [] })
  forgetFileStep()
  if (had) showToast({ text: `${text} Undo starts afresh here: what was done before the switch can’t be undone now.` })
}

/** Open another option: the plan in the editor is filed under the one open now. Undo starts afresh. */
export function openOption(id: string): Promise<void | undefined> {
  return busy(async () => {
    if (id === get().rec.current) return
    const had = anyUndo()
    await flushHistory()
    let next = get().rec
    await swapPlan(open => {
      const s = switchedTo(next, id, open)
      next = s.rec
      return { records: { [OPTIONS_KIND]: s.rec }, plan: s.plan }
    })
    set({ rec: next })
    undoAfresh(had, `Opened “${next.items.find(i => i.id === id)?.name ?? 'the option'}”.`)
  })
}

/** Keep a copy of the design as it is now, as a new option, and open it to try something. The first stays as it was. */
export function copyOption(name?: string): Promise<string | undefined> {
  return busy(async () => {
    const rec0 = get().rec
    if (rec0.items.length >= MAX_OPTIONS) throw new Error(`A project can hold ${MAX_OPTIONS} options. Delete one to make room.`)
    const cur = rec0.items.find(i => i.id === rec0.current)
    const id = newOptionId()
    const label = freeOptionName(rec0.items, name?.trim() || `${cur?.name ?? 'Option'} copy`)
    const had = anyUndo()
    await flushHistory()
    let next = rec0
    await swapPlan(open => {
      next = copiedFrom(get().rec, structuredClone(open), id, label)
      return { records: { [OPTIONS_KIND]: next }, plan: structuredClone(open) }
    })
    set({ rec: next })
    undoAfresh(had, `Opened the copy, “${label}”.`)
    return id
  })
}

/** Rename an option. The open one's plan is untouched; only the list changes. */
export async function renameOption(id: string, name: string): Promise<void> {
  const rec = get().rec
  const clean = name.trim().slice(0, MAX_NAME)
  if (!clean) throw new Error('An option needs a name.')
  const items = rec.items.map(i => (i.id === id ? { ...i, name: freeOptionName(rec.items, clean, id) } : i))
  const next = { ...rec, items }
  set({ rec: next })
  await saveRecord(next)
}

/** What Undo for a deleted option needs: the option, and where it stood. */
export interface Removed {
  item: OptionItem
  index: number
  wasOpen: boolean
}

/**
 * Delete an option. Deleting the open one opens the next. Returns what Undo needs, or null when
 * it is the only one (a project always has one).
 */
export function removeOption(id: string): Promise<Removed | null | undefined> {
  return busy(async () => {
    const rec = get().rec
    const index = rec.items.findIndex(i => i.id === id)
    if (index < 0 || rec.items.length < 2) return null
    const wasOpen = id === rec.current
    if (!wasOpen) {
      // The open plan stays as it is; the option just leaves the list.
      const next = { ...rec, items: rec.items.filter(i => i.id !== id) }
      const item = rec.items[index]
      set({ rec: next })
      await saveRecord(next)
      return { item, index, wasOpen }
    }
    // The open one: its own plan is the editor's. Open its neighbour, then drop it.
    const to = rec.items[index === 0 ? 1 : index - 1].id
    await flushHistory()
    let item: OptionItem = rec.items[index]
    let next = rec
    await swapPlan(open => {
      item = { ...rec.items[index], plan: open }
      const s = switchedTo(rec, to, open)
      next = { ...s.rec, items: s.rec.items.filter(i => i.id !== id) }
      return { records: { [OPTIONS_KIND]: next }, plan: s.plan }
    })
    set({ rec: next })
    // Its own toast says it was deleted, with Undo to bring it back: no second line.
    undoAfresh(false, '')
    return { item, index, wasOpen }
  })
}

/** Put a deleted option back where it was (and open it again if it was the open one). */
export async function restoreOption(r: Removed): Promise<void> {
  const rec = get().rec
  if (rec.items.some(i => i.id === r.item.id) || !r.item.plan) return
  // A copy made since can have filled the project: the toast's Undo says so (it adds the full stop).
  if (rec.items.length >= MAX_OPTIONS) throw new Error(`A project can hold ${MAX_OPTIONS} options. Delete one to make room`)
  const items = [...rec.items]
  items.splice(Math.min(r.index, items.length), 0, { id: r.item.id, name: freeOptionName(items, r.item.name), plan: r.item.plan })
  const next = { ...rec, items }
  set({ rec: next })
  await saveRecord(next)
  if (r.wasOpen) await openOption(r.item.id)
}

/**
 * Add designs as options without opening any (Best spot's three spots, say): each keeps its own
 * plan, and the open one stays as it is. As many as there's room for; returns their ids.
 */
export async function addOptions(add: { name: string; plan: Plan }[]): Promise<string[]> {
  const rec = get().rec
  const room = Math.max(0, MAX_OPTIONS - rec.items.length)
  const items = [...rec.items]
  const ids: string[] = []
  for (const a of add.slice(0, room)) {
    const id = newOptionId()
    items.push({ id, name: freeOptionName(items, a.name), plan: structuredClone(a.plan) })
    ids.push(id)
  }
  if (!ids.length) return ids
  const next = { ...rec, items }
  set({ rec: next })
  await saveRecord(next)
  return ids
}

/** Take options added by addOptions out again (its Undo). The open one is never taken out this way. */
export async function dropOptions(ids: string[]): Promise<void> {
  const rec = get().rec
  const items = rec.items.filter(i => i.id === rec.current || !ids.includes(i.id))
  if (items.length === rec.items.length) return
  const next = { ...rec, items }
  set({ rec: next })
  await saveRecord(next)
}
