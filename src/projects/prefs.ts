import type { ViewSettings } from '../lib/storage'
import { DEFAULT_PRINT, OLD_LINE, withCurrentBed } from '../print/settings'
import type { DevicePrintPrefs, PrintPrefs } from '../print/prefs'
import { floorScaleOf } from '../share/floorScale'
import type { ProjectPrefs } from './session'

/**
 * Each project keeps its last view (mode, 3D toggles, exaggeration, which way is up) and its
 * print settings. This device's own choices (localStorage `view-v1`, `print-v1`) fill anything a
 * project hasn't saved yet, so a new project starts the way the last one was left.
 */

/** Layout belongs to the device, not the project: which panels are folded away. */
const DEVICE_ONLY = ['collapsed'] as const

export function viewFor(prefs: ProjectPrefs | undefined, device: ViewSettings): ViewSettings {
  const saved = { ...prefs?.view }
  for (const k of DEVICE_ONLY) delete saved[k]
  return { ...device, ...saved }
}

export function viewToSave(v: ViewSettings): Partial<ViewSettings> {
  const out: Partial<ViewSettings> = { ...v }
  for (const k of DEVICE_ONLY) delete out[k]
  return out
}

/**
 * The nozzle isn't filled from this device: a new project stores its own as it's made (session.ts), so one
 * with none was saved before new projects started at 0.4 mm, and keeps the nozzle it had then.
 */
export function printFor(prefs: ProjectPrefs | undefined, device: DevicePrintPrefs): PrintPrefs {
  if (!prefs) return device
  const p = prefs.print ?? {}
  // Every key of PrintPrefs is carried here: one left out is forgotten each time the project opens.
  return {
    settings: withCurrentBed({ ...DEFAULT_PRINT, ...device.settings, line: device.oldLine ?? OLD_LINE, ...p.settings }),
    paper: p.paper === 'A4' || p.paper === 'A3' ? p.paper : device.paper,
    pdfFurniture: typeof p.pdfFurniture === 'boolean' ? p.pdfFurniture : device.pdfFurniture,
    pdfSketch: typeof p.pdfSketch === 'boolean' ? p.pdfSketch : device.pdfSketch,
    apart: typeof p.apart === 'boolean' ? p.apart : device.apart,
    leaveOut: Array.isArray(p.leaveOut) ? p.leaveOut.filter((k): k is string => typeof k === 'string') : device.leaveOut,
    floorScale: p.floorScale === undefined ? device.floorScale : floorScaleOf(p.floorScale),
    pdfAerial: typeof p.pdfAerial === 'boolean' ? p.pdfAerial : device.pdfAerial,
  }
}
