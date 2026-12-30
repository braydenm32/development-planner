// What the menu's actions do. Each calls the same code as its button in a panel, with the
// same review steps; ⌘K, the summary strip and the project menu all come here.

import { cloudActions } from '../cloud/state'
import { askBalance } from '../grading/balanceAsk'
import { downloadPlan, startNewPlan } from '../components/planFile'
import type { ModelFormat } from '../export/files'

// What writes the files (the plan set, the DA pack, the print parts, the DXF and 3D models) and
// the example are fetched the first time one is asked for, so the app's frame doesn't carry them.
const printFiles = () => import('../components/printFiles')
const exportFiles = () => import('../export/files')

const MODEL_ACTION: Record<'download-glb' | 'download-obj' | 'download-dae' | 'download-ifc' | 'download-model-stl', ModelFormat> = {
  'download-glb': 'glb',
  'download-obj': 'obj',
  'download-dae': 'dae',
  'download-ifc': 'ifc',
  'download-model-stl': 'stl',
}
import { startContourPick } from '../flow/store'
import { showHintsAgain } from '../guide/hints'
import { WORDS_ID } from '../guide/sections'
import { openGuide } from '../guide/store'
import { startGuide } from '../firsthouse/go'
import type { ActionId } from '../nav/menu'
import { NEW_PROJECT, pageRoute, PROJECTS, tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'
import { usePlan, type Tool } from '../plan/store'
import { zoomPlan } from '../plan/viewMemory'
import { dismissToast, pickFile, said, showToast } from '../safety/store'
import { beginSectionLine } from '../sections/SectionMarks'
import { setStripOpen, toggleStrip } from '../sectionStrip/store'
import { beginBrush } from '../grading/store'
import type { ShellData } from './context'
import { openKeyboardHelp, openMovedSheet, openSpeedSheet } from './keyboardHelpStore'
import { toggleDocked, useDock } from './dock'
import { openSteps } from '../steps/store'
import { setWallMode } from '../plan/wallMode'
import { undoTarget } from './undoTarget'
import { ownCanvas, OWN_VIEW, pickTool, planShowing, showPlan, switchView } from './useSite'
import { walkThrough } from '../walk/start'
import { openPhotoView } from '../photoview/store'

export interface ActionContext {
  shell: ShellData
  /** Say what happened, briefly. */
  toast: (msg: string) => void
  openOverview: () => void
}

/** Whether this area has the live section under its plan: Design. */
const stripArea = (r = useRouter.getState().route): boolean => r.kind === 'app' && r.area === 'design'

/** Run an action. Returns false when it can't run yet (nothing loaded). A file is written a moment later, and says so itself. */
export function runAction(a: ActionId, c: ActionContext): boolean {
  const st = usePlan.getState()
  const { shell } = c
  const plan = st.plan

  if (a.startsWith('tool:')) {
    pickTool(a.slice(5) as Tool)
    return true
  }
  if (a.startsWith('term:')) {
    openGuide(`term-${a.slice(5)}`)
    return true
  }

  switch (a) {
    // The same history as the top bar's buttons (./undoTarget.ts).
    case 'undo':
      undoTarget('undo').undo()
      return true
    case 'redo':
      undoTarget('redo').redo()
      return true
    case 'view-plan':
    case 'view-3d':
      // Share › 3D print has a view of its own: the switch stays on the tab and says so (SHELL-9).
      if (ownCanvas()) {
        const view = a === 'view-plan' ? 'plan' : '3d'
        const leave = () => {
          dismissToast(id)
          switchView(view)
        }
        const id = showToast({ text: `${OWN_VIEW}.`, link: { label: view === 'plan' ? 'Leave for the plan' : 'Leave for the 3D view', go: leave } })
      } else switchView(a === 'view-plan' ? 'plan' : '3d')
      return true
    case 'overview':
      c.openOverview()
      return true
    case 'keyboard-help':
      openKeyboardHelp()
      return true
    // Help › Speed: a sheet over whatever is open (./SpeedSheet.tsx).
    case 'speed':
      openSpeedSheet()
      return true
    // Help › What has moved (./MovedSheet.tsx).
    case 'moved':
      openMovedSheet()
      return true
    // Check everything: the six steps, beside the plan (src/steps).
    case 'check-everything':
      openSteps()
      return true
    // Balance shows what it would move first (Design › Ground › Cut and fill); its own button moves the floor.
    case 'balance': {
      if (!shell.earth?.platforms.length) {
        c.toast('Draw walls on the lowest level, or a concrete slab, to see cut and fill.')
        return false
      }
      askBalance()
      return true
    }
    case 'projects':
      navigate(PROJECTS)
      return true
    case 'new-project':
      navigate(NEW_PROJECT)
      return true
    case 'open-example':
      void import('../example/open').then(m => m.openExample())
      return true
    case 'first-house':
      startGuide()
      return true
    case 'guide':
      openGuide()
      return true
    case 'glossary':
      openGuide(WORDS_ID)
      return true
    // Tips hidden one by one, or all at once, come back; the plan shows where they are.
    case 'plan-tips':
      showHintsAgain()
      if (!planShowing()) showPlan()
      c.toast('Tips on the plan are back on.')
      return true
    // The pages about the app open on their own; Back returns to the project.
    case 'about':
    case 'privacy':
    case 'terms':
    case 'accuracy':
      navigate(pageRoute(a))
      return true
    // Sign in, or the account when signed in. A copy of the app with no cloud (GitHub Pages) says so.
    case 'cloud':
      void cloudActions.openHome().then(ok => ok || c.toast('Signing in isn’t available here: this copy of the planner saves projects in this browser only.'))
      return true
    case 'fit-house':
    case 'fit-block':
      // Fit the plan where it shows; from the 3D view, go to it.
      if (!planShowing()) showPlan()
      st.requestFit(a === 'fit-block' ? 'block' : 'house')
      return true
    case 'zoom-in':
    case 'zoom-out':
      // On the plan; from elsewhere, it shows the plan where it was left.
      if (!planShowing()) showPlan()
      else zoomPlan(a === 'zoom-in' ? 1 : -1)
      return true
    case 'north-up':
      shell.changeUp(shell.view.up === 0 ? 'house' : 0)
      return true
    case 'reset-camera':
      shell.resetCamera()
      return true
    case 'walk-through':
      walkThrough()
      return true
    case 'photo-view':
      openPhotoView()
      return true
    // A picture of whichever canvas is showing.
    case 'save-picture':
      if (plan)
        void exportFiles()
          .then(f => f.savePicture(plan, planShowing() ? 'plan' : '3d'))
          .then(
            err => {
              if (err) c.toast(err)
            },
            err => c.toast(said(err, 'The picture could not be made.')),
          )
      return !!plan
    // One Open: a survey, a project file or a plan, each going its own way after a review.
    case 'open-file':
    case 'open-project':
      pickFile('any')
      return true
    case 'import-plan':
      pickFile('plan')
      return true
    case 'replace-survey':
      shell.replaceSurvey()
      return true
    case 'dock-panels':
      toggleDocked()
      c.toast(useDock.getState().docked ? 'Panels docked beside the plan. On a small window or a phone they still float.' : 'Panels float over the plan again.')
      return true
  }

  // The rest need the survey and the plan.
  if (!plan || !shell.survey || !shell.terrain) {
    c.toast('That needs the survey and the plan, which are still loading.')
    return false
  }
  switch (a) {
    case 'download-pdf': {
      const { survey, terrain, earth, view, printPrefs } = shell
      void printFiles()
        .then(f => f.toastDownloaded(f.savePlansPdf({ plan, survey, terrain, earth, up: view.up, ...f.pdfChoices(printPrefs) })))
        .catch(err => c.toast(said(err, 'The plans could not be drawn.')))
      return true
    }
    case 'download-da-pack': {
      const { survey, terrain, earth, view, printPrefs } = shell
      void printFiles()
        .then(f => f.toastDownloaded(f.saveDaPack({ plan, survey, terrain, earth, up: view.up, ...f.pdfChoices(printPrefs) })))
        .catch(err => c.toast(said(err, 'The DA pack could not be drawn.')))
      return true
    }
    case 'download-dxf': {
      const { survey, terrain, earth } = shell
      void Promise.all([printFiles(), exportFiles()])
        .then(([p, f]) => p.toastDownloaded(f.saveDxf({ plan, survey, terrain, earth })))
        .catch(err => c.toast(said(err, 'The DXF could not be written.')))
      return true
    }
    case 'download-schedule':
      void exportFiles().then(
        f => f.saveScheduleCsv(plan),
        err => c.toast(said(err, 'The schedule could not be written.')),
      )
      return true
    case 'download-glb':
    case 'download-obj':
    case 'download-dae':
    case 'download-ifc':
    case 'download-model-stl': {
      const { survey, terrain, earth } = shell
      void Promise.all([printFiles(), exportFiles()])
        .then(async ([p, f]) => p.toastDownloaded(await f.saveModel({ plan, survey, terrain, earth, format: MODEL_ACTION[a] })))
        .catch(err => c.toast(said(err, 'The 3D model could not be made.')))
      return true
    }
    case 'download-3mf':
    case 'download-stls': {
      const { printPrefs, print } = shell
      // The parts are made only while their tab is open (App.tsx): from anywhere else, go there first.
      const at = useRouter.getState().route
      if (!print.model && at.kind === 'app' && !(at.area === 'share' && at.tab === '3d-print')) {
        navigate(tabRoute(at, 'share', '3d-print'))
        c.toast(`The print parts are made here. Press ${a === 'download-3mf' ? 'Download 3MF' : 'Download STLs'} once they show.`)
        return true
      }
      const waiting = () => c.toast(print.error ?? 'The print parts are still being made. Try again in a moment.')
      void printFiles().then(f => {
        if (!(a === 'download-3mf' ? f.save3mf : f.saveStls)({ plan, settings: printPrefs.settings, print })) waiting()
      }, waiting)
      return true
    }
    case 'save-project': {
      const { project } = shell
      void printFiles()
        .then(f => f.saveProjectFile(project, plan))
        .catch(err => c.toast(said(err, 'The project file could not be written.')))
      return true
    }
    case 'export-plan':
      downloadPlan(plan)
      return true
    case 'new-plan':
      startNewPlan()
      return true
    case 'pick-contour':
      // The next click on a contour sets the active floor's level; it needs the plan.
      if (!planShowing()) showPlan()
      startContourPick()
      return true
    case 'rect-room':
      // The Wall tool, set to draw a room from two corners.
      setWallMode('rect')
      pickTool('wall')
      return true
    case 'draw-section':
      // Two clicks on the plan; Design › Sections opens beside it to show the drawing.
      beginSectionLine()
      return true
    case 'section-strip':
      // The section lives under the plan, in Design. From anywhere else it goes to
      // Design › Plan and shows it there, rather than folding something that isn't on screen (FL-12).
      if (!stripArea()) {
        const r = useRouter.getState().route
        navigate(r.kind === 'app' ? { ...tabRoute(r, 'design', 'plan'), view: 'plan' } : { kind: 'app', area: 'design', tab: 'plan', view: 'plan' })
        setStripOpen(true)
        return true
      }
      if (!planShowing()) showPlan()
      toggleStrip()
      return true
    case 'grade-brush':
      // A drag on the plan paints; Design › Ground › Cut and fill opens beside it with the brush's settings.
      beginBrush()
      return true
  }
  return false
}
