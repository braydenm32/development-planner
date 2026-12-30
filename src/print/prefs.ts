import { floorScaleOf, type FloorScale, type Paper } from '../share/floorScale'
import { DEFAULT_PRINT, OLD_LINE, withCurrentBed, type PrintSettings } from './settings'

/** Print and plan-sheet choices, kept in this browser. */
export interface PrintPrefs {
  settings: PrintSettings
  paper: Paper
  /** Draw furniture on the PDF floor plans. */
  pdfFurniture: boolean
  /** Draw the sketch layer on the PDF floor plans (missing: no). */
  pdfSketch?: boolean
  /** The 3D print preview shows the parts pulled apart (missing: assembled). */
  apart?: boolean
  /** Pages of the PDF plans left unticked, by key (src/share/pages.ts); missing: every page. */
  leaveOut?: string[]
  /** The scale of the PDF floor and roof plans (missing: Auto, the one that fits). */
  floorScale?: FloorScale
  /** A faint aerial photo under the PDF site plan, once the block is on the map (missing: no). */
  pdfAerial?: boolean
}

/** What this browser stores: the choices, and the nozzle of projects from before they kept their own. */
export interface DevicePrintPrefs extends PrintPrefs {
  /**
   * The nozzle (mm) of a project saved with none: what this browser had stored before new projects
   * started at 0.4 mm. Kept in this browser only, so choosing another nozzle for one project never
   * changes the older ones.
   */
  oldLine?: number
}

const KEY = 'print-v1'

const isLine = (v: unknown): v is number => typeof v === 'number' && v > 0

/** What's stored in this browser, or null when nothing is. */
function stored(): Partial<DevicePrintPrefs> | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<DevicePrintPrefs> | null
    return v && typeof v === 'object' ? v : null
  } catch {
    return null
  }
}

/** The stored nozzle. A record from before `oldLine` was kept has one, or was made with the old default. */
const storedLine = (saved: Partial<DevicePrintPrefs> | null): number | undefined => (isLine(saved?.settings?.line) ? saved.settings.line : saved && !isLine(saved.oldLine) ? OLD_LINE : undefined)

const oldLineOf = (saved: Partial<DevicePrintPrefs> | null): number => (isLine(saved?.oldLine) ? saved.oldLine : (storedLine(saved) ?? OLD_LINE))

/** The nozzle a new project starts with: the one stored in this browser, if any, else the usual 0.4 mm. */
export const newProjectLine = (): number => storedLine(stored()) ?? DEFAULT_PRINT.line

export function loadPrintPrefs(): DevicePrintPrefs {
  const saved = stored()
  const leaveOut = Array.isArray(saved?.leaveOut) ? saved.leaveOut.filter((k): k is string => typeof k === 'string') : []
  return {
    settings: withCurrentBed({ ...DEFAULT_PRINT, ...saved?.settings, line: storedLine(saved) ?? DEFAULT_PRINT.line }),
    oldLine: oldLineOf(saved),
    paper: saved?.paper === 'A4' ? 'A4' : 'A3',
    pdfFurniture: saved?.pdfFurniture !== false,
    pdfSketch: saved?.pdfSketch === true,
    apart: saved?.apart === true,
    leaveOut,
    floorScale: floorScaleOf(saved?.floorScale),
    pdfAerial: saved?.pdfAerial === true,
  }
}

/**
 * Keep the choices in this browser. The nozzle is kept only when it's what was changed (`nozzle`): the
 * rest are saved whole, and an older project's nozzle must not become the one new projects start with.
 */
export function savePrintPrefs(p: PrintPrefs, nozzle = false): void {
  const saved = stored()
  try {
    // JSON leaves out a line that is undefined.
    localStorage.setItem(KEY, JSON.stringify({ ...p, settings: { ...p.settings, line: nozzle ? p.settings.line : storedLine(saved) }, oldLine: oldLineOf(saved) }))
  } catch {
    // ignore
  }
}
