import { useEffect } from 'react'
import { create } from 'zustand'
import type { SavedProject, ViewSettings } from '../lib/storage'
import { normalizePlan, type Plan } from '../plan/model'
import { usePlan } from '../plan/store'
import { textEntry } from '../nav/keys'
import { newProjectLine, type PrintPrefs } from '../print/prefs'
import type { PrintSettings } from '../print/settings'
import { legacySource, migrateLegacy } from './legacy'
import { askToKeep, isKept, localFlags } from './keep'
import { createLocalProjectStore, type LocalProjectStore } from './localStore'
import { forgetProjectExtras } from './extras'
import { createMemoryProjectStore } from './memoryStore'
import { archiveProject, createFromProjectFile, deleteProject, duplicateProject, freeName, renameProject, restoreProject } from './ops'
import { mergeChanges, withWriteQueue, type QueuedProjectStore } from './queue'
import { projectNumbers, projectThumbnail, type SiteForSummary } from './summary'
import { NotArchivedError, StaleProjectError, type MetaPatch, type ProjectChange, type ProjectMeta, type ProjectRecords, type ProjectStore } from './types'

/** Per-project choices: the last view and the print settings, and where the new layout was left. */
export interface ProjectPrefs {
  view?: Partial<ViewSettings>
  print?: Partial<Omit<PrintPrefs, 'settings'>> & { settings?: Partial<PrintSettings> }
  /** The new layout's last area, tab, view and level, as its route hash (`#/design/plan?view=plan&level=…`). */
  place?: string
}

export interface OpenProject {
  id: string
  /** The survey record, as stored (null until a survey is imported). */
  survey: SavedProject | null
  /** The survey it replaced, kept so it can be put back (Replace survey). */
  previousSurvey?: SavedProject | null
  prefs: ProjectPrefs
}

/** The record that keeps the survey a Replace survey took the place of. */
const PREVIOUS_SURVEY = 'previous-survey'

export interface ProjectsState {
  /** Projects have been read (and any old single project moved in). */
  ready: boolean
  /** Every project, most recently edited first. */
  list: ProjectMeta[]
  currentId: string | null
  /** The current project's records, once read. */
  opened: OpenProject | null
  /** The last save failed; changes are kept and retried with the next one. */
  saveError: string | null
  /** This browser won't keep anything: projects live in memory until the tab closes. */
  memoryOnly: boolean
  /** The browser has agreed to keep what's saved even when space runs short (null: it hasn't said). */
  persisted: boolean | null
  /**
   * The open project was saved from another tab while changes here weren't saved yet. Nothing
   * more is saved from this tab until one version is chosen (`otherTab.useNewer` / `keepMine`).
   */
  conflict: { id: string; name: string } | null
}

const useProjectsStore = create<ProjectsState>(() => ({
  ready: false,
  list: [],
  currentId: null,
  opened: null,
  saveError: null,
  memoryOnly: false,
  persisted: null,
  conflict: null,
}))

/** The projects as they are now, outside React (after an await, say). */
export const projectsNow = () => useProjectsStore.getState()

let local: LocalProjectStore | null = null
/** `local`, as cloud sync sees it (see projectSync.local). */
let syncLocal: LocalProjectStore | null = null
// In memory until the browser's own store opens, and for good when it won't (memoryOnly).
let store: QueuedProjectStore = withWriteQueue(told(createMemoryProjectStore()))

// ---------------------------------------------------------------------------
// Which project this browser has open; per device, so it lives in localStorage.

const CURRENT_KEY = 'current-project-v1'

function readPointer(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY)
  } catch {
    return null
  }
}

function writePointer(id: string | null) {
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id)
    else localStorage.removeItem(CURRENT_KEY)
  } catch {
    // per-device convenience only
  }
}

// ---------------------------------------------------------------------------
// Saving.

const set = useProjectsStore.setState
const get = useProjectsStore.getState

function upsert(meta: ProjectMeta) {
  const list = get().list.filter(m => m.id !== meta.id)
  list.push(meta)
  list.sort((a, b) => b.updated - a.updated || b.created - a.created)
  set({ list })
}

async function refresh() {
  set({ list: (await store.list()).filter(m => !doomed.has(m.id)) })
}

const storageApi = () => (typeof navigator === 'undefined' ? undefined : navigator.storage)

/** Once something is saved, ask the browser to keep it (src/projects/keep.ts): once a page load. */
let keepAsked = false
function keepSaved() {
  if (keepAsked || !local) return
  keepAsked = true
  void askToKeep(storageApi(), localFlags).then(persisted => set({ persisted }))
}

async function save(id: string, change: ProjectChange): Promise<void> {
  try {
    upsert(await store.save(id, change))
    if (get().saveError && store.unsaved().length === 0) set({ saveError: null })
    keepSaved()
  } catch (e) {
    if (!get().list.some(m => m.id === id)) return // deleted meanwhile; nothing to keep
    if (e instanceof StaleProjectError) return // another tab saved since: `changedElsewhere` deals with it
    set({ saveError: (e as Error)?.message || 'The browser refused to save.' })
  }
}

// The plan autosaves 400 ms after it stops changing, to the project it belonged to when it changed.
let pendingPlan: { id: string; plan: Plan } | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let loading = false
let site: { id: string; site: SiteForSummary } | null = null

function summaryFor(id: string, plan: Plan | null): MetaPatch {
  const s = site?.id === id ? site.site : null
  const meta = get().list.find(m => m.id === id)
  const numbers = projectNumbers(s, plan)
  return {
    numbers: s ? numbers : { ...(meta?.numbers ?? numbers), floorArea: numbers.floorArea, ffl: numbers.ffl },
    ...(s ? { thumbnail: projectThumbnail(s, plan) } : {}),
  }
}

// Records that go in the same write as the plan: its undo history (./undoHistory.ts), so a
// reload straight after an Undo finds the two in step and Redo is still there.
let besidePlan: ((id: string) => Record<string, unknown> | null) | null = null

/** Write these records with each plan save (`fn` gives what is waiting for a project, or null). */
export function saveBesidePlan(fn: (id: string) => Record<string, unknown> | null) {
  besidePlan = fn
}

/** A waiting plan edit's save: the plan, the records beside it and the card's numbers. */
function planChange(job: { id: string; plan: Plan }): ProjectChange {
  const name = job.plan.name?.trim()
  return { records: { plan: job.plan, ...besidePlan?.(job.id) }, meta: { ...summaryFor(job.id, job.plan), ...(name ? { name } : {}) } }
}

/** Save the plan edit that is waiting, now. */
export function flushPlan(): Promise<void> {
  clearTimeout(timer)
  const job = pendingPlan
  pendingPlan = null
  return job ? save(job.id, planChange(job)) : Promise.resolve()
}

/** What a record kind has waiting to be saved, taken from its wait: the project it belongs to, and the value. */
export type Waiting<T> = { id: string; value: T } | null

/** Each record kind that waits before it saves: how to take what is waiting (see registerRecordKind). */
const waitingKinds = new Map<string, { take: () => Waiting<unknown>; touch: boolean }>()

/**
 * Every edit waiting, now: the plan's and each record kind's, taken from their waits and saved as
 * one write to each project. A page being left runs nothing after the event, and a second save to
 * a project would only start once the first had landed, so it would never be written.
 */
function saveAllWaiting() {
  const changes = new Map<string, ProjectChange>()
  const add = (id: string, change: ProjectChange) => {
    const was = changes.get(id)
    changes.set(id, was ? mergeChanges(was, change) : change)
  }
  clearTimeout(timer)
  const job = pendingPlan
  pendingPlan = null
  if (job) add(job.id, planChange(job))
  for (const [kind, k] of waitingKinds) {
    const w = k.take()
    if (w) add(w.id, { records: { [kind]: w.value }, ...(k.touch ? {} : { touch: false }) })
  }
  for (const [id, change] of changes) void save(id, change)
}

usePlan.subscribe((state, prev) => {
  if (loading || state.plan === prev.plan || !state.plan) return
  const { currentId, list } = get()
  if (!currentId) return
  // One name for the project: a plan without one takes the project's.
  const name = list.find(m => m.id === currentId)?.name
  if (!state.plan.name?.trim() && name) {
    usePlan.setState({ plan: { ...state.plan, name } })
    return
  }
  if (pendingPlan && pendingPlan.id !== currentId) void flushPlan()
  pendingPlan = { id: currentId, plan: state.plan }
  clearTimeout(timer)
  timer = setTimeout(() => void flushPlan(), 400)
})

/**
 * Leaving the page (closing or reloading it, or hiding its tab): a box being typed in keeps its
 * value first, as it would on losing focus (src/components/fields.tsx), so what was typed is
 * saved too; then every edit waiting goes now, without its wait, in one write: the plan, its undo
 * history, and each record kind's (the site features, the costs, the map). This is the only
 * listener that saves them as the page goes. Returns the box, so focus can go back to it when
 * the tab shows again.
 */
export function leavePage(active: Element | null = typeof document === 'undefined' ? null : document.activeElement): HTMLElement | null {
  const box = active && textEntry(active) ? (active as HTMLElement) : null
  box?.blur()
  saveAllWaiting()
  void store.flush()
  return box
}

if (typeof window !== 'undefined') {
  let typingIn: HTMLElement | null = null
  window.addEventListener('pagehide', () => {
    leavePage()
    void finishDelete()
  })
  // By pagehide a reload has already taken focus out of the box without the box hearing it, so
  // what was typed is kept a step earlier. Listened for only while typing: a beforeunload
  // listener can keep a page out of the browser's back/forward cache.
  const beforeLeaving = () => void leavePage()
  document.addEventListener('focusin', e => textEntry(e.target) && window.addEventListener('beforeunload', beforeLeaving))
  document.addEventListener('focusout', e => textEntry(e.target) && window.removeEventListener('beforeunload', beforeLeaving))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') typingIn = leavePage()
    // Back to the tab: back in the box, as the browser would have left it.
    else if (typingIn?.isConnected) typingIn.focus({ preventScroll: true })
    if (document.visibilityState !== 'hidden') typingIn = null
  })
}

/** Put a project's plan in the editor without counting it as an edit. */
function loadIntoEditor(blob: unknown, name: string) {
  const p = blob as Plan | undefined
  const plan = p && p.version === 1 && Array.isArray(p.walls) ? { ...normalizePlan(p), name } : null
  loading = true
  try {
    usePlan.getState().load(plan)
  } finally {
    loading = false
  }
}

// ---------------------------------------------------------------------------
// Records of a feature's own (see RecordKind in types.ts).

const kinds = new Map<string, (value: unknown) => void>()

function loadKinds(records: ProjectRecords | null) {
  for (const [kind, load] of kinds) load(records?.[kind])
}

/**
 * Keep a feature's own record with each project, beside the survey and the plan. `load` gets the
 * record each time a project opens (undefined for one without it, and when none is open); the
 * function returned saves a new value to the project open now. Duplicate, delete and the
 * revision come with it, since the store keeps every kind the same way.
 */
export function registerRecordKind<T>(
  kind: string,
  load: (value: T | undefined) => void,
  opts: {
    /** `touch: false` for a record of choices rather than content (tool defaults, say): saving it doesn't count as an edit. */
    touch?: boolean
    /**
     * For a kind that saves a moment after edits stop: take what is waiting (and stop its wait),
     * so leaving the page writes it in the one write with everything else. Called only then.
     */
    waiting?: () => Waiting<T>
  } = {},
): (value: T, id?: string) => Promise<void> {
  if (['survey', 'plan', 'prefs'].includes(kind)) throw new Error(`"${kind}" is the app's own record kind.`)
  kinds.set(kind, load as (value: unknown) => void)
  if (opts.waiting) waitingKinds.set(kind, { take: opts.waiting, touch: opts.touch !== false })
  const id = get().currentId
  if (id)
    void store.read(id, [kind]).then(
      r => get().currentId === id && load(r?.[kind] as T | undefined),
      () => {},
    )
  // `id` names the project the value belongs to, for a save that waited (debounced) while another opened.
  return (value, id) => {
    const to = id ?? get().currentId
    return to ? save(to, { records: { [kind]: value }, ...(opts.touch === false ? { touch: false } : {}) }) : Promise.resolve()
  }
}

// ---------------------------------------------------------------------------
// Start-up.

let booting: Promise<void> | null = null

async function boot() {
  try {
    const made = createLocalProjectStore()
    local = made
    syncLocal = {
      ...made,
      putWhole: async (meta, records, ifRevision) => {
        const w = await made.putWhole(meta, records, ifRevision)
        if (w && base?.id === w.id) base = { id: w.id, edits: w.edits ?? 0 }
        return w
      },
    }
    const queued = withWriteQueue(watched(local))
    await queued.list() // throws if IndexedDB is unavailable
    store = queued
    listenToOtherTabs()
  } catch {
    local = null
    syncLocal = null
    set({ memoryOnly: true })
  }
  if (local) {
    // What the save chip says about keeping it, before anything is saved this visit (asks nothing).
    void isKept(storageApi()).then(persisted => {
      if (!keepAsked) set({ persisted })
    })
    try {
      const migrated = await migrateLegacy(store, local, legacySource())
      if (migrated && !readPointer()) writePointer(migrated.projectId)
    } catch (e) {
      // The old survey and plan stay where they were, and the move is tried again next load.
      set({ saveError: `Your saved project couldn’t be moved into Projects yet (${(e as Error)?.message || 'storage error'}). It’s still saved; reload to try again.` })
    }
  }
  const list = (await store.list()).filter(m => !doomed.has(m.id))
  set({ list })
  const pointer = readPointer()
  const current = list.find(m => m.id === pointer && !m.archived)
  try {
    if (current) await openProject(current.id)
  } catch {
    // It can't be read: the Projects home shows instead, with every project still listed.
  }
  set({ ready: true })
}

// A share link's page shows someone else's project and must never open, tidy or save this
// browser's own projects (main.tsx holds the session there before anything renders).
let held = false

/** Keep this page out of this browser's projects: ensureProjects() starts nothing from now on. */
export function holdProjects(): void {
  held = true
}

export function ensureProjects(): Promise<void> {
  if (held) return Promise.resolve()
  booting ??= boot()
  return booting
}

// ---------------------------------------------------------------------------
// What the app and the Projects home can do.

async function openProject(id: string): Promise<void> {
  await flushPlan()
  // Cloud sync brings it up to date first, when it can (it gives up quickly offline).
  if (beforeOpen && !reloading) await beforeOpen(id).catch(() => {})
  let [meta, records] = await Promise.all([store.get(id), store.read(id)])
  // Another tab saving between the two reads would leave them out of step: read again.
  for (let tries = 0; tries < 3 && meta; tries++) {
    const again = await store.get(id)
    if (again?.revision === meta.revision) break
    ;[meta, records] = [again, await store.read(id)]
  }
  if (!meta || !records) throw new Error('That project is no longer here.')
  loadIntoEditor(records.plan, meta.name)
  upsert(meta)
  base = { id, edits: meta.edits ?? 0 }
  set({
    currentId: id,
    conflict: null,
    opened: {
      id,
      survey: (records.survey as SavedProject | undefined) ?? null,
      previousSurvey: (records[PREVIOUS_SURVEY] as SavedProject | undefined) ?? null,
      prefs: (records.prefs as ProjectPrefs | undefined) ?? {},
    },
  })
  loadKinds(records)
  writePointer(id)
}

/** Leave the current project (for example when it's archived): nothing is open afterwards. */
async function closeProject() {
  await flushPlan()
  loadIntoEditor(null, '')
  base = null
  set({ currentId: null, opened: null, conflict: null })
  loadKinds(null)
  writePointer(null)
}

/** A new project's own nozzle, stored from the start: one with none is from before new projects started at 0.4 mm (prefs.ts). */
function withNozzle(prefs: ProjectPrefs = {}): ProjectPrefs {
  return { ...prefs, print: { ...prefs.print, settings: { line: newProjectLine(), ...prefs.print?.settings } } }
}

/** A new project, opened straight away. Without a survey, the start screen asks for one. Named `name` when the file or address it starts from gives one, or My house / New house. */
async function createProject(given: ProjectRecords = {}, name0?: string | null): Promise<ProjectMeta> {
  const records = { ...given, prefs: withNozzle(given.prefs as ProjectPrefs | undefined) }
  const survey = records.survey as SavedProject | undefined
  const name = await freeName(store, name0?.trim() || (get().list.length ? 'New house' : 'My house'))
  const meta = await store.create({ name, records, meta: { surveyFileName: survey?.fileName ?? null } })
  keepSaved()
  await refresh()
  await openProject(meta.id)
  return meta
}

/** A project file (.json) becomes a new project, opened straight away; it never overwrites one. */
async function openProjectFile(text: string): Promise<ProjectMeta> {
  const meta = await createFromProjectFile(store, text)
  keepSaved()
  await refresh()
  await openProject(meta.id)
  return meta
}

export async function duplicate(id: string): Promise<ProjectMeta> {
  if (id === get().currentId) await flushPlan()
  const meta = await duplicateProject(store, id)
  await refresh()
  return meta
}

export async function rename(id: string, name: string): Promise<void> {
  upsert(await renameProject(store, id, name))
  const plan = usePlan.getState().plan
  // The open plan carries the same name (title blocks, file names); this saves it too.
  if (id === get().currentId && plan) usePlan.setState({ plan: { ...plan, name: name.trim() } })
}

async function archive(id: string): Promise<void> {
  if (id === get().currentId) await closeProject()
  upsert(await archiveProject(store, id))
}

async function restore(id: string): Promise<void> {
  upsert(await restoreProject(store, id))
}

async function deleteForGood(id: string): Promise<void> {
  doomed.delete(id)
  await deleteProject(store, id)
  set({ list: get().list.filter(m => m.id !== id) })
  // Its aerial photo, plan view, builder's plan name and place in the first-house guide, kept beside the project, go too.
  await forgetProjectExtras(id)
}

// Delete for good, with a moment to undo: the project leaves the list straight away, and is
// removed from storage only when that moment is over (or the page closes). Undo puts it back
// exactly as it was, since nothing was touched.
const doomed = new Map<string, ProjectMeta>()

/** Take an archived project off the list, to delete for good when `finishDelete` runs. Returns Undo. */
export function deleteSoon(id: string): () => void {
  const meta = get().list.find(m => m.id === id)
  if (!meta) throw new Error('That project is no longer here.')
  if (!meta.archived) throw new NotArchivedError()
  doomed.set(id, meta)
  set({ list: get().list.filter(m => m.id !== id) })
  return () => {
    if (!doomed.delete(id)) return
    upsert(meta)
  }
}

/** Delete for good the projects waiting on `deleteSoon` (one, or all). */
export async function finishDelete(id?: string): Promise<void> {
  for (const d of id ? [id] : [...doomed.keys()]) if (doomed.has(d)) await deleteForGood(d)
}

/**
 * Swap the plan in the editor for another, writing records beside it in the same save (an
 * option switch, src/options). `build` gets the plan open now, after any waiting edit has been
 * saved, and says what to write and which plan to open. The undo history is dropped: Undo never
 * reaches across to the plan that was open before. Throws if the save fails, leaving the editor as it was.
 */
export async function swapPlan(build: (open: Plan) => { records: Record<string, unknown>; plan: Plan }): Promise<void> {
  const id = get().currentId
  if (!id) return
  await flushPlan()
  const open = usePlan.getState().plan
  if (!open || get().currentId !== id) return
  const { records, plan } = build(open)
  const meta = await store.save(id, { records: { ...records, plan, history: null }, meta: summaryFor(id, plan) })
  upsert(meta)
  loadIntoEditor(plan, meta.name)
}

/** Records of any project, for the delete review and the project-file download. */
export const readProject = (id: string) => store.read(id)

/**
 * Replace the current project's survey (an import, or a layer role change). `previous`, when
 * given, is kept as the survey it replaced (null forgets it).
 */
function saveSurvey(survey: SavedProject, previous?: SavedProject | null): Promise<void> {
  const { opened } = get()
  if (!opened) return Promise.resolve()
  set({ opened: { ...opened, survey, ...(previous !== undefined ? { previousSurvey: previous } : {}) } })
  return save(opened.id, {
    records: { survey, ...(previous !== undefined ? { [PREVIOUS_SURVEY]: previous } : {}) },
    meta: { surveyFileName: survey.fileName },
  })
}

function savePrefs(patch: ProjectPrefs): Promise<void> {
  const { opened } = get()
  if (!opened) return Promise.resolve()
  const prefs = { ...opened.prefs, ...patch }
  set({ opened: { ...opened, prefs } })
  return save(opened.id, { records: { prefs }, touch: false })
}

/**
 * Tell the projects which site the open project has, once the app has built it, so the card's
 * numbers and thumbnail match what the app shows. Call it from where the site is built.
 */
export function useProjectSite(summary: SiteForSummary | null) {
  const id = useProjectsStore(s => s.currentId)
  useEffect(() => {
    if (!id || !summary) return
    site = { id, site: summary }
    const meta = get().list.find(m => m.id === id)
    const plan = usePlan.getState().plan
    const next = summaryFor(id, plan)
    if (meta && JSON.stringify({ n: meta.numbers, t: meta.thumbnail }) !== JSON.stringify({ n: next.numbers, t: next.thumbnail })) {
      void save(id, { meta: next, touch: false })
    }
  }, [id, summary])
}

export const projectActions = {
  open: openProject,
  create: createProject,
  openFile: openProjectFile,
  duplicate,
  rename,
  archive,
  restore,
  deleteForGood,
  deleteSoon,
  finishDelete,
  read: readProject,
  saveSurvey,
  savePrefs,
  flush: async () => {
    await flushPlan()
    await store.flush()
  },
}

// ---------------------------------------------------------------------------
// Cloud sync (src/cloud) works beside the session: it hears about every write to this browser's
// store, writes what it downloads straight there, and asks the session to show it. Nothing here
// talks to a server.

/** A write to this browser's store, through the session. `kinds`: the records a save wrote. */
export interface StoreWrite {
  op: 'create' | 'save' | 'remove'
  id: string
  kinds?: string[]
}

const watchers = new Set<(w: StoreWrite) => void>()

function tell(w: StoreWrite) {
  for (const f of watchers) {
    try {
      f(w)
    } catch {
      // a watcher's trouble is its own
    }
  }
}

/**
 * The memory store, telling the watchers too: when this browser won't save, the desktop app's
 * copy of the project in its projects folder (src/desktop/keeper.ts) is what's kept.
 */
function told(s: ProjectStore): ProjectStore {
  return {
    ...s,
    create: async init => {
      const meta = await s.create(init)
      tell({ op: 'create', id: meta.id })
      return meta
    },
    save: async (id, change) => {
      const meta = await s.save(id, change)
      tell({ op: 'save', id, kinds: Object.keys(change.records ?? {}) })
      return meta
    },
    remove: async id => {
      await s.remove(id)
      tell({ op: 'remove', id })
    },
  }
}

/** The local store, telling the watchers once each write has landed. */
function watched(s: LocalProjectStore): ProjectStore {
  return {
    ...s,
    create: async init => {
      const meta = await s.create(init)
      tell({ op: 'create', id: meta.id })
      announce(meta.id)
      return meta
    },
    save: async (id, change) => {
      let meta: ProjectMeta
      try {
        // The open project is written only while no other tab has saved an edit to it since this one last looked.
        meta = await s.save(id, base?.id === id ? { ...change, ifEdits: base.edits } : change)
      } catch (e) {
        if (e instanceof StaleProjectError) void changedElsewhere(id, e.stored, change.touch !== false)
        throw e
      }
      if (base?.id === id) base = { id, edits: meta.edits ?? 0 }
      tell({ op: 'save', id, kinds: Object.keys(change.records ?? {}) })
      announce(id)
      return meta
    },
    remove: async id => {
      await s.remove(id)
      tell({ op: 'remove', id })
      announce(id)
    },
  }
}

// ---------------------------------------------------------------------------
// The same project open in two tabs. Each tab keeps its own copy in memory and writes whole
// records, so without this the last tab to save would win and the other's work would go without
// a word. Every write is announced to the other tabs (BroadcastChannel), which look at the stored
// project; a tab also looks when it comes back into view, and the store itself refuses a write
// made from an older copy (`ifEdits`), so a tab that missed the news still can't save over newer work.

/** The open project's `edits` as this tab last read or wrote it. */
let base: { id: string; edits: number } | null = null
let channel: BroadcastChannel | null = null
let tookNewer: ((name: string) => void) | null = null

const CHANNEL = 'block-and-house-planner:projects'

/** Tell the other tabs that a project was written (or removed). */
function announce(id: string) {
  try {
    channel?.postMessage({ id })
  } catch {
    // the other tabs still find out when they come back into view, or try to save
  }
}

function listenToOtherTabs() {
  if (channel || typeof BroadcastChannel === 'undefined') return
  try {
    channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = e => {
      const id = (e.data as { id?: unknown } | null)?.id
      if (typeof id === 'string') void lookAgain(id)
    }
    // Under Node (tests) an open channel would keep the process alive.
    ;(channel as { unref?: () => void }).unref?.()
  } catch {
    channel = null
  }
  if (typeof window === 'undefined') return
  const look = () => {
    const id = get().currentId
    if (id && document.visibilityState !== 'hidden') void lookAgain(id)
  }
  document.addEventListener('visibilitychange', look)
  window.addEventListener('focus', look)
  window.addEventListener('pageshow', look)
}

/** A project may have been written by another tab: read its index entry and act on it. */
async function lookAgain(id: string) {
  if (!local) return
  try {
    await changedElsewhere(id, await local.get(id), false)
  } catch {
    // a read that fails changes nothing here
  }
}

/** Drop what this tab hasn't saved and show the project as stored. */
async function showStored(id: string, stored: ProjectMeta) {
  clearTimeout(timer)
  if (pendingPlan?.id === id) pendingPlan = null
  await store.drop(id, new StaleProjectError(stored))
  await reopen(id)
}

/** Show the open project as stored, staying on the floor being drawn on when it's still there. */
async function reopen(id: string) {
  const level = usePlan.getState().activeLevel
  reloading = true
  try {
    await openProject(id)
  } finally {
    reloading = false
  }
  if (usePlan.getState().plan?.levels.some(l => l.id === level)) usePlan.getState().setActiveLevel(level)
}

/**
 * The stored copy of a project is `stored` (null: gone), written by another tab. One that isn't
 * open here only updates the list. The open one is taken in when nothing here is unsaved;
 * otherwise this tab stops saving and asks which version to keep (`conflict`). `mine`: a save
 * of an edit from this tab was just refused.
 */
async function changedElsewhere(id: string, stored: ProjectMeta | null, mine: boolean) {
  if (id !== get().currentId) return refresh()
  if (!stored) {
    await closeProject()
    return refresh()
  }
  if (!base || base.id !== id || (stored.edits ?? 0) <= base.edits || get().conflict) return
  if (mine || pendingPlan?.id === id || store.unsavedEdits(id)) {
    set({ conflict: { id, name: stored.name } })
    return
  }
  await showStored(id, stored)
  tookNewer?.(stored.name)
}

/** What the notice about another tab's save can do (src/projects/OtherTab.tsx). */
export const otherTab = {
  /** Hear when the open project was brought up to date with another tab's save (nothing here was unsaved). */
  onTookNewer(fn: ((name: string) => void) | null) {
    tookNewer = fn
  },
  /** Open what the other tab saved; this tab's unsaved changes go. */
  async useNewer(): Promise<void> {
    const c = get().conflict
    const stored = c && local ? await local.get(c.id) : null
    if (!c || !stored || get().currentId !== c.id) return set({ conflict: null })
    await showStored(c.id, stored)
  },
  /**
   * Save what this tab has over the other tab's version: every change kept back since goes in
   * now. Then the project is shown as stored, so anything this tab hadn't touched (which stays
   * the other tab's) is what shows.
   */
  async keepMine(): Promise<void> {
    const c = get().conflict
    const stored = c && local ? await local.get(c.id) : null
    if (!c || !stored || get().currentId !== c.id) return set({ conflict: null })
    base = { id: c.id, edits: stored.edits ?? 0 }
    set({ conflict: null })
    await projectActions.flush()
    // Still not written (the other tab saved again meanwhile, or the browser refused): what's on
    // screen stays, with the question or the save notice, rather than showing a copy without it.
    if (get().conflict || store.unsaved().includes(c.id)) return
    await reopen(c.id)
  },
}

let beforeOpen: ((id: string) => Promise<void>) | null = null
let reloading = false

export const projectSync = {
  /**
   * This browser's store (null until started, or when the browser won't save). What sync puts in
   * place whole is known to this tab (`landed` shows it, or keeps an edit waiting here on top),
   * so it doesn't count as another tab's save.
   */
  local: (): LocalProjectStore | null => syncLocal,
  /** Hear about every write made through the session. Returns the way to stop. */
  watch(fn: (w: StoreWrite) => void): () => void {
    watchers.add(fn)
    return () => void watchers.delete(fn)
  },
  /** Run before a project opens, to bring it up to date (null stops it). */
  beforeOpen(fn: ((id: string) => Promise<void>) | null) {
    beforeOpen = fn
  },
  openId: () => get().currentId,
  /** An edit is waiting to be written to this project (the plan's short wait). */
  pending: (id: string) => pendingPlan?.id === id,
  flush: () => projectActions.flush(),
  /**
   * Cloud sync wrote these projects (or removed these) straight to the store: show them. An open
   * project it replaced goes back in the editor, unless an edit is waiting there: then the editor
   * keeps what it has and this returns false, so sync treats the edit as made on the old copy.
   */
  async landed(changed: string[], removed: string[] = []): Promise<boolean> {
    for (const id of [...changed, ...removed]) announce(id)
    // Deleted on another device: what this browser kept beside it goes, as with Delete for good here.
    for (const id of removed) void forgetProjectExtras(id)
    await refresh()
    const cur = get().currentId
    if (cur && removed.includes(cur)) await closeProject()
    if (!cur || !changed.includes(cur)) return true
    if (pendingPlan?.id === cur) return false
    reloading = true
    try {
      await openProject(cur)
    } finally {
      reloading = false
    }
    return true
  },
}

/**
 * One part of the projects state, for a component that needs only that part: it draws again only
 * when what `pick` returns changes, so an autosave (a new list) doesn't draw it again. It doesn't
 * start the store; call ensureProjects() for that, as useProjects does.
 */
export function useProjectsState<T>(pick: (s: ProjectsState) => T): T {
  return useProjectsStore(pick)
}

/**
 * The projects, for the Projects home, the project menu and the app. Reading it starts the
 * store (and the one-off move of an older single project) on first use.
 */
export function useProjects() {
  const state = useProjectsStore()
  useEffect(() => {
    void ensureProjects()
  }, [])
  const current = state.list.find(m => m.id === state.currentId) ?? null
  return { ...state, current, ...projectActions }
}
