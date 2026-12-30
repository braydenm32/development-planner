// The exports that aren't PDF or 3D print: the DXF for a surveyor, pictures of the plan and the 3D
// view, the door and window schedule, and the 3D model (.glb or OBJ). What the buttons in Share › Export and ⌘K call.

import { saveFile, savesElsewhere } from '../lib/download'
import { showToast } from '../safety/store'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { finishedContours } from '../plan/finishedContours'
import type { Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import { plainLetters } from '../lib/fileNames'
import { fileSafe } from '../print/export'
import { projectTitle } from '../share/project'
import { planDxf } from './planDxf'
import { doorWindowSchedule, scheduleCsv } from './schedule'
import { has3dView, planPicture, view3dPicture } from './snapshot'
import { todayText } from '../shell/format'

export interface ExportInput {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth | null
}

/** The DXF text, with the finished contours once the ground is cut or filled. */
function dxfText({ plan, survey, terrain, earth }: ExportInput): string {
  const e = earth?.result
  const finished = e && e.cut + e.fill > 0.01 ? finishedContours(survey, terrain.grid, e.grid, earth?.strips).finished : null
  return planDxf({ plan, survey, finished, ground: e?.grid ?? terrain.grid, pads: earth?.platforms, title: projectTitle(plan), date: todayText() })
}

/**
 * "-design" on the end: a project is often named after its survey file, and this must never be
 * mistaken for (or saved over) the surveyor's own DXF.
 */
export const dxfFileName = (plan: Plan): string => `${fileSafe(projectTitle(plan))}-design.dxf`

export function saveDxf(i: ExportInput): string {
  const name = dxfFileName(i.plan)
  saveFile(name, dxfText(i), 'application/dxf')
  return name
}

export const scheduleRows = (plan: Plan) => doorWindowSchedule(plan)

/** The schedule for a spreadsheet, and says it was downloaded by its name. */
export function saveScheduleCsv(plan: Plan): void {
  const name = `${fileSafe(projectTitle(plan))}-doors-windows.csv`
  saveFile(name, scheduleCsv(doorWindowSchedule(plan)), 'text/csv')
  saidDownloaded(name)
}

export type ModelFormat = 'glb' | 'obj' | 'dae' | 'ifc' | 'stl'

const MODEL_ENDING: Record<ModelFormat, string> = { glb: '.glb', obj: '-obj.zip', dae: '.dae', ifc: '.ifc', stl: '.stl' }

/** The 3D model's file name: a .glb, .dae, .ifc or .stl, or a ZIP holding the .obj with its .mtl. */
const modelFileName = (plan: Plan, format: ModelFormat): string => `${fileSafe(projectTitle(plan))}-3d-model${MODEL_ENDING[format]}`

/** The model file's bytes (or text) and its type, for saving or handing to another program. */
async function modelFile(i: ExportInput & { format: ModelFormat; ground?: boolean; furniture?: boolean }): Promise<{ name: string; data: Uint8Array | string; type: string }> {
  const m = await import('./model3d')
  const name = modelFileName(i.plan, i.format)
  switch (i.format) {
    case 'glb':
      return { name, data: await m.modelGlb(i), type: 'model/gltf-binary' }
    case 'obj':
      return { name, data: await m.modelObjZip(i, `${fileSafe(plainLetters(projectTitle(i.plan)))}-3d-model`), type: 'application/zip' }
    case 'dae':
      return { name, data: await m.modelDae(i), type: 'model/vnd.collada+xml' }
    case 'ifc':
      return { name, data: await m.modelIfc({ ...i, fileName: name, projectName: projectTitle(i.plan) }), type: 'application/x-step' }
    case 'stl':
      return { name, data: await m.modelStl(i), type: 'model/stl' }
  }
}

/**
 * Save the whole model for Blender, SketchUp or a renderer. Its code (and three's exporters) loads
 * only now, so the app's first download stays the size it was. Returns the file's name.
 */
export async function saveModel(i: ExportInput & { format: ModelFormat; ground?: boolean; furniture?: boolean }): Promise<string> {
  const f = await modelFile(i)
  saveFile(f.name, f.data, f.type)
  return f.name
}

/** Say a file was downloaded, by its name. The desktop app says where it saved the file itself, once it has. */
const saidDownloaded = (name: string) => {
  if (!savesElsewhere()) showToast({ text: `Downloaded ${name}` })
}

/** Save a picture of the plan or the 3D view, whichever is open. Returns a sentence to show when it can't. */
export async function savePicture(plan: Plan, which: 'plan' | '3d'): Promise<string | null> {
  // Said by its name once it's saved, as every download is: a picture saved with no sign looked like nothing happened.
  const saved = (name: string, data: Uint8Array) => {
    saveFile(name, data, 'image/png')
    saidDownloaded(name)
    return null
  }
  try {
    if (which === 'plan') {
      const svg = document.querySelector<SVGSVGElement>('svg.plan-svg')
      if (!svg) return 'The plan isn’t showing. Open the plan first.'
      return saved(pictureName(plan, 'plan'), await planPicture(svg))
    }
    if (!has3dView()) return 'The 3D view isn’t showing. Open it from the top bar, then save the picture.'
    const png = await view3dPicture()
    if (!png) return 'The 3D view isn’t showing. Open it from the top bar, then save the picture.'
    return saved(pictureName(plan, '3d'), png)
  } catch (err) {
    return (err as Error).message || 'The picture could not be saved.'
  }
}

/** A picture's file name: the project's, then what it shows. */
export const pictureName = (plan: Plan, which: 'plan' | '3d') => `${fileSafe(projectTitle(plan))}-${which}.png`
