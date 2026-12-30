import { useDugInNote } from './grading/dugIn'
import { ProjectCopyKeeper } from './desktop/DesktopPanel'
import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCheckTrees } from './checks/siteTrees'
import { planWallSuggestions } from './grading/walls'
import { FoldingContext } from './components/folding'
import { PlanEditor } from './components/PlanEditor'
import { GroundReadout } from './components/GroundReadout'
import { pointAtGround } from './components/groundPointed'
import { siteSolidOf, useBuiltSite } from './lib/builtSite'
import { letGoIn } from './look/letGo'
import { CUT_RGB, FILL_RGB, RAMP_CSS, REFERENCE_POINT, rgbCss, SPOT_LEVEL, WORKS_GROUND_RGB } from './lib/colors'
import { MORE } from './nav/menu'
import { canvasOf, formatHash, NEW_PROJECT, pageOf, PROJECTS, ARCHIVED_PROJECTS, resumeRoute, tabRoute } from './nav/route'
import { hasAppHistory, navigate, startRouter, useRouter } from './nav/router'
import { onGroundTabs, useParts } from './shell/parts'
import { upBearing } from './lib/orientation'
import { loadView, saveView, type ViewSettings } from './lib/storage'
import type { LayerRole } from './lib/survey'
import { buildSiteSolid, type SiteSolid } from './lib/terrainMesh'
import { emptyPlan } from './plan/model'
import { defaultPlacement } from './plan/placement'
import { useSettledPlan } from './plan/settled'
import { usePlan } from './plan/store'
import { migrateStoredStreetSide } from './plan/streetSide'
import { startToolDefaults } from './plan/toolDefaults'
import { startCostRecords } from './costs/persist'
import { startMapRecords } from './map/store'
import { useAerialGround } from './map/aerialGround'
import { setEarthSite, useEarthAway } from './plan/earthAway'
import type { PrintInput } from './print/build'
import { loadPrintPrefs, savePrintPrefs, type PrintPrefs } from './print/prefs'
import { usePrintModel } from './print/usePrintModel'
import { ensureProjects, projectActions, projectsNow, useProjectsState, useProjectSite } from './projects'
import { printFor, viewFor, viewToSave } from './projects/prefs'
import { AppShell } from './shell/AppShell'
import type { ShellData } from './shell/context'
import { connectHost, openFile, setOpenSite } from './safety/flows'
import { ColumnsSheet } from './formats/ColumnsSheet'
import { SafetyLayer } from './safety/SafetyLayer'
import { sayFileError } from './safety/surveyor'
import { dismissToast, pickFile, showToast } from './safety/store'
import { useSiteFeatures } from './site/store'
import { useSiteSource } from './site/sync'
import { SketchChip } from './start/SketchNotice'
import { DemChip } from './map/DemNotes'
import { isSketch } from './start/sketch'
import { lazily, warmParts } from './shell/lazily'
import { usePageTitle } from './a11y/title'
import { usePhone } from './phone/device'
import { ErrorBoundary } from './shell/ErrorBoundary'

// The 3D view and the print preview bring the 3D engine with them, a third of the app: fetched when
// one is first asked for, never ahead, so a visit that only drafts on the plan never loads or runs it.
const SiteView = lazy(() => import('./components/SiteView').then(m => ({ default: m.SiteView })))
const PrintPreview = lazy(() => import('./components/PrintPreview').then(m => ({ default: m.PrintPreview })))

// The pages outside a project are fetched when one is first shown (src/shell/lazily.tsx), so a
// visit that goes straight to the plan never carries them.
const StartScreen = lazily(() => import('./start/StartScreen').then(m => m.StartScreen), null)
const LegalPage = lazily(() => import('./legal/LegalPage').then(m => m.LegalPage), null)
const ProjectsHome = lazily(() => import('./projects/ProjectsHome').then(m => m.ProjectsHome), null)
const ProjectsSearch = lazily(() => import('./shell/ProjectsSearch').then(m => m.ProjectsSearch), null)

/** What shows for the moment the 3D engine takes to arrive, the first time. */
const opening3d = (
  <div className="problem" role="status">
    <p className="muted">Opening the 3D view…</p>
  </div>
)

/** Over the plan while the 3D view is built the first time: the page still answers meanwhile. */
const building3d = (
  <div className="building-3d">
    <p role="status">Building the 3D view…</p>
  </div>
)

/** The finished ground's solid for each earthworks result, on the site it was made for (dropped with the result). */
const earthSolids = new WeakMap<object, { site: object; solid: SiteSolid }>()

/**
 * Open a file from Share › Send and comments: one Open, so a project file opens as a new project after a
 * light review, and a survey or plan goes the way Open takes it.
 */
const openAnyFile = (file: File) => {
  openFile(file).catch(sayFileError)
}

/** Replace survey: choose the new DXF; a review shows how the block and house will line up before anything changes. */
const replaceSurvey = () => pickFile('survey')

export default function App() {
  // Everything below works on the current project, read through the project store: only the parts
  // used here, so an autosave (a new list) doesn't draw the whole app, plan and all, again.
  const opened = useProjectsState(s => s.opened)
  const ready = useProjectsState(s => s.ready)
  const anyProjects = useProjectsState(s => s.list.length > 0)
  const saveError = useProjectsState(s => s.saveError)
  const memoryOnly = useProjectsState(s => s.memoryOnly)
  useEffect(() => {
    void ensureProjects()
  }, [])
  const project = opened?.survey ?? null
  const openedId = opened?.id ?? null
  const [view, setView] = useState<ViewSettings>(loadView)
  const [cameraKey, setCameraKey] = useState(0)
  const compassRef = useRef<HTMLDivElement>(null)
  const [printPrefs, setPrintPrefs] = useState(loadPrintPrefs)
  // The tools' settings for what they draw next, kept with each project.
  useEffect(() => startToolDefaults(), [])
  // Costs (choices, rates and quotes), kept with each project.
  useEffect(() => startCostRecords(), [])
  useEffect(() => startMapRecords(), [])
  // Where you are lives in the address (src/nav): the area, tab, view, level and selection.
  const route = useRouter(s => s.route)
  // The browser tab says the tab, area and project (src/a11y/title.ts).
  usePageTitle()
  useEffect(() => {
    // `?projects` is the easy link to the Projects home.
    if (!location.hash && new URLSearchParams(location.search).has('projects')) history.replaceState(history.state, '', formatHash(PROJECTS))
    return startRouter()
  }, [])
  // What the canvas shows: the plan, the 3D view or the print preview, as the route says.
  const mode = route.kind === 'app' ? canvasOf(route) : 'plan'

  // The Projects home and the start screen for a new project have addresses of their own.
  const page: 'app' | 'projects' | 'new' = route.kind === 'projects' ? (route.show === 'new' ? 'new' : 'projects') : 'app'
  const showArchived = route.kind === 'projects' && route.show === 'archived'
  // With a project open and the page settled, every panel, sheet and page that is fetched when
  // first opened is fetched ahead, one at a time in quiet moments. Not the 3D engine: it's loaded
  // only when the 3D view is asked for.
  useEffect(() => {
    if (!openedId) return
    const t = setTimeout(() => void warmParts(), 2500)
    return () => clearTimeout(t)
  }, [openedId])

  // Once the 3D view has been opened it is kept, asleep, while the plan shows, so coming back to it
  // is at once (not on a phone, where the memory is better spent, nor behind the print preview,
  // which has a 3D canvas of its own).
  const phoneSized = usePhone()
  const [seen3d, setSeen3d] = useState<string | null>(null)
  const can3d = !!openedId && page === 'app' && !phoneSized && mode !== 'print'
  if (can3d && mode === '3d' && seen3d !== openedId) setSeen3d(openedId)
  if (!can3d && seen3d !== null) setSeen3d(null)
  const keep3d = can3d && seen3d === openedId
  // …but not for ever: left unseen behind the plan for a few minutes it is let go, renderer, ground,
  // house and textures, and the next look at 3D builds it again (src/look/letGo.ts).
  const letGo = letGoIn(keep3d, mode === '3d')
  useEffect(() => {
    if (letGo === null) return
    const t = setTimeout(() => setSeen3d(null), letGo)
    return () => clearTimeout(t)
  }, [letGo])
  // The 3D view is built (out of sight, a part at a time) when it's first asked for, and shown once
  // it has drawn: until then the plan stays, with a note (src/components/SiteView.tsx).
  const sceneKey = `${openedId}:${cameraKey}`
  const [ready3d, setReady3d] = useState<string | null>(null)
  const scene3d = mode === '3d' || keep3d
  if (!scene3d && ready3d !== null) setReady3d(null)
  const building = mode === '3d' && ready3d !== sceneKey

  const toProjects = (archived = false, replace = false) => navigate(archived ? ARCHIVED_PROJECTS : PROJECTS, { replace })
  const toNewProject = () => navigate(NEW_PROJECT)
  /** Into the project that is open now, back where it was left (Design › Plan for a new one). */
  const toProject = (replace = false) => navigate(resumeRoute(projectsNow().opened?.prefs.place), { replace })
  // With no project open, a project's address (a first visit's, or an old bookmark's) becomes the
  // start screen's or the Projects home's own, so the address always says what is on screen (LD-31).
  const nowhere = ready && !openedId && route.kind === 'app'
  useEffect(() => {
    if (nowhere) navigate(projectsNow().list.length ? PROJECTS : NEW_PROJECT, { replace: true })
  }, [nowhere])
  // An address that names no page here still opens somewhere sensible; say so once (LF-31).
  const lost = useRouter(s => s.lost)
  // The note is about the page it landed on: going on to another page takes it away.
  const lostNote = useRef<{ id: number; at: string } | null>(null)
  const onPage = pageOf(route)
  useEffect(() => {
    if (lost) lostNote.current = { id: showToast({ text: 'That page isn’t here. This is the nearest one.' }), at: pageOf(useRouter.getState().route) }
  }, [lost])
  useEffect(() => {
    const note = lostNote.current
    if (note && note.at !== onPage) {
      dismissToast(note.id)
      lostNote.current = null
    }
  }, [onPage])

  // Each project remembers the area, tab, view and level it was last on.
  const place = route.kind === 'app' ? formatHash({ ...route, sel: undefined }) : null
  const placeOwner = useRef(openedId)
  useEffect(() => {
    // The address showing as another project opens is the last one's place, not this one's.
    if (placeOwner.current !== openedId) {
      placeOwner.current = openedId
      return
    }
    if (!place || !openedId || projectsNow().opened?.prefs.place === place) return
    void projectActions.savePrefs({ place })
  }, [place, openedId])

  // Each project opens with its own last view and print settings.
  const [prefsFor, setPrefsFor] = useState<string | null>(null)
  if (openedId && prefsFor !== openedId) {
    setPrefsFor(openedId)
    setView(v => ({ ...viewFor(opened?.prefs, loadView()), collapsed: v.collapsed }))
    setPrintPrefs(printFor(opened?.prefs, loadPrintPrefs()))
  }

  const { layers, site } = useBuiltSite(project)
  // The solid block for the 3D view: made only once the 3D view is asked for.
  const siteSolid = useMemo(() => (scene3d && site ? siteSolidOf(site) : null), [scene3d, site])
  const plan = usePlan(s => s.plan)
  // The earthworks, the checks and the key numbers follow a drag a beat behind (src/plan/settled.ts).
  const calcPlan = useSettledPlan(plan)
  // Worked out on a background worker after the first (src/plan/earthAway.ts).
  const earthSurvey = site?.survey ?? null
  const earthTerrain = site?.terrain ?? null
  useLayoutEffect(() => {
    setEarthSite(earthSurvey, earthTerrain)
    return () => setEarthSite(null, null)
  }, [earthSurvey, earthTerrain])
  const earth = useEarthAway(earthTerrain)
  // Placing or changing a pool or tank says what it digs (src/grading/dugIn.ts).
  useDugInNote(calcPlan, earth)
  useSiteSource(project, site?.survey ?? null, site?.terrain?.grid, earth && earth.result.cut + earth.result.fill > 0.01 ? earth.result.grid : null)

  // The aerial photo on the 3D ground, once the block is on the map (Site › Map; the Show menu turns it off).
  const aerial = useAerialGround(site?.survey?.origin, site?.terrain?.grid, mode === '3d' && view.showAerial !== false)

  // In 3D, show the finished ground once there is any cut or fill.
  const showEarth = mode === '3d' && view.showEarthworks && !!earth && earth.result.cut + earth.result.fill > 0.01
  // The one made for these earthworks is kept, so going to the plan and back to 3D with nothing changed doesn't make it again.
  const earthSolid = useMemo(() => {
    if (!showEarth || !earth || !site?.survey || !site.terrain) return null
    const kept = earthSolids.get(earth)
    if (kept && kept.site === site) return kept.solid
    let min = Infinity
    for (const z of earth.result.grid.z) min = Math.min(min, z)
    const base = Math.min(Math.floor(site.terrain.stats.minRL) - 1, Math.floor(min) - 1)
    const solid = buildSiteSolid(earth.result.grid, site.survey.boundary, base, earth.strips)
    earthSolids.set(earth, { site, solid })
    return solid
  }, [showEarth, earth, site])

  // The walls the earthworks suggest or imply, as ghosts in 3D beside the cut and fill (NU-15).
  const trees = useCheckTrees()
  const suggestedNow = useMemo(() => (earthSolid && calcPlan && site?.survey ? planWallSuggestions(calcPlan, site.survey, earth, trees) : undefined), [earthSolid, calcPlan, site, earth, trees])
  // The same walls worked out again for an edit that doesn't move them are the ones the 3D view has: not built again.
  const [keptWalls, keepWalls] = useState({ from: suggestedNow, walls: suggestedNow })
  if (keptWalls.from !== suggestedNow) keepWalls({ from: suggestedNow, walls: JSON.stringify(keptWalls.walls) === JSON.stringify(suggestedNow) ? keptWalls.walls : suggestedNow })
  const suggested = keptWalls.from === suggestedNow ? keptWalls.walls : suggestedNow

  // The print parts, made only while Share › 3D print is open.
  const allSiteFeatures = useSiteFeatures()
  const siteFeatures = printPrefs.settings.siteFeatures ? allSiteFeatures : undefined
  const printInput = useMemo<PrintInput | null>(
    () => (plan && site?.survey && site.terrain ? { plan, survey: site.survey, ground: earth?.result.grid ?? site.terrain.grid, features: siteFeatures } : null),
    [plan, site, earth, siteFeatures],
  )
  const printNow = usePrintModel(printInput, printPrefs.settings, mode === 'print')
  // One value while the model, its error and whether it's being made stay the same (lag-03).
  const print = useMemo(() => ({ model: printNow.model, error: printNow.error, busy: printNow.busy }), [printNow.model, printNow.error, printNow.busy])
  const changePrintPrefs = (patch: Partial<PrintPrefs>) => {
    const next = { ...printPrefs, ...patch }
    setPrintPrefs(next)
    savePrintPrefs(next, next.settings.line !== printPrefs.settings.line)
    void projectActions.savePrefs({ print: next })
  }
  // Assembled or Apart in the print preview, remembered with the other print settings.
  const apart = !!printPrefs.apart
  const setApart = (on: boolean) => {
    if (on !== apart) changePrintPrefs({ apart: on })
  }
  // Setbacks on the plan: always in Design › Ground › Place, elsewhere when the plan's key switches them on.
  const inEarthworks = onGroundTabs(route)
  const groundPart = useParts(s => s.ground)
  const placing = inEarthworks && route.kind === 'app' && route.tab === 'ground' && groundPart === 'place'

  // A project with no plan yet starts an empty one on its block (saved to that project).
  useEffect(() => {
    if (!openedId || plan || !site?.survey || !site.terrain) return
    usePlan.getState().load(emptyPlan(defaultPlacement(site.survey, site.terrain)))
  }, [openedId, plan, site])

  // An older project's street side, kept by its 3D view on this device, becomes its plan's (once).
  useEffect(() => {
    if (openedId && plan && project && site?.survey && plan.checks?.frontEdge === undefined) migrateStoredStreetSide(openedId, project, site.survey.boundary)
  }, [openedId, plan, project, site])

  // The card on the Projects home shows this site's area and outline.
  const siteSummary = useMemo(
    () => (site?.survey && site.terrain ? { boundary: site.survey.boundary, origin: site.survey.origin, area: site.terrain.stats.area } : null),
    [site],
  )
  useProjectSite(siteSummary)

  const builtSite = useMemo(() => (site?.survey && site.terrain ? { survey: site.survey, terrain: site.terrain } : null), [site])
  useEffect(() => setOpenSite(builtSite), [builtSite])

  const changeRole = useCallback(
    (layer: string, role: LayerRole) => {
      if (!project) return
      void projectActions.saveSurvey({ ...project, roles: { ...project.roles, [layer]: role } })
    },
    [project],
  )

  const changeView = useCallback((v: ViewSettings) => {
    setView(v)
    saveView(v)
    void projectActions.savePrefs({ view: viewToSave(v) })
  }, [])

  const toggleFold = (id: string) =>
    changeView({ ...view, collapsed: view.collapsed.includes(id) ? view.collapsed.filter(x => x !== id) : [...view.collapsed, id] })
  // The 3D view turns its camera to a new Top of view itself (src/components/SiteView.tsx).
  const changeUp = useCallback((up: 'house' | number) => changeView({ ...view, up }), [view, changeView])

  // What the frame and the folds are handed stays one value while what it holds stays the same:
  // everything that reads it, and the kept 3D view's canvas, would otherwise be drawn again on
  // every step of a drag (lag-03). So each thing they can do is one function for the life of the
  // app, which does the latest of its kind.
  const doing = { changeRole, changeView, changeUp, changePrintPrefs, openAnyFile, replaceSurvey, toggleFold }
  const latest = useRef(doing)
  useLayoutEffect(() => {
    latest.current = doing
  })
  const [does] = useState(() => ({
    onRoleChange: (layer: string, role: LayerRole) => latest.current.changeRole(layer, role),
    changeView: (v: ViewSettings) => latest.current.changeView(v),
    changeUp: (up: 'house' | number) => latest.current.changeUp(up),
    resetCamera: () => setCameraKey(k => k + 1),
    changePrintPrefs: (patch: Partial<PrintPrefs>) => latest.current.changePrintPrefs(patch),
    openProject: (file: File) => latest.current.openAnyFile(file),
    replaceSurvey: () => latest.current.replaceSurvey(),
    toggle: (id: string) => latest.current.toggleFold(id),
  }))
  const folding = useMemo(() => ({ collapsed: view.collapsed, toggle: does.toggle }), [view.collapsed, does])
  const shellSurvey = site?.survey ?? null
  const shellTerrain = site?.terrain ?? null
  const siteError = site?.error ?? null
  const shellData = useMemo<ShellData | null>(
    () =>
      project && {
        project,
        layers,
        onRoleChange: does.onRoleChange,
        survey: shellSurvey,
        terrain: shellTerrain,
        siteError,
        earth,
        view,
        changeView: does.changeView,
        changeUp: does.changeUp,
        resetCamera: does.resetCamera,
        printPrefs,
        changePrintPrefs: does.changePrintPrefs,
        print,
        openProject: does.openProject,
        replaceSurvey: does.replaceSurvey,
      },
    [project, layers, shellSurvey, shellTerrain, siteError, earth, view, printPrefs, print, does],
  )

  /** Check the layers, after an import: Site › More › Survey layers (going to it there unfolds it). */
  const toLayers = () => navigate(tabRoute(useRouter.getState().route, 'site', MORE), { focus: 'survey-layers' })

  // The file actions (src/safety) open projects and read the site the app has built.
  useEffect(() => connectHost({ toProject: replace => toProject(replace ?? page !== 'app'), toLayers }))

  // About, Privacy, Terms and How accurate is this? need no project and no sign-in, so they show first.
  const toApp = () => (openedId ? toProject() : toProjects())
  if (route.kind === 'page')
    return (
      <>
        {/* Back stays in the app: opened straight from a link (a PDF, an email, a new tab) it goes to the project or Projects. */}
        <LegalPage page={route.page} onBack={() => (hasAppHistory() ? history.back() : toApp())} onHome={toApp} />
        <SafetyLayer />
      </>
    )
  if (!ready) return null
  const home = () => (
    <>
      <ProjectsHome archived={showArchived} onFilterChange={a => toProjects(a)} onOpen={() => toProject()} onNew={toNewProject} />
      {/* Ctrl+K here finds a project by its name (LF-31). */}
      <ProjectsSearch onOpen={id => void projectActions.open(id).then(() => toProject())} />
    </>
  )
  // The review sheet, the Undo toast and the one file picker, over every screen.
  const alone = (screen: ReactNode) => (
    <>
      {screen}
      <SafetyLayer />
      <ColumnsSheet />
    </>
  )
  // The start screen shows alone until a site exists, real or sketched. Back and Esc leave it
  // whenever there is anywhere to go; a first visit has nowhere else, and needs nowhere.
  const somewhere = anyProjects || !!openedId
  if (page === 'new') return alone(<StartScreen into="new" onCancel={somewhere ? () => toProjects(false, true) : undefined} cancelLabel="All projects" />)
  // Nothing open: pick a project, or (on a first visit) start the first one.
  if (!openedId) return alone(page === 'projects' || anyProjects ? home() : <StartScreen into="new" />)
  // The home is one page whether a project is open or not, so archiving the open one doesn't
  // change its layout; it has a way back to the project open now.
  if (page === 'projects') return alone(home())
  // A project with no site yet (never a project with one): its start screen, with the way out.
  if (!project || !shellData) return alone(<StartScreen into="current" onCancel={() => toProjects()} cancelLabel="All projects" />)

  // The plan, the 3D site or the print preview, in the middle of the frame.
  const canvas = (
    <>
      {isSketch(project) && mode !== 'print' && <SketchChip />}
      {project.dem && mode !== 'print' && <DemChip in3d={mode === '3d'} />}
      {(saveError || memoryOnly) && (
        <p className="bhp-save-problem" role="status">
          {memoryOnly
            ? 'This browser isn’t saving. Download a project file to keep your work.'
            : 'Your last change hasn’t saved yet. It’s kept and will be tried again.'}
        </p>
      )}
      {site?.survey && site.terrain && (mode === 'plan' || building) ? (
        plan ? (
          // A boundary of its own, as the 3D view has: a bug in the plan leaves 3D to switch to, and the plan tries again on the way back.
          <ErrorBoundary key="plan">
            <PlanEditor
              survey={site.survey}
              terrain={site.terrain}
              up={view.up}
              onUpChange={changeUp}
              showGround={view.planGround}
              onShowGroundChange={planGround => changeView({ ...view, planGround })}
              earth={earth}
              viewKey={openedId}
              // In Earthworks the boundary distances are Place's: shown there, and not repeated as a Key switch on its other tabs.
              showSetbacks={placing || (view.planSetbacks && !inEarthworks)}
              setbacksSwitch={placing || inEarthworks ? undefined : { on: view.planSetbacks, onChange: planSetbacks => changeView({ ...view, planSetbacks }) }}
              earthworks={inEarthworks}
              surveyed={!isSketch(project) && !project.dem}
            />
          </ErrorBoundary>
        ) : null
      ) : site?.survey && site.terrain && mode === 'print' ? (
        // Keyed so React doesn't reuse the 3D view's overlays, which the 3D view turns by hand.
        <Fragment key="print">
          {print.model && print.model.parts.length > 0 ? (
            <Suspense fallback={opening3d}>
              <PrintPreview model={print.model} apart={apart} />
            </Suspense>
          ) : (
            <div className="problem">
              <p>{print.error ?? (print.model ? 'There is nothing to print yet.' : 'Building the print parts…')}</p>
            </div>
          )}
          <div className="print-actions">
            <div className="segmented" role="group" aria-label="Show the parts">
              <button className={apart ? '' : 'on'} aria-pressed={!apart} onClick={() => setApart(false)}>
                Assembled
              </button>
              <button className={apart ? 'on' : ''} aria-pressed={apart} onClick={() => setApart(true)}>
                Apart
              </button>
            </div>
          </div>
          <div className="print-key">
            <span>
              <i className="swatch kind-terrain" /> Terrain
            </span>
            <span>
              <i className="swatch kind-floor" /> Floors
            </span>
            <span>
              <i className="swatch kind-roof" /> Roof
            </span>
          </div>
          <div className="readout">
            <span>
              <b>1:{printPrefs.settings.scale}</b>
            </span>
            {print.model && (
              <span>
                {print.model.parts.length} part{print.model.parts.length === 1 ? '' : 's'}
              </span>
            )}
            <span className="muted">
              {print.busy ? 'Updating…' : 'Millimetres as printed.'}
              <span className="controls-hint"> Drag to orbit, scroll to zoom, right-drag to pan.</span>
            </span>
          </div>
        </Fragment>
      ) : null}
      {site?.survey && site.terrain && building && (earthSolid ?? siteSolid) && building3d}
      {site?.survey && site.terrain && scene3d && (earthSolid ?? siteSolid) ? (
        // A boundary of its own: a bug in the kept 3D view never takes the plan down with it.
        <ErrorBoundary key="3d" quiet={mode !== '3d'}>
          <Suspense fallback={null}>
          <SiteView
            key={sceneKey}
            // While the plan shows, the 3D view waits as it was (C: src/components/SiteView.tsx).
            // Asked for the first time, it builds out of sight and says when it's ready.
            asleep={mode !== '3d'}
            onReady={() => setReady3d(sceneKey)}
            survey={site.survey}
            terrain={site.terrain}
            solid={(earthSolid ?? siteSolid)!}
            ground={earthSolid && earth ? earth.result.grid : site.terrain.grid}
            cutFill={!!earthSolid}
            suggested={suggested}
            view={view}
            onHover={pointAtGround}
            compassRef={compassRef}
            plan={plan}
            upBearing={upBearing(view.up, plan?.placement.rotation ?? 0)}
            aerial={aerial}
          />
          </Suspense>
          {mode === '3d' && !building && (
            <>
          <div className="compass" aria-label="North arrow">
            <div ref={compassRef} className="needle">
              <span>N</span>
            </div>
          </div>
          <div className="legend" aria-label="Key">
            {/* With the cut and fill shown the ground is plain, so the height ramp's key goes too (NU-15). */}
            {/* …and on flat ground (a sketch block) a ramp from one RL to the same RL says nothing (U13). */}
            {!earthSolid && site.terrain.stats.maxRL - site.terrain.stats.minRL >= 0.05 && (
              <div className="legend-ramp">
                <div className="ramp" style={{ background: RAMP_CSS }} />
                <div className="ramp-labels">
                  <span>RL {site.terrain.stats.maxRL.toFixed(2)}</span>
                  <span>RL {site.terrain.stats.minRL.toFixed(2)}</span>
                </div>
              </div>
            )}
            <ul className="legend-key">
              {showEarth && (
                <>
                  <li>
                    <i style={{ background: rgbCss(WORKS_GROUND_RGB) }} /> Ground left as it is
                  </li>
                  {suggested?.some(s => !s.step) && (
                    <li>
                      <i style={{ background: '#a85f00', opacity: 0.55 }} /> Retaining wall suggested, not added yet
                    </li>
                  )}
                  <li>
                    <i style={{ background: rgbCss(CUT_RGB) }} /> Cut
                  </li>
                  <li>
                    <i style={{ background: rgbCss(FILL_RGB) }} /> Fill
                  </li>
                </>
              )}
              {view.showContours && (
                <li>
                  {/* A file of spot levels only: the contours are the app's, drawn from them (src/lib/madeContours.ts). */}
                  <i className="line" /> {site.survey.madeContours ? 'Contour, worked out from the spot levels, not surveyed' : 'Contour'}
                </li>
              )}
              {view.showLevels && (
                <li>
                  <i className="dot" style={{ background: SPOT_LEVEL }} /> Spot level
                </li>
              )}
              {view.showReference && (
                <li>
                  <i className="dot" style={{ background: REFERENCE_POINT }} /> Reference point
                </li>
              )}
            </ul>
          </div>
          <GroundReadout />
            </>
          )}
        </ErrorBoundary>
      ) : site?.survey && site.terrain ? null : (
        <div className="problem">
          <p>{site?.error ?? 'This survey could not be read.'}</p>
          <p className="muted">Check the survey layers under Site › More, or replace the survey.</p>
        </div>
      )}
    </>
  )

  return (
    <FoldingContext.Provider value={folding}>
      <SafetyLayer />
      <ColumnsSheet />
      <ProjectCopyKeeper projectId={openedId} />
      <AppShell canvas={canvas} data={shellData} />
    </FoldingContext.Provider>
  )
}
