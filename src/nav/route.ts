// Where you are in the app, as a hash route, so Back and reload land in the same place:
//   #/<area>/<tab>?view=plan|3d&level=<level id>&sel=<item id>
//   #/<area>/more/<item>  one of an area's More items, so a reload or a link lands on it
//   #/projects            the projects home
//   #/projects/archived   …showing the archived projects
//   #/projects/new        the start screen, for a new project
//   #/about  #/privacy  #/terms  #/accuracy   the pages about the app (no project needed)
// Hash routes, because GitHub Pages serves one page.

import { areaById, AREAS, MORE, TAB_FOLDS, tabIds, tabOf, type AreaId, type CanvasView } from './menu'

export interface AppRoute {
  kind: 'app'
  area: AreaId
  tab: string
  view: CanvasView
  /** The level being drawn on. */
  level?: string
  /** The selected item's id. */
  sel?: string
  /** On More: the item a link or search opened it at (LD-31); on a tab, the fold it opened (TAB_FOLDS). */
  item?: string
}

export interface ProjectsRoute {
  kind: 'projects'
  /** The archived projects, or the start screen for a new project, instead of the active projects. */
  show?: 'archived' | 'new'
}

/** About, Privacy, Terms and How accurate is this?: pages that need no project, and work from anywhere. */
export const PAGE_IDS = ['about', 'privacy', 'terms', 'accuracy'] as const
export type PageId = (typeof PAGE_IDS)[number]

export interface PageRoute {
  kind: 'page'
  page: PageId
}

export type Route = AppRoute | ProjectsRoute | PageRoute

export const PROJECTS: Route = { kind: 'projects' }
export const ARCHIVED_PROJECTS: Route = { kind: 'projects', show: 'archived' }
export const NEW_PROJECT: Route = { kind: 'projects', show: 'new' }
export const pageRoute = (page: PageId): PageRoute => ({ kind: 'page', page })

const VIEWS: CanvasView[] = ['plan', '3d']

/** Tabs that have moved, by their old `area/tab`, to where they are now (old links, saved places). */
export const MOVED: Record<string, [AreaId, string, string?]> = {
  'design/checks': ['review', 'checks'],
  'design/basix': ['review', 'basix'],
  'earthworks/stormwater': ['review', 'stormwater'],
  // The Levels tab is named Levels but lives at floors: its name in the address works too.
  'design/levels': ['design', 'floors'],
  // Four areas (R1): Earthworks went into Design (Place, Ground and Walls are the Ground tab's
  // parts; Driveway is Design's own tab); Approvals and Costs are Review, bar the DA pack (Share).
  'earthworks/place': ['design', 'ground', 'place'],
  'earthworks/ground': ['design', 'ground', 'levelling'],
  'earthworks/cut-fill': ['design', 'ground', 'levelling'],
  'earthworks/walls': ['design', 'ground', 'retaining'],
  'earthworks/retaining-walls': ['design', 'ground', 'retaining'],
  'earthworks/more': ['design', 'ground', 'levelling'],
  'earthworks/driveway': ['design', 'driveway'],
  'approvals/checks': ['review', 'checks'],
  'approvals/basix': ['review', 'basix'],
  'approvals/stormwater': ['review', 'stormwater'],
  'approvals/da-pack': ['share', 'da-pack'],
  // One Costs tab: Estimate and Quotes are its parts, Materials a fold in Estimate (as Rates and About the estimate are, below).
  'costs/estimate': ['review', 'costs', 'estimate'],
  'costs/materials': ['review', 'costs', 'materials'],
  'costs/quotes': ['review', 'costs', 'quotes'],
  'costs/more': ['review', 'costs', 'cost-rates'],
  'review/estimate': ['review', 'costs', 'estimate'],
  'review/materials': ['review', 'costs', 'materials'],
  'review/quotes': ['review', 'costs', 'quotes'],
  'review/more': ['review', 'costs', 'cost-rates'],
  'design/furniture': ['design', 'interior', 'furniture'],
  'design/finishes': ['design', 'interior', 'finishes'],
  'design/rooms': ['design', 'more', 'rooms'],
  'design/walls': ['design', 'more', 'walls'],
  // Site › 3D went: its ticks are in the 3D view's Show menu. An old link lands on Site in 3D with Show open (was3d).
  'site/3d': ['site', 'block', 'show'],
  'share/more': ['share', '3d-print'],
}

/** The 3D view's settings tab that went: what named it means "Site, in the 3D view". */
const was3d = (area?: string, tab?: string) => area === 'site' && tab === '3d'

/** Areas that went (R1), by their old id, to where their first tab is now: for a link to the area or a tab it no longer has. */
const MOVED_AREAS: Record<string, [AreaId, string, string?]> = {
  earthworks: ['design', 'ground', 'place'],
  approvals: ['review', 'checks'],
  costs: ['review', 'costs', 'estimate'],
}

/** An area that went, by its own keys only: `#/constructor` or `#/toString` is not one (they would find Object's own). */
const movedArea = (id?: string) => (id && Object.hasOwn(MOVED_AREAS, id) ? MOVED_AREAS[id] : undefined)

/** More items that moved, by their old `area/more/item`, to the `area/tab/item` they are at now. */
const MOVED_ITEMS: Record<string, [AreaId, string, string?]> = {
  'earthworks/more/origin': ['site', MORE, 'origin'],
  'earthworks/more/earthworks-margin': ['design', 'floors', 'under-floor'],
  'earthworks/more/slab-bed': ['design', 'floors', 'under-floor'],
  'earthworks/more/subfloor-gap': ['design', 'floors', 'under-floor'],
  'earthworks/more/retaining-offer': ['design', 'ground', 'retaining'],
  'costs/more/cost-rates': ['review', 'costs', 'cost-rates'],
  'costs/more/cost-about': ['review', 'costs', 'cost-about'],
  'review/more/cost-rates': ['review', 'costs', 'cost-rates'],
  'review/more/cost-about': ['review', 'costs', 'cost-about'],
  // They only repeated the Wall and Stair tools' cards (DRAW-3): the plan, where those tools are.
  'design/more/wall-preset': ['design', 'plan'],
  'design/more/stair-defaults': ['design', 'plan'],
  // A fold of Design › Ground › Cut and fill, by its old address.
  'earthworks/ground/brush': ['design', 'ground', 'brush'],
  'earthworks/ground/under-floor': ['design', 'floors', 'under-floor'],
  'earthworks/ground/how': ['design', 'ground', 'how'],
  // What is dug under each floor went to Design › Levels, under each level's Floor type.
  'design/ground/under-floor': ['design', 'floors', 'under-floor'],
  // Share › More went (SHARE-9): its two items are folds at the foot of Share › 3D print.
  'share/more/fine-tuning': ['share', '3d-print', 'fine-tuning'],
  'share/more/print-instructions': ['share', '3d-print', 'print-instructions'],
}

/**
 * More items that are sheets under Help now (DRAW-7): Speed and Keyboard shortcuts work in every
 * area, so they left Design › More. An old address lands on Design › Plan and opens the sheet.
 */
const MOVED_TO_HELP: Record<string, 'speed' | 'keyboard-help'> = {
  'design/more/speed': 'speed',
  'design/more/keyboard-shortcuts': 'keyboard-help',
}

/** The Help sheet an old address asks for, if it is one of MOVED_TO_HELP's. */
export function helpSheetOf(hash: string): 'speed' | 'keyboard-help' | undefined {
  const m = /^#\/([^?]*)/.exec(hash)
  const key = m ? m[1].split('/').filter(Boolean).slice(0, 3).join('/') : ''
  return Object.hasOwn(MOVED_TO_HELP, key) ? MOVED_TO_HELP[key] : undefined
}

/**
 * A tab by its id now, for one that moved or was renamed: code or a saved place that still names
 * `earthworks/cut-fill` lands on Ground. Unknown tabs are left as they are.
 */
export function currentTab(area: AreaId, tab: string): [AreaId, string] {
  const m = MOVED[`${area}/${tab}`]
  return m ? [m[0], m[1]] : [area, tab]
}

/** The part or fold a moved tab is now, when its new tab has it as one (TAB_FOLDS). */
function movedPart(area: AreaId, tab: string): string | undefined {
  const m = MOVED[`${area}/${tab}`]
  return m?.[2] && TAB_FOLDS[`${m[0]}/${m[1]}`]?.includes(m[2]) ? m[2] : undefined
}

/** The page a route is on, whatever is selected or which level shows: an area's tab, or a page of its own. */
export const pageOf = (r: Route): string => (r.kind === 'app' ? `${r.area}/${r.tab}` : formatHash(r))

/** The hash for a route. */
export function formatHash(r: Route): string {
  if (r.kind === 'page') return `#/${r.page}`
  if (r.kind === 'projects') return r.show ? `#/projects/${r.show}` : '#/projects'
  const q = new URLSearchParams()
  q.set('view', r.view)
  if (r.level) q.set('level', r.level)
  if (r.sel) q.set('sel', r.sel)
  return `#/${r.area}/${r.tab}${r.item ? `/${encodeURIComponent(r.item)}` : ''}?${q.toString()}`
}

/** The parts of a hash's path. Null when one won't decode (a cut-off %E0%A4), which is no address of ours (LD-30). */
function pathParts(path: string): string[] | null {
  try {
    return path.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return null
  }
}

/** Read a hash. Null when it isn't one of ours (no hash, or an old link). */
export function parseHash(hash: string): Route | null {
  const m = /^#\/([^?]*)(?:\?(.*))?$/.exec(hash)
  if (!m) return null
  const parts = pathParts(m[1])
  if (!parts) return null
  const page = PAGE_IDS.find(p => p === parts[0])
  if (page && parts.length === 1) return { kind: 'page', page }
  if (parts[0] === 'projects') return parts[1] === 'archived' ? ARCHIVED_PROJECTS : parts[1] === 'new' ? NEW_PROJECT : PROJECTS
  // Tabs that moved keep their old links working: Checks, BASIX and Stormwater went to Approvals.
  // A More item that moved goes where it is now (the plan origin to Site › More).
  // One that is a sheet under Help now opens over Design › Plan (the router opens the sheet).
  if (Object.hasOwn(MOVED_TO_HELP, `${parts[0]}/${parts[1]}/${parts[2]}`)) parts.splice(0, 3, 'design', 'plan')
  const in3d = was3d(parts[0], parts[1])
  const movedItem = MOVED_ITEMS[`${parts[0]}/${parts[1]}/${parts[2]}`]
  if (movedItem) parts.splice(0, 3, ...(movedItem.filter(Boolean) as string[]))
  const moved = MOVED[`${parts[0]}/${parts[1]}`]
  if (moved) parts.splice(0, moved[2] ? 3 : 2, ...(moved.filter(Boolean) as string[]))
  else {
    const gone = movedArea(parts[0])
    if (gone) parts.splice(0, parts.length, ...(gone.filter(Boolean) as string[]))
  }
  const area = areaById(parts[0] ?? '')
  if (!area) return null
  const tab = parts[1] && tabIds(area).includes(parts[1]) ? parts[1] : area.defaultTab
  const q = new URLSearchParams(m[2] ?? '')
  const v = q.get('view') as CanvasView | null
  const view = in3d ? '3d' : v && VIEWS.includes(v) ? v : (tabOf(area, tab)?.view ?? area.view)
  const route: AppRoute = { kind: 'app', area: area.id, tab, view }
  const level = q.get('level')
  const sel = q.get('sel')
  if (level) route.level = level
  if (sel) route.sel = sel
  if (tab === MORE && parts[2] && area.more.items.some(i => i.id === parts[2])) route.item = parts[2]
  // A fold in a tab's panel (Design › Ground › Cut and fill › Under the floor) opens from a link too (FL-11).
  if (tab !== MORE && parts[2] && TAB_FOLDS[`${area.id}/${tab}`]?.includes(parts[2])) route.item = parts[2]
  return route
}

/**
 * True for an address that names a page the app doesn't have: an area or a tab that isn't in the
 * menu, a page with something after it, a hash with its slash left out or a part that won't
 * decode. It still opens somewhere sensible; the app says once that the page asked for isn't here
 * (LF-31). No hash at all, and the tabs that moved, are fine.
 */
export function unknownHash(hash: string): boolean {
  if (hash === '' || hash === '#' || hash === '#/') return false
  const m = /^#\/([^?]*)(?:\?(.*))?$/.exec(hash)
  if (!m) return true
  const parts = pathParts(m[1])
  if (!parts) return true
  if (PAGE_IDS.some(p => p === parts[0])) return parts.length !== 1
  if (parts[0] === 'projects') return parts.length > 1 && parts[1] !== 'archived' && parts[1] !== 'new'
  if (MOVED_ITEMS[`${parts[0]}/${parts[1]}/${parts[2]}`]) return false
  if (Object.hasOwn(MOVED_TO_HELP, `${parts[0]}/${parts[1]}/${parts[2]}`)) return false
  const moved = MOVED[`${parts[0]}/${parts[1]}`]
  if (moved || movedArea(parts[0])) return false
  const area = areaById(parts[0] ?? '')
  if (!area) return true
  return !!parts[1] && !tabIds(area).includes(parts[1])
}

/** An area's own tab, on its own canvas. */
export function areaRoute(id: AreaId, tab?: string): AppRoute {
  // A tab that became a part or a fold of another (Review › Costs › Quotes is Costs › Quotes) lands on that part.
  const part = tab ? movedPart(id, tab) : undefined
  const in3d = was3d(id, tab)
  if (tab) [id, tab] = currentTab(id, tab)
  const area = areaById(id)!
  const t = tab ?? area.defaultTab
  const route: AppRoute = { kind: 'app', area: area.id, tab: t, view: in3d ? '3d' : (tabOf(area, t)?.view ?? area.view) }
  if (part) route.item = part
  return route
}

/**
 * Where a first visit lands. Before routes, the old layout kept its mode in view-v1:
 * the floor plan opens Design › Plan, the 3D site opens Site in 3D, and Print and share
 * opens Share › Plans (PDF). With nothing saved, Design › Plan.
 */
export function defaultRoute(legacyMode?: string | null): AppRoute {
  if (legacyMode === '3d') return { ...areaRoute('site', 'block'), view: '3d' }
  if (legacyMode === 'print') return areaRoute('share', 'plans')
  return areaRoute('design', 'plan')
}

/**
 * Where a project opens: the place it was last left (a hash this file wrote, kept with the
 * project), or Design › Plan for a new one, or when that place is no longer in the menu. It
 * opens on the plan even when it was left in 3D: the 3D view is built when it's asked for, so
 * opening a project (or a file) never waits on it.
 */
export function resumeRoute(place?: string | null): AppRoute {
  const r = place ? parseHash(place) : null
  if (r?.kind !== 'app') return areaRoute('design', 'plan')
  // The 3D view's Show menu (an old Site › 3D place) has nothing to open on the plan.
  if (r.item === 'show') delete r.item
  return { ...r, view: 'plan' }
}

/** Going to a tab: the same canvas within an area, the tab's own canvas from another area; the level and selection stay. */
export function tabRoute(from: Route, area: AreaId, tab: string): AppRoute {
  const target = areaRoute(area, tab)
  const in3d = was3d(area, tab)
  ;[area, tab] = currentTab(area, tab)
  if (from.kind !== 'app') return target
  const t = tabOf(areaById(area)!, tab)
  const view = from.area === area && !t?.view && !in3d ? from.view : target.view
  return { ...target, view, level: from.level, sel: from.sel }
}

/** What can be selected on the plan, with a retaining wall told apart from the house's walls. */
export type SelectionKind = 'wall' | 'retaining' | 'opening' | 'room' | 'area' | 'roof' | 'stair' | 'furniture' | 'sketch' | 'grade' | 'land'

/** The tabs (other than Design › Plan, which edits everything) whose panels work on each kind. */
const EDITED_IN: Partial<Record<SelectionKind, string[]>> = {
  retaining: ['design/*'],
  sketch: ['design/*'],
  room: ['design/*'],
  area: ['design/*'],
  roof: ['design/roofs'],
  furniture: ['design/interior'],
  grade: ['design/ground'],
  land: ['design/*'],
}

/**
 * Whether a selection goes with you from one area into another: only to a tab that works on
 * it, so (say) a retaining wall picked in Earthworks doesn't leave its card open beside
 * Design › Roofs. Within an area it always stays.
 */
export function carriesSelection(from: AppRoute, to: AppRoute, kind: SelectionKind): boolean {
  if (from.area === to.area) return true
  if (to.area === 'design' && to.tab === 'plan') return true
  return (EDITED_IN[kind] ?? []).some(t => t === `${to.area}/${to.tab}` || t === `${to.area}/*`)
}

/**
 * The areas where the house is read, never changed: Review checks and prices it and Share sends
 * it. A selection there shows its numbers, with no fields, no drags and no Delete; Design changes
 * it. (Review's cost tabs read it with no selection at all.)
 */
export const readsTheHouse = (area: AreaId) => area === 'review' || area === 'share'

/** Whether a route's tab reports on the design rather than changing it (Review's cost tabs): see Area.report. */
export function reportsOn(r: AppRoute): boolean {
  const area = areaById(r.area)
  return !!area && (!!area.report || !!tabOf(area, r.tab)?.report)
}

/** The canvas a route shows: the plan, the 3D view, or the print preview. */
export function canvasOf(r: AppRoute): CanvasView | 'print' {
  const area = areaById(r.area)
  const tab = area && tabOf(area, r.tab)
  return tab?.canvas ?? r.view
}

/** Every route the menu can make, for tests: each area's tabs and More, in both views. */
export function everyRoute(): Route[] {
  const out: Route[] = [PROJECTS, ARCHIVED_PROJECTS, NEW_PROJECT]
  for (const a of AREAS) for (const t of tabIds(a)) for (const view of VIEWS) out.push({ kind: 'app', area: a.id, tab: t, view })
  return out
}
