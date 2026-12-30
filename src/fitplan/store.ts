// Fit a builder's plan: the steps (open the PDF, pick the floor plan page, the scale, the
// outline), putting the house on the block as one undo step, the best spot as drawn and
// mirrored, and what the siting report needs. The PDF and its pictures live only for this visit;
// the plan's name and source, typed by the person, are kept per project in this browser
// (./fitInfo.ts) so the report can say where the plan came from later.

import { create } from 'zustand'
import { spotAway } from '../bestspot/away'
import { planningNow } from '../bestspot/store'
import type { Vec2 } from '../lib/geom'
import { signedArea } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { navigate } from '../nav/router'
import { addOptions, dropOptions } from '../options/store'
import type { Plan } from '../plan/model'
import type { HouseMove, SiteFrame } from '../plan/moveHouse'
import { undoToastFor } from '../plan/editActions'
import { usePlan } from '../plan/store'
import { moveHouseTo, sayKept } from '../components/houseMove'
import { projectsNow } from '../projects/session'
import { currentSite } from '../safety/flows'
import { planLine } from '../safety/review'
import { askReview, showToast } from '../safety/store'
import { projectThumbnail } from '../projects/summary'
import { goGround } from '../shell/parts'
import { houseOverBoundary, OVER_BOUNDARY, throughNote } from '../starters/after'
import { hasHouse, placeStarter, type StarterMode } from '../starters/place'
import { keepFitInfo, readFitInfos } from './fitInfo'
import { fitHouse, flipHouse, outlineInMetres, turnHouseQuarter } from './house'
import { readOutlines, type OutlineReading } from './outline'
import { openPlanPdf, readPlanPage, type PlanPage, type PlanPdf } from './pdf'
import type { FitInfo } from './report'
import { pointsScale, readTitle, scaleLine, titleScale, type PlanScale, type TitleScale } from './scale'
import { findFitSpots, fitSpotMove, fitSpotName, type FitSearch, type FitSearchInput, type FitSpot } from './spots'

export type FitMode = 'view' | 'trace' | 'measure'

export interface FitState {
  /** The sheet with the steps is open. */
  open: boolean
  /** What it's doing now, in a few words; null when idle. */
  busy: string | null
  error: string | null
  name: string
  source: string
  pdf: PlanPdf | null
  page: PlanPage | null
  title: TitleScale
  scale: PlanScale | null
  readings: OutlineReading[]
  /** Which reading is shown. */
  pick: number
  /** Corners clicked round the house, page points; `traceDone` once closed. */
  traced: Vec2[]
  traceDone: boolean
  mode: FitMode
  /** The two points of a scale being measured. */
  measure: Vec2[]
  /** The plan fitted on this project, for its card and the report; null when none. */
  fitted: FitInfo | null
  fittedProject: string | null
  search: FitSearchState
}

/** The last best-spot search, and what it was for: the project, its block and the house. */
export interface FitSearchState {
  running: boolean
  progress: number
  result: FitSearch | null
  plan: Plan | null
  project: string | null
  /** The block searched (fitBlockKey). */
  block: string
}

const NO_SEARCH: FitSearchState = { running: false, progress: 0, result: null, plan: null, project: null, block: '' }

const NO_TITLE: TitleScale = { scale: null, paper: null }

export const useFit = create<FitState>(() => ({
  open: false,
  busy: null,
  error: null,
  name: '',
  source: '',
  pdf: null,
  page: null,
  title: NO_TITLE,
  scale: null,
  readings: [],
  pick: 0,
  traced: [],
  traceDone: false,
  mode: 'view',
  measure: [],
  fitted: null,
  fittedProject: null,
  search: NO_SEARCH,
}))

const set = useFit.setState
const get = useFit.getState

/** The plan fitted on this project, if any (this browser's record). */
export function fittedFor(project: string | null): FitInfo | null {
  if (!project) return null
  const s = get()
  if (s.fittedProject === project && s.fitted) return s.fitted
  return readFitInfos()[project] ?? null
}

const freePdf = (pdf: PlanPdf | null) => {
  for (const p of pdf?.pages ?? []) URL.revokeObjectURL(p.url)
}

function freePictures() {
  const { pdf, page } = get()
  freePdf(pdf)
  if (page) URL.revokeObjectURL(page.url)
}

// Opening a PDF and reading a page each take a moment. One started since (another PDF dropped
// in, or the sheet closed) makes what an earlier one finds stale: it's dropped, its pictures freed.
let reading = 0

export const openFitSheet = () => set({ open: true, error: null })

export function closeFitSheet() {
  reading++
  freePictures()
  set({ open: false, busy: null, error: null, pdf: null, page: null, readings: [], traced: [], traceDone: false, mode: 'view', measure: [], scale: null, title: NO_TITLE })
}

export const setFitText = (patch: Partial<Pick<FitState, 'name' | 'source'>>) => set(patch)

/** A plain name from a file's: "acacia-drawings.pdf" → "Acacia drawings". */
function nameFromFile(file: string): string {
  const base = file.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim()
  return base ? base[0].toUpperCase() + base.slice(1) : ''
}

/** Open a PDF: pictures of its pages, the floor plan page picked if one says it is. */
export async function chooseFile(file: File) {
  const me = ++reading
  freePictures()
  set({ busy: 'Opening the PDF…', error: null, pdf: null, page: null, readings: [], traced: [], traceDone: false, mode: 'view', measure: [], scale: null })
  try {
    const pdf = await openPlanPdf(file)
    if (me !== reading) return freePdf(pdf)
    set({ pdf, busy: null, name: get().name || nameFromFile(file.name) })
    const floor = pdf.pages.find(p => p.floorPlan) ?? (pdf.pages.length === 1 ? pdf.pages[0] : null)
    if (floor) await pickPage(floor.page)
  } catch (e) {
    if (me === reading) set({ busy: null, error: (e as Error)?.message ? `That PDF couldn’t be read: ${(e as Error).message}` : 'That PDF couldn’t be read.' })
  }
}

/** Draw a page large, read its scale and its outline. */
export async function pickPage(n: number) {
  const pdf = get().pdf
  if (!pdf) return
  const me = ++reading
  const old = get().page
  set({ busy: 'Reading the page…', error: null, readings: [], pick: 0, traced: [], traceDone: false, mode: 'view', measure: [] })
  try {
    const page = await readPlanPage(pdf, n)
    if (me !== reading) return URL.revokeObjectURL(page.url)
    if (old) URL.revokeObjectURL(old.url)
    const title = readTitle(page.vector.texts.map(t => t.str))
    const scale = titleScale(title, page.vector)
    set({ page, title, scale, busy: scale ? 'Reading the outline…' : null, mode: scale ? 'view' : 'measure' })
    if (scale) await readNow()
  } catch (e) {
    if (me === reading) set({ busy: null, error: (e as Error)?.message || 'That page couldn’t be read.' })
  }
}

/** Read the outline at the scale in use; it takes a second on a busy plan, so the page draws first. */
async function readNow() {
  const { page, scale } = get()
  if (!page || !scale) return
  set({ busy: 'Reading the outline…' })
  await new Promise(r => setTimeout(r, 30))
  // Another page (or PDF) since: its own reading follows.
  if (get().page !== page) return
  try {
    const readings = readOutlines(page.vector, { metresPerPoint: scale.metresPerPoint })
    set({ readings, pick: 0, busy: null, mode: readings.length ? 'view' : 'trace' })
  } catch {
    set({ readings: [], busy: null, mode: 'trace' })
  }
}

/** Start measuring the scale by two points. */
export const measureScale = () => set({ mode: 'measure', measure: [] })

export function addMeasurePoint(p: Vec2) {
  const m = get().measure
  set({ measure: m.length >= 2 ? [p] : [...m, p] })
}

/** Use the two points and the distance typed between them; false when they don't make a scale. */
export function setScaleFromPoints(metres: number): boolean {
  const [a, b] = get().measure
  if (!a || !b) return false
  const s = pointsScale(a, b, metres)
  if (!s) return false
  set({ scale: s, mode: 'view', measure: [] })
  void readNow()
  return true
}

/** Back to the title block's scale, when it has one. */
export function backToTitleScale() {
  const { title, page } = get()
  const s = page ? titleScale(title, page.vector) : null
  if (!s) return
  set({ scale: s, mode: 'view', measure: [] })
  void readNow()
}

export const nextReading = () => {
  const { readings, pick } = get()
  if (readings.length) set({ pick: (pick + 1) % readings.length, traced: [], traceDone: false, mode: 'view' })
}

export const startTrace = () => set({ mode: 'trace', traced: [], traceDone: false })

/** A corner clicked; on the first one again, the outline closes. */
export function addTracePoint(p: Vec2, closeTol: number) {
  const t = get().traced
  if (t.length >= 3 && Math.hypot(p[0] - t[0][0], p[1] - t[0][1]) <= closeTol) return finishTrace()
  set({ traced: [...t, p] })
}

export const undoTracePoint = () => set({ traced: get().traced.slice(0, -1), traceDone: false })

export function finishTrace() {
  if (get().traced.length < 3) return
  set({ traceDone: true, mode: 'view' })
}

/** The outline in use now, page points: the traced one once closed, else the reading shown. */
export function currentOutline(s: Pick<FitState, 'traced' | 'traceDone' | 'readings' | 'pick'> = get()): Vec2[] | null {
  if (s.traceDone && s.traced.length >= 3) return s.traced
  return s.readings[s.pick]?.pts ?? null
}

/** Its area on the ground (m²). */
export function outlineArea(s: FitState = get()): number | null {
  const o = currentOutline(s)
  return o && s.scale ? Math.abs(signedArea(o)) * s.scale.metresPerPoint ** 2 : null
}

/** Ask what to do with the house already drawn; null if put aside. */
async function askMode(house: ReturnType<typeof fitHouse> & object, name: string): Promise<StarterMode | null> {
  const plan = usePlan.getState().plan!
  const site = currentSite()
  const thumb = (mode: StarterMode) => (site ? projectThumbnail({ boundary: site.survey.boundary, origin: site.survey.origin }, placeStarter(plan, house, site, mode).plan) : null)
  const choice = await askReview({
    kind: 'starter',
    title: `Put ${name || 'the builder’s plan'} on your block?`,
    facts: [
      { label: 'It has', value: 'Its outside walls and one room' },
      { label: 'Your plan now', value: planLine(plan) },
    ],
    changes: ['Replace: your house goes, and this one goes in the middle of the block, facing the street if you’ve said which side it is.', 'Beside: this one goes 3 m to the side of yours, and both stay.'],
    kept: ['The block, retaining walls, outdoor areas and notes.', 'Undo puts your plan back as it was.'],
    choicesLegend: 'What happens to the house you’ve drawn',
    choices: [
      { id: 'replace', label: 'Replace my house with it', detail: 'Your walls, rooms, roofs, stairs and furniture go.', thumb: thumb('replace') },
      { id: 'beside', label: 'Add it beside my house', detail: 'Both stay. Move it into place afterwards.', thumb: thumb('beside') },
    ],
    confirm: 'Put it in',
    replaces: false,
  })
  return choice === 'replace' || choice === 'beside' ? choice : null
}

/** Put the outline on the block as a house: one undo step. Resolves true when it went in. */
export async function placeOutline(): Promise<boolean> {
  const s = get()
  const outline = currentOutline(s)
  if (!outline || !s.scale) return false
  const metres = outlineInMetres(outline, s.scale.metresPerPoint)
  const house = fitHouse(metres, { name: s.name })
  if (!house) {
    set({ error: 'That outline is too small for a house. Try another reading or trace it.' })
    return false
  }
  const st = usePlan.getState()
  const before = st.plan
  if (!before || !currentSite()) {
    set({ error: 'Open a project with a block first: the plan goes on its block.' })
    return false
  }
  // The question comes on the app's review sheet: this one steps aside for it, and comes back if it's put aside.
  let mode: StarterMode | null = 'replace'
  if (hasHouse(before)) {
    set({ open: false })
    mode = await askMode(house, s.name)
    if (!mode) set({ open: true })
  }
  if (!mode || usePlan.getState().plan !== before) return false
  const site = currentSite()
  const placed = placeStarter(before, house, site, mode)
  st.commit(() => placed.plan)
  const after = usePlan.getState().plan
  if (after === before) return false
  const info: FitInfo = { name: s.name.trim(), source: s.source.trim(), scale: scaleLine(s.scale), area: Math.round(Math.abs(signedArea(metres)) * 10) / 10 }
  const project = projectsNow().currentId
  if (project) keepFitInfo(project, info)
  set({ fitted: info, fittedProject: project, search: NO_SEARCH })
  closeFitSheet()
  navigate({ kind: 'app', area: 'design', tab: 'plan', view: 'plan', level: placed.level })
  st.setActiveLevel(placed.level)
  if (mode === 'beside') {
    st.setTool('select')
    st.selectMany(placed.added)
  } else st.setTool('move')
  usePlan.getState().requestFit(mode === 'beside' ? 'house' : 'block')
  const through = mode === 'replace' ? throughNote(before, after!) : null
  const says = through?.text ?? (mode === 'beside' && houseOverBoundary(before, after!, site) ? OVER_BOUNDARY : '')
  showToast({
    text: `Put ${info.name || 'the builder’s plan'} on your block, ${info.area.toFixed(0)} m². Flip it, turn it or find its best spot from Design › More › Fit a builder’s plan.${says ? ` ${says}` : ''}`,
    link: through?.link ?? { label: 'Set its floor level', go: () => goGround('place') },
    undo: () => {
      if (usePlan.getState().plan === after) usePlan.getState().undo()
    },
  })
  return true
}

/** Mirror the house where it stands: one undo step. */
export function flipFitted() {
  const st = usePlan.getState()
  if (!st.plan || !hasHouse(st.plan)) return
  st.commit(flipHouse)
  // Its Undo undoes the flip only: the toast goes once anything else changes the plan.
  undoToastFor('Flipped the house left to right, where it stands.')
}

/** Turn the house a quarter turn clockwise where it stands, with what belongs with it: one undo step. */
export function turnFitted(site: SiteFrame) {
  const st = usePlan.getState()
  if (!st.plan || !hasHouse(st.plan)) return
  const kept = moveHouseTo(p => turnHouseQuarter(p).placement, site)
  st.requestFit('house')
  // A driveway that couldn't follow has its own note, with Undo.
  if (kept.length) return
  undoToastFor('Turned the house a quarter turn clockwise.')
}

/** Whether two plans hold the same walls, give or take the 2 mm two flips can round to: a search's spots are for the house as searched. */
const sameWalls = (a: Plan | null | undefined, b: Plan) =>
  !!a &&
  a.walls.length === b.walls.length &&
  a.walls.every((w, i) => {
    const o = b.walls[i]
    return w.level === o.level && [w.a[0] - o.a[0], w.a[1] - o.a[1], w.b[0] - o.b[0], w.b[1] - o.b[1]].every(d => Math.abs(d) < 0.0025)
  })

const turned = (s: FitSpot): FitSpot => ({ ...s, flipped: !s.flipped })

/** The block a search is for: its survey's origin and boundary (a replaced survey is another block). */
export const fitBlockKey = (survey: Pick<Survey, 'origin' | 'boundary'>) => JSON.stringify([survey.origin, survey.boundary])

/**
 * The last search's spots, when they're for this project, its block as it is and the house's
 * walls as they are (moving or turning the house keeps them: that's what they're about); else null.
 * On the house flipped since, as moving to a flipped spot leaves it, they're the same spots with
 * the other ones flipped.
 */
export function freshFitSearch(search: FitSearchState, project: string | null, plan: Plan, survey: Pick<Survey, 'origin' | 'boundary'>): FitSearch | null {
  if (!search.result || search.project !== project || search.block !== fitBlockKey(survey)) return null
  if (sameWalls(search.plan, plan)) return search.result
  if (!search.plan || !sameWalls(flipHouse(search.plan), plan)) return null
  return { ...search.result, top: search.result.top.map(turned), here: search.result.here && turned(search.result.here) }
}

let run = 0

/** Find the best spots for the house as drawn and mirrored. */
export async function searchFitted(input: FitSearchInput) {
  const me = ++run
  const about = { plan: input.plan, project: projectsNow().currentId, block: fitBlockKey(input.survey) }
  set({ search: { ...about, running: true, progress: 0, result: null } })
  try {
    const result = await findFitSpots({ ...input, planning: planningNow() }, { away: spotAway, onProgress: p => me === run && set({ search: { ...get().search, progress: p } }), cancelled: () => me !== run })
    if (me !== run) return
    set({ search: { ...about, running: false, progress: 1, result } })
    if (!result) showToast({ text: 'There’s no house outline to search with.', error: true })
  } catch (e) {
    if (me === run) {
      set({ search: NO_SEARCH })
      showToast({ text: (e as Error)?.message || 'The search didn’t work.', error: true })
    }
  }
}

export function cancelFitSearch() {
  run++
  set({ search: { ...get().search, running: false, progress: 0 } })
}

/** Save spots as design options (with what belongs with the house, as Move the house here takes it), without opening any; Undo on the toast takes them out. */
export async function saveFitSpots(plan: Plan, spots: FitSpot[], site: SiteFrame): Promise<string[]> {
  const ids = await addOptions(spots.map((s, i) => ({ name: fitSpotName(i, s), plan: fitSpotMove(plan, s, site).plan })))
  const left = spots.length - ids.length
  showToast({
    text: !ids.length
      ? 'There’s no room for another version: a project holds 8. Delete one in Design › Versions first.'
      : `Saved ${ids.length === 1 ? 'as a version' : `${ids.length} versions`}${left ? ` (${left} didn’t fit: a project holds 8)` : ''}. Compare them in Design › Versions.`,
    undo: ids.length ? () => void dropOptions(ids) : undefined,
  })
  return ids
}

/** Move the house to a spot (mirrored first when it's the mirrored house's), with what belongs with it: one undo step. */
export function moveToFitSpot(s: FitSpot, site: SiteFrame) {
  let kept: HouseMove['kept'] = []
  usePlan.getState().commit(p => {
    const m = fitSpotMove(p, s, site)
    kept = m.kept
    return m.plan
  })
  sayKept(kept)
  usePlan.getState().requestFit('house')
}
