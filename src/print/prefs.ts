import { floorScaleOf, type FloorScale, type Paper } from '../share/floorScale'
import { DEFAULT_PRINT, withCurrentBed, type PrintSettings } from './settings'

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

const KEY = 'print-v1'

export function loadPrintPrefs(): PrintPrefs {
  try {
    const raw = localStorage.getItem(KEY)
    const saved = raw ? (JSON.parse(raw) as Partial<PrintPrefs>) : {}
    const leaveOut = Array.isArray(saved.leaveOut) ? saved.leaveOut.filter((k): k is string => typeof k === 'string') : []
    return { settings: withCurrentBed({ ...DEFAULT_PRINT, ...saved.settings }), paper: saved.paper === 'A4' ? 'A4' : 'A3', pdfFurniture: saved.pdfFurniture !== false, pdfSketch: saved.pdfSketch === true, apart: saved.apart === true, leaveOut, floorScale: floorScaleOf(saved.floorScale), pdfAerial: saved.pdfAerial === true }
  } catch {
    return { settings: DEFAULT_PRINT, paper: 'A3', pdfFurniture: true }
  }
}

export function savePrintPrefs(p: PrintPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // ignore
  }
}
