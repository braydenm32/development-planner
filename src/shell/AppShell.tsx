// The app's frame (direction B): areas on a rail, the area's tabs and the project's controls
// in the top bar, the key numbers on one line under it, and the canvas filling the rest
// with the tab's panel, the tools and the selection floating on it. Everything it shows
// comes from the menu config (src/nav/menu.ts) and the section components in src/components.

import { Fragment, useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FoldingContext, foldKey, isUnfolded } from '../components/folding'
import { LocalSaveChip } from '../cloud/LocalSave'
import { saveNow } from '../cloud/saveState'
import { SyncChip } from '../cloud/SyncChip'
import { OfflineChip } from '../offline/OfflineChip'
import { useCloud } from '../cloud/state'
import { Panel } from '../components/Panel'
import { CanvasFrame, type Insets } from '../components/canvasFrame'
import { useFlow } from '../flow/store'
import { COSTS_ASIDE_W, COSTS_W, INSPECTOR_W, PANEL_W, panelIsWide, STEPS_W, WIDE_PAIR_MIN, WIDE_W } from './panelWidth'
import { useMedia, watchMedia } from '../phone/media'
import { useCosts } from '../costs/store'
import { useEstimate, useWideForAside } from '../costs/useEstimate'
import { Icon, Logo } from '../nav/icons'
import { nameWithKey, shortcutAllowed, shortcutText } from '../nav/keys'
import { KeyboardHelp } from './KeyboardHelp'
import { HelpButton } from './HelpMenu'
import { SpeedSheet } from './SpeedSheet'
import { MovedSheet, useMovedNote } from './MovedSheet'
import { openKeyboardHelp } from './keyboardHelpStore'
import { areaById, HOMES, MORE, partOfFeature, tabOf, type ActionId, type Entry, type NumberId, type Place } from '../nav/menu'
import { canvasOf, carriesSelection, readsTheHouse, reportsOn, tabRoute, type AppRoute, type Route } from '../nav/route'
import { useBackCloses } from '../nav/backCloses'
import { navigate, useRouter } from '../nav/router'
import { focusSoon } from '../nav/useModal'
import { thingItems, type SearchItem } from '../nav/search'
import { FEATURE_FOLDS, SHOWS_WHEN } from '../nav/searchWords'
import { isRetaining, sortedLevels, type Plan } from '../plan/model'
import { useSettledPlan } from '../plan/settled'
import { updateIfAsked } from '../speed/ask'
import { spanDone, spanStart } from '../speed/readout'
import { PausedChip } from '../speed/PausedChip'
import { useLivePlan, usePlan } from '../plan/store'
import { useSiteStore } from '../site/store'
import { keepLiveSetbacks } from '../checks/liveSetbacks'
import { setbackNeeds } from '../checks/rules'
import { undoTarget } from './undoTarget'
import { useFileStep } from '../safety/fileUndo'
import { useDrawStep } from '../pointer/drawStep'
import { useSections } from '../sections/store'
import { useSiteWarnings } from '../site/sync'
import { runAction } from './actions'
import { CanvasControls, Inspector, ToolCard, ToolRail } from './CanvasChrome'
import { FirstHouseGuide } from '../firsthouse/FirstHouseGuide'
import { useFirstHouse } from '../firsthouse/store'
import { hasToolCard } from './toolCard'
import { BrushCard } from '../grading/BrushCard'
import { useTipDismiss } from './tips'
import type { Choice } from './CommandPalette'
import { ShellContext, type ShellData } from './context'
import { AreaNav, TabBar } from './Nav'
import { ProjectMenu } from './ProjectMenu'
import { lazily } from './lazily'
import { MORE_SECTIONS, TAB_ASIDES, TAB_PANELS, tabTool } from './sections'
import { groundRoute, onGround, onGroundTabs, useParts } from './parts'
import { BRUSH_KEY, beginBrush, stopBrush, useBrush } from '../grading/store'
import { useChecks } from '../checks/useChecks'
import { SummaryStrip } from './SummaryStrip'
import { floorDrawn, outlineClosed, stripWaitText } from './drawn'
import { useKeyNumbers } from './useKeyNumbers'
import { balanceFact, checksHeadline, costHeadline } from './headline'
import { setQuestionFacts } from '../flow/questions'
import { useRouteSync } from './useRouteSync'
import { OWN_VIEW, switchView, type Loaded } from './useSite'
import { noteViewFlip } from './viewFlip'
import { forgetPose, projectKey } from '../phone/camera'
import { useCamera } from '../phone/cameraStore'
import { PresetBar, SHOW_MENU, ViewEditSwitch } from '../phone/CanvasBits'
import { StreetSideLink } from '../phone/StreetSide'
import { usePresent } from '../present/store'
import { FinishesButton } from '../finishes/FinishesPanel'
import { canEdit, TouchCanvas, usePhone, usePhoneMode, useSideways, useSmallScreen } from '../phone/device'
import { useStripRoom } from '../sectionStrip/store'
import { usePeekSize, type PeekSize } from '../phone/peekSize'
import { useNativeFeel } from '../phone/native'
import { PeekSheet } from '../phone/PeekSheet'
import { inspectorShows, panelLocked, panelReads, panelStartsHidden, peekShows, siteTapClears, tabTapped, wasTapped } from '../phone/reach'
import { SelectionPeek } from '../phone/SelectionPeekBar'
import { useNameAsk } from '../components/nameFocus'
import { ViewLock } from '../phone/ViewLock'
import { toggleTall, useSheetDrag, useSheetSize } from '../phone/sheetDrag'
import { usePlanNotices } from '../phone/notices'
import { PHONE_BUTTONS_W } from '../phone/frame'
import { fitClearOf, PANEL_SELECTOR, useSheetHeight } from '../phone/sheetHeight'
import { forTouch, isTouch } from '../phone/words'
import { projectsNow, useProjectsState } from '../projects/session'
import { projectTitle } from '../share/project'
import { showToast } from '../safety/store'
import { useToastSpot } from '../safety/useToastSpot'
import { ErrorBoundary } from './ErrorBoundary'
import { Announcer } from '../a11y/Announcer'
import { useAnnounceResults } from '../a11y/announceResults'
import { SkipLinks } from '../a11y/SkipLinks'
import { DOCK_CANVAS_MIN, dockedWidth, toggleDocked, useDock, useDockable, useDocked } from './dock'
import { DockHandle } from './DockHandle'
import { closeSteps, openSteps, toggleSteps, useStepsPanel } from '../steps/store'
import { useExplain } from './explain'
import { useHasAerial } from '../map/aerialGround'
import { useKeptScroll } from './keptScroll'

// Opened now and then, so fetched when first opened (./lazily.tsx) rather than with the frame.
const CommandPalette = lazily(() => import('./CommandPalette').then(m => m.CommandPalette), null)
const OverviewSheet = lazily(() => import('./OverviewSheet').then(m => m.OverviewSheet), null)
const StepsPanel = lazily(() => import('../steps/StepsPanel').then(m => m.StepsPanel), null)
const CostsStrip = lazily(() => import('../costs/CostsTabs').then(m => m.CostsStrip), null)
const SunCard = lazily(() => import('../sun/SunCard').then(m => m.SunCard), null)

/** A window with no room for a wide panel beside a retaining wall's card. */
const NARROW = watchMedia(`(max-width: ${WIDE_PAIR_MIN}px)`)

/** The plan's tool rail and a little room beside it, from the canvas's left edge (px): shell.css's rail at its --gap. */
const RAIL_CLEAR = { desk: 80, phone: 76 }

const PROJECT_ITEMS = HOMES.find(h => h.id === 'project-menu')!.items

/** Actions that are harmless to run as soon as a feature that lives on them is chosen. */
const SAFE = (a: ActionId) =>
  a.startsWith('tool:') ||
  a.startsWith('term:') ||
  ['guide', 'glossary', 'plan-tips', 'check-everything', 'view-plan', 'view-3d', 'overview', 'fit-house', 'fit-block', 'zoom-in', 'zoom-out', 'projects', 'new-project', 'about', 'privacy', 'terms', 'accuracy', 'cloud', 'reset-camera', 'camera-street', 'camera-above', 'camera-rear', 'pick-contour', 'keyboard-help', 'rect-room'].includes(a)

/** The tab a route is on. */
const placeOf = (r: Route) => (r.kind === 'app' ? `${r.area}/${r.tab}` : r.kind)

/** The 3D presets' actions, by the preset they show. */
const PRESET_OF = { 'camera-street': 'street', 'camera-above': 'above', 'camera-rear': 'rear' } as const

interface Props {
  data: ShellData
  /** The plan, the 3D view or the print preview (App.tsx renders them). */
  canvas: ReactNode
}

export function AppShell({ data: app, canvas }: Props) {
  const route = useRouter(s => s.route)
  const plan = usePlan(s => s.plan)
  const phone = usePhone()
  const explainOn = useExplain(s => s.on)
  useTipDismiss()
  // Someone with a project from before the tabs were tidied is told once where things went (./MovedSheet.tsx).
  useMovedNote(useProjectsState(st => (st.list.length ? Math.min(...st.list.map(m => m.created)) : undefined)))
  const [palette, setPalette] = useState(false)
  const [menu, setMenu] = useState<{ open: boolean; focus: string | null; hint?: string }>({ open: false, focus: null })
  const [helpOpen, setHelpOpen] = useState(false)
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null)
  const [panelHidden, setPanelHidden] = useState(false)
  // A phone's live section opening, or made larger, puts the tab's sheet away to make room (src/sectionStrip/store.ts).
  useEffect(
    () =>
      useStripRoom.subscribe((s, prev) => {
        if (phone && s.asks !== prev.asks) setPanelHidden(true)
      }),
    [phone],
  )
  const opener = useRef<HTMLElement | null>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const mode = usePhoneMode(s => s.mode)

  const canvasKind = route.kind === 'app' ? canvasOf(route) : null
  // Present: full screen 3D, for showing people (src/present): it lasts until Done, or until you go somewhere else.
  const where = route.kind === 'app' ? `${route.area}/${route.tab}/${route.view}` : ''
  const presenting = usePresent(s => s.on) && canvasKind === '3d'
  const setPresenting = (on: boolean) => (on ? usePresent.getState().start() : usePresent.getState().stop())
  useEffect(() => () => usePresent.getState().stop(), [where])

  // The Overview belongs to the area and tab it was opened in: going elsewhere (the phone's bottom
  // bar stays in reach under it) puts it away.
  const placeKey = route.kind === 'app' ? `${route.area}/${route.tab}` : route.kind
  const [overviewAt, setOverviewAt] = useState<string | null>(null)
  const overview = overviewAt === placeKey
  const setOverview = (open: boolean) => setOverviewAt(open ? placeKey : null)

  useRouteSync()
  useNativeFeel(phone)
  useSheetDrag(shellRef, phone)

  const say = useCallback((text: string) => setToast(t => ({ text, n: (t?.n ?? 0) + 1 })), [])
  // A phone has no status line under the plan: its messages come here (PH-11).
  usePlanNotices(phone, say)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(t)
  }, [toast])
  // On another tab it's about something no longer in view, and in the way of what is. One said by
  // going there (a search result's hint) comes in the same moment, so it stays.
  const saidAt = useRef('')
  useEffect(() => {
    saidAt.current = placeOf(useRouter.getState().route)
  }, [toast])
  useEffect(() => {
    if (saidAt.current && saidAt.current !== placeOf(route)) setToast(null)
  }, [route])

  // The 3D camera is remembered per project: by its id in Projects, or by its survey before that.
  // A new survey object comes with every project opened, so the id is current when it changes.
  const key = useMemo(() => projectsNow().opened?.id ?? projectKey(app.project), [app.project])
  // Opening a file says what happened itself, with Undo (src/safety). One value while the app's data
  // and the project stay the same: the kept 3D view's canvas reads every context above it.
  const data: ShellData = useMemo(
    () => ({
      ...app,
      // Reset forgets where the camera was left, so the view starts afresh.
      resetCamera: () => {
        forgetPose(key)
        app.resetCamera()
      },
    }),
    [app, key],
  )

  const run = (a: ActionId) => {
    // The 3D camera: presets, north up and (on a phone) reset move it smoothly instead of starting it again.
    const preset = a === 'reset-camera' ? 'house' : a in PRESET_OF ? PRESET_OF[a as keyof typeof PRESET_OF] : null
    if (preset || (a === 'north-up' && canvasKind === '3d')) {
      if (canvasKind === '3d') useCamera.getState().go(preset ?? 'north')
      else {
        // Not in 3D yet: it opens at the preset.
        if (a === 'reset-camera') forgetPose(key)
        useCamera.getState().queue(preset ?? 'street')
        switchView('3d')
      }
      return true
    }
    return runAction(a, {
      shell: data,
      toast: say,
      openOverview: () => setOverview(true),
    })
  }

  // An old address for Speed or Keyboard shortcuts (they were under Design › More) opens its sheet (src/nav/route.ts MOVED_TO_HELP).
  const askedHelp = useRouter(s => s.help)
  const openAsked = useEffectEvent((a: ActionId) => run(a))
  useEffect(() => {
    if (!askedHelp) return
    useRouter.setState({ help: null })
    openAsked(askedHelp)
  }, [askedHelp])

  // A tap on a tab or an area opens its panel, even on a phone's 3D view where it starts folded (PH-25).
  const tapTo = (r: Route) => {
    if (r.kind === 'app') {
      // On a phone, Site opens its panel on the plan, where the selection's sheet would cover it:
      // the tap puts down what was picked, so the numbers stay one tap away (src/phone/reach.ts).
      if (phone && r.area === 'site' && siteTapClears(canvasOf(r))) {
        usePlan.getState().select(null)
        useSiteStore.getState().select(null)
        r = { ...r, sel: undefined }
      }
      tabTapped(`${r.area}/${r.tab}`)
      const now = useRouter.getState().route
      if (now.kind === 'app' && now.area === r.area && now.tab === r.tab) setPanelHidden(false)
      // A tab that opens on the other canvas says so, with the way back (SHELL-2).
      noteViewFlip(now, r)
    }
    navigate(r)
  }

  const openPalette = () => {
    opener.current = document.activeElement as HTMLElement | null
    setMenu({ open: false, focus: null })
    setPalette(true)
  }
  const closePalette = (restore: boolean) => {
    setPalette(false)
    if (restore) opener.current?.focus?.()
  }

  // ⌘K / Ctrl+K from anywhere; undo and redo when the plan (which has its own keys) isn't showing.
  // One listener that reads what's on screen now (see the plan's own, PlanEditor.tsx).
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey
    if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      // Not over another sheet that is waiting for an answer.
      if (!palette && document.querySelector('[aria-modal="true"]')) return
      if (palette) closePalette(true)
      else openPalette()
      return
    }
    // ⌘S / Ctrl+S, even while typing: the work saves itself, so say where rather than opening the browser's Save Page.
    if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault()
      if (!e.repeat) void saveNow().then(text => showToast({ text }))
      return
    }
    // ? lists the keys, wherever a single key may fire (src/nav/keys.ts).
    if (e.key === '?' && !mod && shortcutAllowed(e)) {
      e.preventDefault()
      openKeyboardHelp()
      return
    }
    // B in Design › Ground's 3D view brings the plan back with the grading brush in hand, as it is on the plan (TI-21).
    if (canvasKind === '3d' && !mod && !e.altKey && e.key.toUpperCase() === BRUSH_KEY && onGroundTabs(route) && shortcutAllowed(e)) {
      e.preventDefault()
      beginBrush()
      return
    }
    if (canvasKind === 'plan' || !mod || !shortcutAllowed(e)) return
    const k = e.key.toLowerCase()
    if (k === 'z' || k === 'y') {
      e.preventDefault()
      if (k === 'y' || e.shiftKey) undoTarget('redo').redo()
      else undoTarget('undo').undo()
    }
  })
  useEffect(() => {
    const heard = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', heard)
    return () => window.removeEventListener('keydown', heard)
  }, [])

  // Search finds the project's own rooms, levels, roofs and named areas by name (LD-21).
  const things = useMemo(
    () => (plan ? thingItems({ levels: sortedLevels(plan), rooms: plan.rooms, areas: plan.areas.map(a => ({ id: a.id, name: a.name ?? '', level: a.level, site: !!a.site })), roofs: plan.roofs }) : undefined),
    [plan],
  )

  const loaded: Loaded | null = data.survey && data.terrain && plan ? { ...data, plan, survey: data.survey, terrain: data.terrain } : null

  // ⌘K: go to where an item lives, and run or offer its action.
  const goTo = (at: string, from: AppRoute | null) => {
    const [area, tab, item] = at.split('/')
    const a = areaById(area)
    if (!a) return
    navigate(tabRoute(from ?? route, a.id, tab), item ? { focus: item } : {})
  }
  const goToPlace = (place: Place, e?: Entry) => {
    // On the 3D view, which every area has: show 3D where you are (its Show menu open for one of its switches).
    if (e?.in3d) {
      switchView('3d')
      if (e.in3d === 'show') useRouter.setState({ focus: SHOW_MENU })
      return
    }
    if (place.kind === 'area') navigate(tabRoute(route, place.area.id, place.area.defaultTab))
    else if (place.kind === 'tab') navigate(tabRoute(route, place.area.id, place.tab.id))
    else if (place.kind === 'more') navigate(tabRoute(route, place.area.id, MORE), { focus: place.item.id })
  }
  const openMenuAt = (e: Entry, place: Place) => {
    const id = place.kind === 'home' && place.home.id === 'project-menu' ? e.id : (PROJECT_ITEMS.find(i => i.action && i.action === e.action)?.id ?? null)
    setMenu({ open: true, focus: id, hint: e.hint })
  }
  const choose = (item: SearchItem, direct: boolean): Choice => {
    const e = item.entry
    const place = item.place
    // Something the app doesn't do: the row has said so; say it again where it stays in view.
    if (item.kind === 'absent') {
      if (item.says) say(`${item.label}: ${item.says.charAt(0).toLowerCase()}${item.says.slice(1)}`)
      return 'done'
    }
    // One of the project's own things: its tab, on the plan, on its level, with it picked.
    if (item.thing && place.kind === 'tab') {
      const t = item.thing
      navigate({ ...tabRoute(route, place.area.id, place.tab.id), view: 'plan', level: t.level || undefined, sel: t.type === 'level' ? undefined : t.id })
      return 'done'
    }
    if (e.action && e.run) {
      let mode = e.run
      if (item.kind === 'feature' && mode === 'now' && !SAFE(e.action)) mode = 'offer'
      if (mode === 'menu') {
        openMenuAt(e, place)
        return 'done'
      }
      if (mode === 'now' || direct) {
        run(e.action)
        // Things on the Projects home's cards: the action goes there, the hint says where on the card.
        // This frame goes as that page opens, and its own message with it, so the app's says it.
        if (e.hint) {
          if (useRouter.getState().route.kind === 'app') say(e.hint)
          else showToast({ text: e.hint })
        }
        return 'done'
      }
      if (e.at) goTo(e.at, null)
      else goToPlace(place, e)
      return 'offer'
    }
    if (place.kind === 'home' && place.home.id === 'project-menu') {
      openMenuAt(e, place)
      return 'done'
    }
    // A feature in a closed fold opens it; one that shows only once something is so says what first (FL-11).
    const fold = item.featureId ? (FEATURE_FOLDS[item.featureId] ?? partOfFeature(item.featureId)) : undefined
    const when = SHOWS_WHEN[item.featureId ?? e.id]
    if (fold && place.kind === 'tab') navigate(tabRoute(route, place.area.id, place.tab.id), { focus: fold })
    else if (e.at) goTo(e.at, null)
    else goToPlace(place, e)
    if (when) say(when)
    else if (e.hint) say(e.hint)
    else if (e.shortcut) say(`${e.label}: ${shortcutText(e.shortcut)}`)
    return 'done'
  }

  const topRight = (
    <div className="top-actions">
      {route.kind === 'app' && (
        // Greyed on a tab with a view of its own (Share › 3D print), rather than leave it (SHELL-9).
        <div className="view-switch desk-only" role="group" aria-label={canvasKind === 'print' ? `View: ${OWN_VIEW.toLowerCase()}` : 'View'} title={canvasKind === 'print' ? OWN_VIEW : undefined}>
          {(['plan', '3d'] as const).map(v => (
            <button key={v} className={canvasKind === v ? 'on' : ''} aria-pressed={canvasKind === v} disabled={canvasKind === 'print'} onClick={() => run(v === 'plan' ? 'view-plan' : 'view-3d')}>
              <Icon name={v === 'plan' ? 'plan' : 'cube'} size={15} />
              {v === 'plan' ? '2D' : '3D'}
            </button>
          ))}
        </div>
      )}
      {/* View on a phone changes nothing (only Review's prices can change there): the tabs get Undo and Redo's room (PH-34). */}
      {!(phone && mode === 'view' && route.kind === 'app' && !reportsOn(route)) && <UndoRedo />}
      {route.kind === 'app' && !phone && <StepsButton />}
      <button className="search-button" onClick={openPalette} aria-label={nameWithKey('Search', 'mod+K', phone || isTouch())} title={`Search (${shortcutText('mod+K')})`} aria-keyshortcuts="Meta+K Control+K">
        <Icon name="search" size={16} />
        <span className="desk-only">Search</span>
        <kbd className="desk-only">{shortcutText('mod+K')}</kbd>
      </button>
      <OfflineChip />
      <SyncChip />
      {route.kind === 'app' && <LocalSaveChip onDownload={() => run('save-project')} />}
      <ProjectMenu open={menu.open} focusItem={menu.focus} onOpenChange={open => setMenu({ open, focus: null })} onMissing={() => {
        // Not offered here: say where it is instead of opening the menu on something else.
        setMenu({ open: false, focus: null })
        if (menu.hint) say(menu.hint)
      }} run={run} />
    </div>
  )

  return (
    <ShellContext.Provider value={data}>
      <div ref={shellRef} className={`app-shell${phone ? ' phone' : ''}${presenting ? ' presenting' : ''}${explainOn ? '' : ' explain-off'}`}>
        <SkipLinks />
        <AreaNav route={route} go={tapTo} variant="rail" foot={route.kind === 'app' && <HelpButton open={helpOpen} onOpenChange={setHelpOpen} run={run} />} />
        {/* All projects and the pages about the app show on their own (App.tsx), never in the frame. */}
        {route.kind === 'app' && (
          <AreaView
            route={route}
            loaded={loaded}
            canvas={canvas}
            canvasKind={canvasKind!}
            phone={phone}
            editing={canEdit(phone, mode)}
            projectKey={key}
            presenting={presenting}
            setPresenting={setPresenting}
            topRight={topRight}
            overview={overview}
            setOverview={setOverview}
            panelHidden={panelHidden}
            setPanelHidden={setPanelHidden}
            run={run}
            go={tapTo}
          />
        )}
        <AreaNav route={route} go={tapTo} variant="bottom" />
        <KeyboardHelp />
        <SpeedSheet />
        <MovedSheet />
        <Announcer />
        {/* Each part fetched when first opened has a boundary of its own, so one that fails takes nothing else down (./lazily.tsx). */}
        {palette && (
          <ErrorBoundary variant="float">
            <CommandPalette things={things} choose={choose} run={item => item.entry.action && run(item.entry.action)} onClose={closePalette} />
          </ErrorBoundary>
        )}
        {toast && <ShellNote key={toast.n} text={toast.text} onClose={() => setToast(null)} />}
      </div>
    </ShellContext.Provider>
  )
}

/** The frame's own message. The other one, with Undo (src/safety), keeps clear of it by its height (--toast-h). */
function ShellNote({ text, onClose }: { text: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const spot = useToastSpot()
  useLayoutEffect(() => {
    const body = document.body
    body.style.setProperty('--toast-h', `${Math.ceil(ref.current?.offsetHeight ?? 44) + 8}px`)
    return () => void body.style.removeProperty('--toast-h')
  }, [text, spot])
  return (
    <div ref={ref} className="toast" role="status" style={spot}>
      {text}
      <button className="icon-button" onClick={onClose} aria-label="Dismiss">
        <Icon name="x" size={14} />
      </button>
    </div>
  )
}

/** Check everything (src/steps): the six steps beside the plan. A phone has it in the project menu and the Overview. */
function StepsButton() {
  const open = useStepsPanel(s => s.open)
  return (
    <button className={`steps-button${open ? ' on' : ''}`} onClick={toggleSteps} aria-pressed={open} aria-label="Check everything" title="Check everything">
      <Icon name="steps" size={16} />
      <span>Check everything</span>
    </button>
  )
}

function UndoRedo() {
  // Read so the buttons draw again when any history or the open tab changes; undoTarget picks among them.
  useSiteStore(s => s.focus)
  useCosts(s => s.focus)
  usePlan(s => s.past)
  usePlan(s => s.future)
  useSiteStore(s => s.past)
  useSiteStore(s => s.future)
  useCosts(s => s.past)
  useCosts(s => s.future)
  useFileStep(s => s.step)
  useDrawStep(s => s.step)
  const undo = undoTarget('undo')
  const redo = undoTarget('redo')
  // The buttons name the step they would take: "Undo: move wall".
  // A phone has no Ctrl+Z to announce.
  const phone = usePhone()
  const undoName = undo.label ? `Undo: ${undo.label}` : 'Undo'
  const redoName = redo.label ? `Redo: ${redo.label}` : 'Redo'
  return (
    <div className="undo-redo" role="group" aria-label="History">
      <button onClick={() => undoTarget('undo').undo()} disabled={!undo.past.length} aria-label={nameWithKey(undoName, 'mod+Z', phone || isTouch())} data-tip={`${undoName} ${shortcutText('mod+Z')}`}>
        <Icon name="undo" size={17} />
      </button>
      <button onClick={() => undoTarget('redo').redo()} disabled={!redo.future.length} aria-label={nameWithKey(redoName, 'mod+shift+Z', phone || isTouch())} data-tip={`${redoName} ${shortcutText('mod+shift+Z')}`}>
        <Icon name="redo" size={17} />
      </button>
    </div>
  )
}

interface AreaViewProps {
  route: AppRoute
  loaded: Loaded | null
  canvas: ReactNode
  canvasKind: 'plan' | '3d' | 'print'
  phone: boolean
  /** Whether the plan can change: always on a desktop, only in Edit on a phone. */
  editing: boolean
  projectKey: string
  presenting: boolean
  setPresenting: (on: boolean) => void
  topRight: ReactNode
  overview: boolean
  setOverview: (open: boolean) => void
  panelHidden: boolean
  setPanelHidden: (hidden: boolean) => void
  run: (a: ActionId) => void
  /** Where a tap on a tab goes. */
  go: (r: Route) => void
}

/** An area: its tabs, the strip, and the canvas with what floats on it. */
function AreaView({ route, loaded, canvas, canvasKind, phone, editing, projectKey, presenting, setPresenting, topRight, overview, setOverview, panelHidden, setPanelHidden, run, go }: AreaViewProps) {
  const explainOn = useExplain(s => s.on)
  const toggleExplain = useExplain(s => s.toggle)
  // A phone leaves out the line under a panel's title until the ⓘ is tapped: it took more room than what's in the panel.
  const small = useSmallScreen() && phone
  const lineOn = useExplain(s => s.line)
  // The Show menu has an Aerial photo switch once the block is on the map (src/map/aerialGround.ts).
  const hasAerial = useHasAerial()
  const area = areaById(route.area)!
  const tab = tabOf(area, route.tab)!
  const tabKey = `${area.id}/${tab.id}`
  const view = loaded?.view
  // Review's cost tabs report on the design: the plan is for looking at, and on a phone the panel takes the screen.
  const report = !!area.report || !!tab.report
  // Approvals and Share read the house too: it's selected to read its numbers and changed in Design
  // (LF-12, LD-36, LF-09). What those tabs set themselves (a check's facts, the plans' sheets) still changes.
  const reads = readsTheHouse(area.id)
  const selection = usePlan(s => s.selection)
  const tool = usePlan(s => s.tool)
  // On a phone in View, the plan has no tools.
  const rail = area.rail && canvasKind === 'plan' && !!loaded && editing
  // Check everything (src/steps): down the right of the canvas on a computer, a sheet on a phone.
  const steps = useStepsPanel(s => s.open) && !!loaded && !presenting
  const Body = route.tab === MORE ? MorePanel : TAB_PANELS[tabKey]
  // Where the app has no cloud, a tab's line doesn't promise what only the cloud gives (Send's links).
  const noCloud = useCloud(s => s.phase === 'unavailable')
  // On a touch screen the line says Tap for Click (src/phone/words.ts).
  const subtitle = forTouch((route.tab === MORE ? area.more.subtitle : noCloud && tab.offlineSubtitle ? tab.offlineSubtitle : tab.subtitle) ?? '')
  const explaining = explainOn && (!small || lineOn)
  const hasPanel = !tab.noPanel && !!Body
  const parts = useParts()
  // A retaining wall's card is the one inspector on the right, as everything picked is (R3, TI-14), with the
  // tab's panel left as its list; it's the wider card. A tree or another site feature picked opens it too.
  const selRetaining = !!loaded && selection?.type === 'wall' && loaded.plan.walls.some(w => w.id === selection.id && isRetaining(w))
  const siteSel = useSiteStore(s => s.selected)
  const toolCard = rail && hasToolCard(tool) && tabTool(tabKey, parts) !== tool
  const inspector = !report && inspectorShows(canvasKind, !!loaded, !!selection || !!siteSel, false)
  // On a small laptop a wide panel gives way to the wall's card while it's open, and comes back as it closes.
  const narrow = useMedia(NARROW)
  const beside = useDocked(phone)
  const giveWay = !phone && narrow && !beside && inspector && selRetaining && panelIsWide(tabKey)
  const showPanel = hasPanel && !panelHidden && !giveWay
  // The grading brush's card stands where a tool's does, so the peek and the panel's pill make way for it too.
  const brushing = useBrush(s => s.on)
  const anyCard = !!toolCard || (brushing && rail)
  // A phone's numbers sit at the bottom of the canvas when nothing else is there: one line while
  // editing or turned sideways, and otherwise the line or the card as it was last pulled (PH-04).
  // Showing people full screen shows the house alone: no cost on screen while presenting.
  const peek = peekShows({ phone, loaded: !!loaded, canvas: canvasKind, inspector, panel: showPanel, toolCard: anyCard, overview }) && !presenting
  const peekSize = usePeekSize(s => s.size)
  const sideways = useSideways()
  // Upright, a phone shows what was tapped as one line first, the plan still in view; a tap on it
  // opens the full card (src/phone/SelectionPeek.tsx). So does asking for a room's name.
  const [fullFor, setFullFor] = useState<string | null>(null)
  // Put down, it's asked for no longer: picked again, it starts as one line.
  if (fullFor && selection?.id !== fullFor) setFullFor(null)
  const naming = useNameAsk(s => s.id)
  const selPeek = inspector && phone && !sideways && !!selection && fullFor !== selection.id && naming !== selection.id
  // Back closes what is open over a phone's plan, one at a time (PH-20).
  useBackCloses(phone && inspector, () => usePlan.getState().select(null))
  useBackCloses(phone && inspector && !sideways && !selPeek, () => setFullFor(null))
  useBackCloses(phone && steps, closeSteps)
  const oneLine = (canvasKind === 'plan' && editing) || sideways
  const slim = oneLine || peekSize === 'line'
  // View on a phone locks the panels that change the plan, with a way to Edit.
  const locked = panelLocked(phone, editing, tabKey)
  // The panel keeps its place if it's drawn afresh while in use (./keptScroll.ts).
  const panelBody = useKeptScroll<HTMLDivElement>(`panel:${tabKey}`)

  // Fitting the plan, and framing the 3D presets, keeps clear of what floats over it.
  const [peekH, setPeekH] = useState(0)
  // The sun study's card at the foot of the 3D view: the picture moves up clear of it.
  const [sunH, setSunH] = useState(0)
  const sunClear = canvasKind === '3d' && sunH > 0 ? sunH + (phone ? 70 : 88) : 0
  // Every Earthworks tab is as wide as its widest (Walls), so the plan doesn't jump sideways from tab to tab (TI-14).
  const wide = panelIsWide(tabKey)
  // On a phone, a tab's panel pulled up to full height stays so from tab to tab (src/phone/sheetDrag.ts).
  const tall = useSheetSize(s => s.tall) && phone
  const wideInspector = selRetaining
  // Docked (DB-21): the panels sit beside the canvas, which takes the space left, so the plan and
  // the 3D view frame what they show in that, with nothing over it. A computer only.
  const dockable = useDockable(phone)
  const docked = useDocked(phone) && !presenting
  const dockExtra = useDock(s => s.extra)
  const colBase = report ? COSTS_W : wide ? WIDE_W : PANEL_W
  const dockCol = docked && (showPanel || !!toolCard)
  const dockPanelW = dockedWidth(colBase, dockExtra)
  // With Check everything open too, the selection's card floats over the canvas beside it, as it
  // does undocked: three columns would leave the drawing too little room.
  const dockInsp = docked && inspector && !steps
  const dockRight = dockInsp ? (wideInspector ? WIDE_W : INSPECTOR_W) : 0
  const dockSteps = docked && steps ? STEPS_W : 0
  const dockRail = docked && rail ? RAIL_CLEAR.desk - 6 : 0
  // What floats on the right of the plan for this tab (Review › Costs's materials), on a window wide enough.
  const Aside = TAB_ASIDES[tabKey]
  const wideWindow = useWideForAside()
  const aside = !!Aside && !phone && showPanel && wideWindow && !!loaded && canvasKind !== 'print' && !steps
  // The first-house guide's card is one of a phone's sheets: opening and closing it moves what sits above.
  const guideOpen = useFirstHouse(s => s.open) && !!loaded && !presenting
  const guiding = guideOpen && phone
  // A phone's open sheet covers the foot of the canvas: measured, so what's drawn can keep clear of it.
  const [mainEl, setMainEl] = useState<HTMLElement | null>(null)
  const sheetH = useSheetHeight(mainEl, phone && !sideways && !report, `${tabKey}|${showPanel}|${anyCard}|${inspector}|${selPeek}|${tall}|${selection?.type}|${guiding}`).sheet
  const panel = useSheetHeight(mainEl, phone && !sideways && !report && showPanel, `${tabKey}|${tall}`, PANEL_SELECTOR)
  const panelClear = fitClearOf(panel.sheet, panel.canvas)
  useBackCloses(phone && !report && showPanel && tall, () => useSheetSize.setState({ tall: false }))
  const insets: Insets = useMemo(() => {
    // Turned sideways, a phone's panel and selection dock at the right (phone.css): the plan fits beside them.
    const side = phone && sideways && !report && (showPanel || anyCard || inspector || guiding) ? Math.min(360, (typeof window === 'undefined' ? 800 : window.innerWidth) * 0.46) : 0
    // Presenting, nothing but the camera spots covers the view.
    if (presenting) return { l: 0, r: 0, t: phone ? 62 : 64, b: 16 }
    if (phone) return { l: rail ? RAIL_CLEAR.phone - 4 : 0, r: PHONE_BUTTONS_W + side, t: 62, b: Math.max((peek ? (peekH || (slim ? 52 : 190)) + 12 : 16) + sunClear, canvasKind === 'print' ? sheetH + 8 : panelClear) }
    // The guide's or the brush's card stands in the panel's column with no panel there too, and over the canvas when docked.
    const colW = (report ? COSTS_W : wide ? WIDE_W : PANEL_W) + 14
    if (docked) return { l: 14 + (!dockCol && (guideOpen || anyCard) ? colW : 0), r: inspector && !dockInsp ? (wideInspector ? WIDE_W : INSPECTOR_W) + 30 : 16, t: 56, b: Math.max(56, sunClear) }
    const col = showPanel || anyCard || guideOpen ? colW : 0
    const right = inspector ? (wideInspector ? WIDE_W : INSPECTOR_W) + 30 : aside ? COSTS_ASIDE_W + 30 : 16
    return { l: (rail ? RAIL_CLEAR.desk : 14) + col, r: right + (steps ? STEPS_W + 14 : 0), t: 56, b: Math.max(56, sunClear) }
  }, [phone, presenting, rail, showPanel, anyCard, inspector, guiding, guideOpen, dockCol, wide, wideInspector, peek, slim, peekH, report, aside, sunClear, steps, sideways, sheetH, panelClear, canvasKind, docked, dockInsp])
  const touch = useMemo(() => ({ phone, viewOnly: (phone && !editing) || report || reads, projectKey }), [phone, editing, projectKey, report, reads])
  // One value while what's in it stays the same: a new object on each redraw of the frame (the search,
  // a toast) would draw the whole plan again, which reads it.
  const withCard = !!toolCard
  const railPx = rail && !docked ? (phone ? RAIL_CLEAR.phone : RAIL_CLEAR.desk) : 0
  const frame = useMemo(() => ({ insets, toolCard: withCard, rail: railPx, sheet: sheetH }), [insets, withCard, railPx, sheetH])

  // Since the panel can hide, a new tab brings it back. On a phone the 3D view needs the
  // whole screen, so there the panel starts tucked away as a pill, unless the tab was tapped:
  // then its panel is what was asked for, at its resting height with the view above (PH-25).
  useEffect(() => {
    const tapped = wasTapped(tabKey)
    const hide = panelStartsHidden(phone, canvasKind)
    if (hide && tapped) useSheetSize.setState({ tall: false })
    setPanelHidden(hide && !tapped)
  }, [tabKey, phone, canvasKind, setPanelHidden])
  // A link to something in the panel (the strip's To check, ⌘K's More items) brings it back too.
  const focus = useRouter(s => s.focus)
  useEffect(() => {
    if (focus) setPanelHidden(false)
  }, [focus, setPanelHidden])

  // The grading brush paints on the plan: leaving it for 3D puts it down, so the rail and the panel
  // don't stay "painting" where nothing can be painted (TI-21).
  useEffect(() => {
    if (canvasKind !== 'plan') stopBrush()
  }, [canvasKind])

  // While Site › Existing features is open, Site features has the plan: Undo works on its features, and
  // its notices show. Leaving the tab puts its tool down, as a tool card's Back does.
  const siteTab = tabKey === 'site/features'
  useEffect(() => {
    if (siteTab) {
      useSiteStore.setState({ focus: true })
      return
    }
    const s = useSiteStore.getState()
    if (s.tool) s.setTool(null)
    useSiteStore.setState({ focus: false, highlight: null, selected: null })
  }, [siteTab])
  useEffect(() => () => useSiteStore.setState({ focus: false }), [])
  // While a cost tab is open, Undo works on costs and its lines point things out on the plan.
  const costsArea = report && area.id === 'review'
  useEffect(() => {
    useCosts.setState(costsArea ? { focus: true } : { focus: false, hover: null, opened: null })
  }, [costsArea])
  useEffect(() => () => useCosts.setState({ focus: false, hover: null, opened: null }), [])
  // On a phone, lining a drawing up or tracing needs the whole plan: the panel tucks away
  // while Site features has a tool out, and comes back when it's put down.
  const siteTool = useSiteStore(s => s.tool !== null)
  const lastSiteTool = useRef(siteTool)
  useEffect(() => {
    if (lastSiteTool.current === siteTool) return
    lastSiteTool.current = siteTool
    if (phone) setPanelHidden(siteTool)
  }, [siteTool, phone, setPanelHidden])
  // So does picking a contour for a floor from Design › Floors.
  const picking = useFlow(s => s.picking !== null)
  const lastPicking = useRef(picking)
  useEffect(() => {
    if (lastPicking.current === picking) return
    lastPicking.current = picking
    if (phone) setPanelHidden(picking)
  }, [picking, phone, setPanelHidden])
  // And drawing a section line from Design › Sections.
  const drawingSection = useSections(s => s.drawing !== null)
  const lastDrawingSection = useRef(drawingSection)
  useEffect(() => {
    if (lastDrawingSection.current === drawingSection) return
    lastDrawingSection.current = drawingSection
    if (phone) setPanelHidden(drawingSection)
  }, [drawingSection, phone, setPanelHidden])
  // A site feature picked on the plan anywhere opens its card in the inspector there (R3), so nothing moves tab.

  // Into another area, a selection goes only where it can be worked on; elsewhere it's put down,
  // so its card doesn't stay open beside a panel that has nothing to do with it.
  const lastRoute = useRef(route)
  useEffect(() => {
    const from = lastRoute.current
    lastRoute.current = route
    const st = usePlan.getState()
    const sel = st.selection
    if (!sel || !st.plan) return
    // A cost tab has no selection (src/costs): going to one puts it down, even from Review › Checks.
    if (from.area === route.area && reportsOn(route) && !reportsOn(from)) return st.select(null)
    if (from.area === route.area) return
    const retaining = sel.type === 'wall' && st.plan.walls.some(w => w.id === sel.id && isRetaining(w))
    if (!carriesSelection(from, route, retaining ? 'retaining' : sel.type)) st.select(null)
  }, [route])

  // Drawing or picking a retaining wall on Design's ground tabs opens Retaining walls. Only a new selection does,
  // so Back from the tab, or a reload, stays where it was.
  const selId = selection?.id
  const lastSel = useRef(selId)
  useEffect(() => {
    if (lastSel.current === selId) return
    lastSel.current = selId
    const r = useRouter.getState().route
    if (!selRetaining || !onGroundTabs(r)) return
    if (!onGround(r, 'retaining')) navigate(groundRoute(r, 'retaining'))
    else setPanelHidden(false)
  }, [selId, selRetaining, setPanelHidden])

  return (
    <>
      <header className="top-bar">
        {/* The page's one h1, for anyone moving by headings: the project. Nothing to see; the project menu shows the name. */}
        <h1 className="sr-only">{loaded ? projectTitle(loaded.plan) : 'Contour & Gable'}</h1>
        <a className="phone-logo phone-only" href="#/projects" aria-label="All projects">
          <Logo size={22} />
        </a>
        <TabBar route={route} go={go} />
        {topRight}
      </header>
      {loaded ? (
        <NumbersHost
          d={loaded}
          route={route}
          canvasKind={canvasKind}
          showPanel={showPanel}
          tabShows={tab.shows}
          overview={overview}
          setOverview={setOverview}
          run={run}
          phone={phone}
          peek={peek ? (slim ? 'slim' : 'full') : null}
          onPeekSize={oneLine ? undefined : usePeekSize.getState().setSize}
          onPeekHeight={setPeekH}
        />
      ) : (
        // Still loading: no Overview to open yet, so no button that would open it later, unasked.
        !phone && <SummaryStrip route={route} numbers={null} shown={{}} onBalance={() => {}} overviewOpen={false} />
      )}
      <main
        ref={setMainEl}
        // Docked, nothing floats over the canvas, so the classes that make room for what does are left off.
        className={`shell-main viewport canvas-${canvasKind}${docked ? ` docked${dockInsp ? ' dock-insp' : inspector ? ' has-inspector' : ''}` : `${rail ? ' has-rail' : ''}${showPanel || anyCard || guiding ? ' has-col' : ''}${inspector ? (selPeek ? ' has-sel-peek' : ' has-inspector') : ''}${steps ? ' has-steps' : ''}`}${hasPanel && !showPanel && !anyCard ? ' has-pill' : ''}${peek ? (slim ? ' has-peek slim' : ' has-peek') : ''}${report ? ' report' : ''}${guideOpen ? ' with-guide' : ''}`}
        style={{
          ['--free-left' as string]: `${insets.l}px`,
          ...(phone ? {} : { ['--free-right' as string]: `${insets.r}px` }),
          ['--steps-w' as string]: `${STEPS_W}px`,
          ['--sun-clear' as string]: sunH > 0 && canvasKind === '3d' ? `${sunH + 10}px` : '0px',
          ['--sheet-h' as string]: `${sheetH}px`,
          ...(docked
            ? {
                ['--dock-rail' as string]: `${dockRail}px`,
                // The canvas keeps DOCK_CANVAS_MIN (360 px) however wide the panel was dragged.
                ['--dock-panel' as string]: dockCol ? `min(${dockPanelW}px, max(240px, calc(100% - ${dockRail + dockRight + dockSteps + DOCK_CANVAS_MIN}px)))` : '0px',
                ['--dock-panel-px' as string]: dockCol ? `${dockPanelW}px` : '0px',
                ['--dock-right' as string]: `${dockRight}px`,
                ['--dock-steps' as string]: `${dockSteps}px`,
              }
            : {}),
        }}
      >
        <TouchCanvas.Provider value={touch}>
          {phone && canvasKind === 'plan' && loaded && !report && <ViewEditSwitch />}
          {canvasKind === '3d' && loaded && (
            <PresetBar
              phone={phone}
              presenting={presenting}
              setPresenting={setPresenting}
              show={{
                view: loaded.view,
                set: patch => loaded.changeView({ ...loaded.view, ...patch }),
                levels: sortedLevels(loaded.plan),
                aerial: hasAerial,
                // Which side Street view looks from: it was on Site › 3D.
                foot: <StreetSideLink survey={loaded.survey} terrain={loaded.terrain} />,
              }}
              // Approvals and Share show the finishes but leave changing them to Design.
              extra={reads ? undefined : <FinishesButton phone={phone} />}
            />
          )}
          {canvasKind === '3d' && loaded && !presenting && (
            <ErrorBoundary variant="float">
              <SunCard plan={loaded.plan} onHeight={setSunH} />
            </ErrorBoundary>
          )}
          {rail && <ToolRail earthworks={onGroundTabs(route)} />}
          <div className={`float-col${wide ? ' wide' : ''}${report ? ' report' : ''}${tall ? ' tall' : ''}${dockCol ? ' docked-col' : ''}`}>
            {/* The tab's panel is the subject: a tool's card above it stays one line, its options a tap away, rather than push the panel down. */}
            {loaded && !presenting && <FirstHouseGuide />}
            {toolCard && <ToolCard compact={showPanel || guiding} phone={phone} />}
            {/* The grading brush's card, while it's in hand (src/grading/BrushCard.tsx). */}
            {rail && <BrushCard />}
            {hasPanel &&
              (showPanel ? (
                // Keyed by tab, so a new tab's panel starts at its top.
                <section key={tabKey} className={`float-card tab-panel${report ? ' report' : ''}`} aria-label={tab.label}>
                  {phone && !report ? (
                    // Pulling the sheet up by dragging also has a tap, a click and a key (AX-13).
                    <button type="button" className="sheet-grab" aria-expanded={tall} aria-label={tall ? 'Make the panel shorter' : 'Make the panel taller'} onClick={toggleTall} />
                  ) : (
                    <div className="sheet-grab" aria-hidden="true" />
                  )}
                  <header>
                    <div>
                      <h2>{tab.label}</h2>
                      {subtitle && !small && <p className="muted">{subtitle}</p>}
                    </div>
                    <button
                      className={`icon-button panel-explain${explaining ? ' on' : ''}`}
                      onClick={() => {
                        toggleExplain(small)
                        if (small) document.querySelector('.tab-panel > .panel-body')?.scrollTo({ top: 0 })
                      }}
                      aria-pressed={explaining}
                      aria-label="Explanations in the panels"
                      title={explaining ? 'Hide the explanations' : 'Show what this panel is for and how it works'}
                    >
                      <Icon name="info" size={16} />
                    </button>
                    {dockable && (
                      <button
                        className={`icon-button panel-dock${docked ? ' on' : ''}`}
                        onClick={toggleDocked}
                        aria-pressed={docked}
                        aria-label="Dock panels beside the plan"
                        title={docked ? 'Float the panels over the plan' : 'Dock the panels beside the plan'}
                      >
                        <Icon name="dock" size={16} />
                      </button>
                    )}
                    {phone && !report && loaded && (
                      // Every number two taps from anywhere: this, or Site in the bottom bar and this (src/phone/reach.ts).
                      // Called Overview, as on a computer (SHELL-8).
                      <button className="panel-numbers" onClick={() => setOverview(true)}>
                        Overview
                      </button>
                    )}
                    {!(phone && report) && (
                      <button
                        className="icon-button panel-hide"
                        onClick={() => {
                          setPanelHidden(true)
                          // The pill takes this button's place, and its focus.
                          focusSoon('.panel-pill')
                        }}
                        aria-label={`Hide the ${tab.label} panel`}
                        title="Hide the panel"
                      >
                        <Icon name={phone ? 'chevD' : 'chevL'} size={16} />
                      </button>
                    )}
                  </header>
                  <div className="panel-body" ref={panelBody}>
                    {small && explaining && subtitle && <p className="muted small panel-line">{subtitle}</p>}
                    <ErrorBoundary variant="inline">
                      {locked ? (
                        <ViewLock reading={panelReads(tabKey)}>
                          <Body />
                        </ViewLock>
                      ) : (
                        Body && <Body />
                      )}
                    </ErrorBoundary>
                  </div>
                </section>
              ) : (
                <button
                  className="float-card panel-pill"
                  onClick={() => {
                    // The panel gave way to the wall's card: putting the wall down brings it back.
                    if (giveWay) usePlan.getState().select(null)
                    setPanelHidden(false)
                    focusSoon('.tab-panel .panel-hide')
                  }}
                >
                  <Icon name={phone ? 'chevU' : 'chevR'} size={15} /> {tab.label}
                </button>
              ))}
          </div>
          {/* The canvas after the rail and the panel, as they sit on the screen, left to right: Tab reaches the tools and the
              panel before the plan and its section strip (AP-19). Each is placed by its own position, not by this order. */}
          <CanvasFrame.Provider value={frame}>
            <ErrorBoundary key={canvasKind === 'print' ? 'print' : 'canvas'}>{canvas}</ErrorBoundary>
          </CanvasFrame.Provider>
          {dockCol && showPanel && <DockHandle base={colBase} width={dockPanelW} />}
          {aside && Aside && (
            <ErrorBoundary variant="float">
              <Aside />
            </ErrorBoundary>
          )}
          {inspector && loaded && selPeek && <Live>{plan => <SelectionPeek plan={plan ?? loaded.plan} canDelete={!((phone && !editing) || reads)} onOpen={() => setFullFor(selection!.id)} />}</Live>}
          {inspector && loaded && !selPeek && (
            <ErrorBoundary variant="float">
              <Live>
                {plan => (
                  <Inspector
                    d={plan ? { ...loaded, plan } : loaded}
                    readOnly={(phone && !editing) || reads}
                    wide={wideInspector}
                    // A phone in View says how to Edit first; in Edit, and on a computer, where the thing is changed.
                    elsewhere={reads && editing ? changedIn(selRetaining) : undefined}
                  />
                )}
              </Live>
            </ErrorBoundary>
          )}
          {steps && loaded && (
            <ErrorBoundary variant="float">
              <StepsPanel d={loaded} phone={phone} />
            </ErrorBoundary>
          )}
          {view && !presenting && !(phone && report) && <CanvasControls canvas={canvasKind} up={view.up} run={run} />}
        </TouchCanvas.Provider>
      </main>
    </>
  )
}

/** A card of what is picked: it follows a drag as it goes, and the app round it doesn't. */
function Live({ children }: { children: (plan: Plan | null) => ReactNode }) {
  return children(useLivePlan())
}

/** Where a thing read in Review or Share is changed, and the way there with it still selected. */
function changedIn(retaining: boolean) {
  return {
    text: retaining ? 'This is for reading here. Retaining walls are changed in Design › Ground.' : 'This is for reading here. The house is changed in Design.',
    label: retaining ? 'Go to Retaining walls' : 'Go to Design',
    go: () => {
      const r = useRouter.getState().route
      if (r.kind === 'app') navigate({ ...(retaining ? groundRoute(r, 'retaining') : tabRoute(r, 'design', 'plan')), view: 'plan' })
    },
  }
}

/** The Overview's way to Check everything: one sheet at a time. */
function stepsFromOverview(setOverview: (open: boolean) => void) {
  setOverview(false)
  openSteps()
}

/** The strip and the Overview, which share the key numbers. */
function NumbersHost({
  d,
  route,
  canvasKind,
  showPanel,
  tabShows,
  overview,
  setOverview,
  run,
  phone,
  peek,
  onPeekSize,
  onPeekHeight,
}: {
  d: Loaded
  route: AppRoute
  canvasKind: 'plan' | '3d' | 'print'
  showPanel: boolean
  tabShows?: NumberId[]
  overview: boolean
  setOverview: (open: boolean) => void
  run: (a: ActionId) => void
  /** A phone: the numbers sit in a sheet at the bottom of the canvas instead of the strip. */
  phone: boolean
  peek: 'full' | 'slim' | null
  /** The sheet pulled to its line or its card; left out where it has to stay one line. */
  onPeekSize?: (size: PeekSize) => void
  onPeekHeight: (h: number) => void
}) {
  // Timed for the speed readout while it's on (src/speed/readout.ts).
  const shownStart = spanStart()
  useLayoutEffect(() => spanDone('Key numbers and checks shown', shownStart))
  // The numbers read the plan the earthworks were worked out from: a beat behind a drag, never mid-way between the two.
  const plan = useSettledPlan(d.plan)
  const all = useKeyNumbers(plan, d.survey, d.terrain, d.earth)
  // While the first outline is still open its walls' own footings aren't earthworks worth a warning:
  // the peek sheet and the Overview hold the cut and fill back too, as the strip does.
  const numbers = useMemo(() => (floorDrawn(plan) && !outlineClosed(plan) ? { ...all, earth: null, batters: null } : all), [all, plan])
  // The strip counts the site checks itself; on a phone the peek sheet says them.
  const siteChecks = useSiteWarnings().filter(w => w.severity === 'attn').length
  const checks = useChecks(plan, d.survey, d.terrain, d.earth)
  // The checks' setbacks, for the plan to draw while walls go in (U4).
  useEffect(() => keepLiveSetbacks(setbackNeeds(checks.measures, checks.pathway, checks.council)), [checks])
  const level = usePlan(s => s.activeLevel)
  const selection = usePlan(s => s.selection)
  // Nothing is counted (or warned about) until a floor is enclosed: one wall is a drawing in progress.
  const drawn = useMemo(() => floorDrawn(plan) && outlineClosed(plan), [plan])
  // The two answers people open the app for: the checks' verdict and the estimate (C02).
  const verdict = useMemo(() => checksHeadline(checks.pathway, checks.results), [checks.pathway, checks.results])
  // The plan's question list asks for the facts the checks can't work out (src/flow/questions.ts).
  const facts = drawn ? checks.counts.unknown : 0
  useEffect(() => setQuestionFacts(facts), [facts])
  const estimate = useEstimate(d)
  const cost = useMemo(() => costHeadline(estimate), [estimate])
  // The Overview is read for its numbers: they are brought up to date for it (src/speed/ask.ts).
  useEffect(() => {
    if (overview) updateIfAsked()
  }, [overview])
  // What changed after an edit is said to screen readers, once it holds still (src/a11y/announce.ts).
  useAnnounceResults(
    drawn
      ? { checks: `${verdict.name} checks: ${verdict.head}`, balance: balanceFact(numbers.earth), batters: numbers.batters ?? null, site: siteChecks }
      : null,
    projectsNow().opened?.id ?? '',
  )
  const shown: Partial<Record<NumberId, string>> = {}
  if (showPanel) for (const id of tabShows ?? []) shown[id] = 'in the panel'
  // The level chip on the plan shows the ground floor's RL while you draw on it.
  // (Site's plan has no level chip: it's the block, before the house.)
  if (!shown.ffl && canvasKind === 'plan' && route.area !== 'site' && sortedLevels(plan)[0]?.id === level) shown.ffl = 'on the plan, by the level'
  // The roof's card gives its own height: that's the building's only when the roof is its highest point.
  if (canvasKind === 'plan' && selection?.type === 'roof' && numbers.roof?.roof.id === selection.id && Math.abs(numbers.roof.height - (numbers.height ?? 0)) < 0.005) shown['roof-height'] = 'in the roof’s card'
  // Review's cost tabs have a line of their own: the estimate, per m² and quotes, on a phone too.
  if (reportsOn(route))
    return (
      <>
        <ErrorBoundary variant="inline">
          <CostsStrip d={d} route={route} shown={shown} verdict={drawn ? verdict : undefined} onOverview={() => setOverview(!overview)} overviewOpen={overview} />
        </ErrorBoundary>
        {overview && (
          <ErrorBoundary variant="float">
            <OverviewSheet numbers={numbers} stats={d.terrain.stats} verdict={drawn ? verdict : undefined} cost={cost} onBalance={() => run('balance')} onClose={() => setOverview(false)} onSteps={() => stepsFromOverview(setOverview)} />
          </ErrorBoundary>
        )}
      </>
    )
  return (
    <>
      {phone && <PausedChip float />}
      {phone ? (
        peek && (
          <PeekSheet
            numbers={numbers}
            stats={d.terrain.stats}
            title="Overview"
            slim={peek === 'slim'}
            onOpen={() => setOverview(true)}
            onSize={onPeekSize}
            onHeight={onPeekHeight}
            checks={siteChecks}
            verdict={drawn ? verdict : undefined}
            cost={drawn ? cost : undefined}
            earthworks={onGroundTabs(route)}
          />
        )
      ) : (
        <SummaryStrip
          route={route}
          // Nothing to count before a floor is drawn: no floor level of nothing, no checks all "not drawn yet".
          numbers={drawn ? numbers : null}
          emptyText={stripWaitText(plan)}
          checks={drawn ? { pathway: checks.pathway, council: checks.council, counts: checks.counts } : undefined}
          verdict={drawn ? verdict : undefined}
          cost={drawn ? cost : undefined}
          variant={route.area === 'share' ? 'share' : undefined}
          level={level}
          shown={shown}
          onBalance={() => run('balance')}
          onOverview={() => setOverview(!overview)}
          overviewOpen={overview}
        />
      )}
      {overview && (
        <ErrorBoundary variant="float">
          <OverviewSheet
            numbers={numbers}
            stats={d.terrain.stats}
            verdict={drawn ? verdict : undefined}
            cost={drawn ? cost : undefined}
            onBalance={() => run('balance')}
            onClose={() => setOverview(false)}
            onSteps={() => stepsFromOverview(setOverview)}
          />
        </ErrorBoundary>
      )}
    </>
  )
}

/** An area's More: each rare setting under its own heading, which folds; Design's rows sit under small headings (Start a plan, Lists, Settings). */
function MorePanel() {
  const route = useRouter(s => s.route)
  const focus = useRouter(s => s.focus)
  const ref = useRef<HTMLDivElement>(null)
  const area = route.kind === 'app' ? areaById(route.area) : undefined
  // Every More starts folded: each heading opens when it's wanted.
  const startsOpen = false
  const folding = useContext(FoldingContext)
  const warnings = useContext(ShellContext)?.survey?.warnings.length ?? 0

  // Scroll to the item ⌘K or a link asked for, unfold it, and flash it.
  useEffect(() => {
    if (!focus) return
    if (!isUnfolded(folding.collapsed, `more-${focus}`, startsOpen)) folding.toggle(foldKey(`more-${focus}`, startsOpen))
    const el = ref.current?.querySelector<HTMLElement>(`#more-${focus}`)
    if (el) {
      el.scrollIntoView({ block: 'start', behavior: 'smooth' })
      el.classList.remove('flash')
      void el.offsetWidth
      el.classList.add('flash')
    }
    useRouter.setState({ focus: null })
    // Only a new focus unfolds; folding it again by hand stays folded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  if (!area) return null
  // Not on a touch screen: the keyboard's list. Not when the survey came in clean: an empty warnings row (SITE-5).
  const shown = area.more.items.filter(item => !(item.action === 'keyboard-help' && isTouch()) && !(item.id === 'survey-warnings' && !warnings))
  return (
    <div ref={ref} className="more-list">
      {shown.map((item, i) => {
        const Section = MORE_SECTIONS[item.id]
        // A small heading where a group starts (Site's "Survey file", "View settings").
        const heading = item.group && item.group !== shown[i - 1]?.group ? item.group : null
        return (
          <Fragment key={item.id}>
            {(heading ?? item.heading) && <h3 className="more-group">{heading ?? item.heading}</h3>}
            <div id={`more-${item.id}`} className="more-item">
              <Panel
                id={`more-${item.id}`}
                startsOpen={startsOpen}
                title={
                  <>
                    {item.icon && <Icon name={item.icon} size={15} />} {item.label}
                  </>
                }
              >
                {Section ? <Section /> : null}
              </Panel>
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}

