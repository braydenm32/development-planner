// A survey drawn in metres but marked as another unit (a common slip in CAD) reads a thousand times
// too small, and used to open as a block of 0 m². When the file's own unit makes a block far too
// small to be land and metres make a sensible one, the file flow asks here before it opens. Every
// other file is left alone.

import { markedMetres, markedUnit, parseDxf } from '../lib/dxf'
import { signedArea } from '../lib/geom'
import { analyzeLayers, buildSurvey, guessRoles, type LayerRole } from '../lib/survey'
import { useSafety } from './store'

/** A block under this (m²) isn't one anyone builds a house on. */
const TOO_SMALL = 20
/** What a block read in metres comes to when that is the right unit (m²): a small terrace lot, up to 100 hectares. */
const SENSIBLE = { min: 50, max: 1_000_000 }

export interface UnitsDoubt {
  /** The unit the file is marked with ("millimetres"). */
  unit: string
  /** The block's area (m²) read as marked, and read in metres. */
  asMarked: number
  inMetres: number
}

/** Whether a DXF's unit looks like a slip for metres, and what each reading gives; null for any file that doesn't. */
export function unitsDoubt(dxfText: string, roles?: Record<string, LayerRole>): UnitsDoubt | null {
  const unit = markedUnit(dxfText)
  if (!unit) return null
  try {
    const doc = parseDxf(dxfText)
    const asMarked = Math.abs(signedArea(buildSurvey(doc, roles ?? guessRoles(analyzeLayers(doc))).boundary))
    const inMetres = asMarked / doc.unitScale ** 2
    return asMarked < TOO_SMALL && inMetres >= SENSIBLE.min && inMetres <= SENSIBLE.max ? { unit, asMarked, inMetres } : null
  } catch {
    // It can't be read, or its layers have to be picked first: that is said, or asked, where it opens.
    return null
  }
}

/** The DXF to open: as it is, or marked as metres when that's the answer. Null when the question was cancelled. */
export async function inRightUnits(fileName: string, dxfText: string, roles?: Record<string, LayerRole>): Promise<string | null> {
  const doubt = unitsDoubt(dxfText, roles)
  if (!doubt) return dxfText
  const answer = await askUnits(fileName, doubt)
  return answer === null ? null : answer === 'metres' ? markedMetres(dxfText) : dxfText
}

function askUnits(fileName: string, doubt: UnitsDoubt): Promise<'metres' | 'marked' | null> {
  useSafety.getState().units?.answer(null)
  return new Promise(resolve => {
    const answer = (a: 'metres' | 'marked' | null) => {
      if (useSafety.getState().units?.answer === answer) useSafety.setState({ units: null })
      resolve(a)
    }
    useSafety.setState({ units: { fileName, ...doubt, answer } })
  })
}
