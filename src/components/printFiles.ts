// Saving the print parts, the plan set, the DA pack and the project file: what the download
// buttons in Share, and ⌘K, call.

import { withConfirmations } from '../checks/confirm'
import { saveFile, savesElsewhere } from '../lib/download'
import type { SavedProject } from '../lib/storage'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { finishedContours } from '../plan/finishedContours'
import type { Plan } from '../plan/model'
import { driveGround } from '../plan/driveway'
import type { Earth } from '../plan/useEarthworks'
import type { PrintModel, PrintSettings } from '../print/build'
import { backupFileName, fileSafe, to3mf, toStlZip } from '../print/export'
import { planSetPdf, type FloorScale, type Paper, type PlanSetInput, type SheetAerial } from '../share/plans'
import { showToast } from '../safety/store'
import { useOptions } from '../options/store'
import { projectFileText, projectTitle } from '../share/project'
import { costsForProject } from '../costs/persist'
import { mapForProject, useMap } from '../map/store'
import { mapChecks } from '../map/checks'
import { activeCouncil } from '../checks/councils'
import { measure } from '../checks/measure'
import { notChecked, runChecks } from '../checks/rules'
import { checkTreesOf } from '../checks/siteTrees'
import { daOf } from '../da/model'
import { daForProject, packDetails, useDaDetails } from '../da/details'
import { projectsNow } from '../projects/session'
import { daPackPdf } from '../da/pack'
import { stormClauses, stormFacts } from '../drainage/clauses'
import { stormwaterSheet } from '../drainage/stormwater'
import { localFeatures, siteForProject } from '../site/store'
import { siteWarningsNow } from '../site/sync'
import { keptShadowDiagram, keptSunFacts, winterDay } from '../sun/facts'
import { todayText } from '../shell/format'

export type PrintState = { model: PrintModel | null; busy: boolean; error: string | null }

export interface DownloadProps {
  plan: Plan
  settings: PrintSettings
  print: PrintState
}

export const printReady = (print: PrintState) => !!print.model && !print.busy && print.model.parts.length > 0
const printBase = (plan: Plan, settings: PrintSettings) => `${fileSafe(projectTitle(plan))}-1-${settings.scale}`

/** The print parts as a 3MF, or null if they aren't ready. */
export function print3mfFile({ plan, settings, print }: DownloadProps): OutFile | null {
  if (!printReady(print) || !print.model) return null
  return { name: `${printBase(plan, settings)}.3mf`, data: to3mf(print.model.parts, projectTitle(plan)), type: 'model/3mf' }
}

/** Save the print parts as a 3MF, and say so by its name; false if they aren't ready. */
export function save3mf(p: DownloadProps): boolean {
  const f = print3mfFile(p)
  if (!f) return false
  saveFile(f.name, f.data, f.type)
  toastDownloaded(f.name)
  return true
}

/** Save the print parts as a ZIP of STLs, and say so by its name; false if they aren't ready. */
export function saveStls({ plan, settings, print }: DownloadProps): boolean {
  if (!printReady(print) || !print.model) return false
  const name = `${printBase(plan, settings)}-stl.zip`
  saveFile(name, toStlZip(print.model.parts, settings.scale), 'application/zip')
  toastDownloaded(name)
  return true
}

export interface PdfInput {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth | null
  up: 'house' | number
  paper: Paper
  pdfFurniture: boolean
  /** Draw the sketch layer on the floor plans (off unless true). */
  pdfSketch?: boolean
  /** Pages left out of the plan set (not the DA pack), by key. */
  leaveOut?: readonly string[]
  /** The scale of the floor and roof plans (missing: Auto). */
  floorScale?: FloorScale
  /** The faint aerial photo under the site plan (the owner's Share › Plans only, when ticked). */
  aerial?: SheetAerial | null
}

/** What the plan set and the DA pack take from the print choices kept in this browser (src/print/prefs.ts). */
export const pdfChoices = (p: { paper: Paper; pdfFurniture: boolean; pdfSketch?: boolean; leaveOut?: readonly string[]; floorScale?: FloorScale }) => ({
  paper: p.paper,
  pdfFurniture: p.pdfFurniture,
  pdfSketch: p.pdfSketch,
  leaveOut: p.leaveOut,
  floorScale: p.floorScale,
})

/** Say a file went to the browser's downloads, by name, so a click on Download is seen to have worked. */
export const toastDownloaded = (name: string) => {
  // The desktop app says where it saved the file itself, once it has.
  if (!savesElsewhere()) showToast({ text: `Downloaded ${name}` })
}

/** A file to hand over: saved, or shared on a phone. */
export interface OutFile {
  name: string
  data: Uint8Array | string
  type: string
}

/** Draw the plan set and save it as a PDF; returns the file's name. Throws if the plans can't be drawn. */
export function savePlansPdf(p: PdfInput): string {
  const f = plansPdfFile(p)
  saveFile(f.name, f.data, f.type)
  return f.name
}

/** What the plan set and the DA pack both draw from. */
export function planSetInput(p: PdfInput): PlanSetInput {
  const title = projectTitle(p.plan)
  const e = p.earth?.result
  return {
    plan: p.plan,
    survey: p.survey,
    siteArea: p.terrain.stats.area,
    earthworks: e && e.cut + e.fill > 0.01 ? { cut: e.cut, fill: e.fill } : null,
    ground: e?.grid ?? p.terrain.grid,
    drive: driveGround(p.earth ?? null, p.terrain.grid),
    contours: e && e.cut + e.fill > 0.01 ? finishedContours(p.survey, p.terrain.grid, e.grid, p.earth?.strips) : null,
    up: p.up,
    paper: p.paper,
    furniture: p.pdfFurniture,
    sketch: p.pdfSketch === true,
    leaveOut: p.leaveOut,
    floorScale: p.floorScale,
    aerial: p.aerial ?? null,
    title,
    date: todayText(),
    site: { features: localFeatures(), warnings: siteWarningsNow() },
    terrain: p.terrain,
    shadows: keptShadowDiagram({ plan: p.plan, boundary: p.survey.boundary, origin: p.survey.origin, ground: e?.grid ?? p.terrain.grid, date: winterDay() }),
    // The street side the plan knows: Lot facts first, then the one picked for Street view on this project.
    stormwater: stormwaterSheet(p.plan, p.survey, p.terrain),
  }
}

/** The plan set as a PDF file. Throws if the plans can't be drawn. */
export function plansPdfFile(p: PdfInput): OutFile {
  const input = planSetInput(p)
  return { name: `${fileSafe(input.title)}-plans.pdf`, data: planSetPdf(input), type: 'application/pdf' }
}

/**
 * The DA pack as a PDF file: the plan set's drawings, the cut and fill plan and stormwater concept,
 * a cover checklist and the checks for a DA. It carries the address from the map placement, so it's
 * only ever saved to this device, never sent. Throws if the plans can't be drawn.
 */
export function daPackFile(p: PdfInput): OutFile {
  const base = planSetInput(p)
  const e = p.earth?.result
  const place = useMap.getState().place
  const planning = place?.planning ?? null
  // The checks as Review › Checks works them out, but always for a DA: the land's flags, then the council's rules.
  const trees = checkTreesOf(localFeatures(undefined, true), p.survey.boundary)
  const sun = keptSunFacts({ plan: p.plan, boundary: p.survey.boundary, origin: p.survey.origin, ground: e?.grid ?? p.terrain.grid, date: winterDay() })
  const measures = { ...measure({ plan: p.plan, survey: p.survey, terrain: p.terrain, earth: p.earth, trees, sun, dem: !!projectsNow().opened?.survey?.dem }), planning }
  const council = activeCouncil(measures.settings)
  // A DA is checked against a council's rules. With no council switched on there are none, so the
  // pack carries the checks the app does have, the Housing Code's (as Review › Checks lists
  // them on the CDC route), and its controls sheet is named for them, not left empty.
  const rules = council ? 'da' : 'cdc'
  // With the person's ticks on the rows the app can't judge: the pack prints them as confirmed by the designer.
  const checks = withConfirmations([...(planning ? mapChecks(planning, rules, measures) : []), ...runChecks(measures, rules, council?.id ?? null)], measures.settings)
  const pdf = daPackPdf({
    ...base,
    earthworks: base.earthworks && e ? { ...base.earthworks, maxCut: e.maxCut, maxFill: e.maxFill } : base.earthworks,
    revision: daOf(p.plan).revision,
    // What's typed above the Download button first, then the map placement's.
    ...packDetails(useDaDetails.getState().details, place ? { address: place.lot.address ?? null, lot: place.lot.label } : null),
    planning,
    council,
    checks,
    rules,
    notChecked: notChecked(rules, council),
    stormwaterRules: base.stormwater
      ? stormClauses(stormFacts({ plan: p.plan, survey: p.survey, terrain: p.terrain, earth: p.earth, planning, features: localFeatures(undefined, true), warnings: siteWarningsNow() }))
      : [],
  })
  return { name: `${fileSafe(base.title)}-DA-pack.pdf`, data: pdf, type: 'application/pdf' }
}

/** Draw the DA pack and save it to this device; returns the file's name. Throws if the plans can't be drawn. */
export function saveDaPack(p: PdfInput): string {
  const f = daPackFile(p)
  saveFile(f.name, f.data, f.type)
  return f.name
}

/** Save the project file as a backup: the survey, the plan, the site features (with the drawings ticked to go in) and the costs, named with the date and time. */
export async function saveProjectFile(project: SavedProject, plan: Plan) {
  const f = await projectFile(project, plan, new Date())
  saveFile(f.name, f.data, f.type)
  toastDownloaded(f.name)
}

/**
 * The project file: the survey, the plan, the site features (with the drawings ticked to go in),
 * the costs and the DA pack's site details. A backup (`at` given) has the date and time in its
 * name; the copy kept in a folder by the desktop app keeps one name, so it's updated in place.
 */
export async function projectFile(project: SavedProject, plan: Plan, at?: Date): Promise<OutFile> {
  return { name: at ? backupFileName(projectTitle(plan), at) : `${fileSafe(projectTitle(plan))}.project.json`, data: projectFileText(project, plan, await siteForProject(), costsForProject(), useOptions.getState().rec, mapForProject(), daForProject()), type: 'application/json' }
}
