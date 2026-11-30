// The LEP's mapped controls for the lot: its height of buildings, floor space ratio and minimum
// lot size. Read from the NSW planning maps once the block is placed (src/map/planning.ts), or
// typed under Lot facts. A typed value wins, since it's someone's deliberate reading of the lot
// (a clause the map doesn't show, say), but the rows still say what the map has when they differ.

import type { PlanningFacts } from '../map/planning'
import type { Measures } from './measure'
import type { Source } from './types'

export type LepKey = 'height' | 'fsr'

/** What the map layer is called, in the words the rows use. */
const LAYER_WORDS: Record<LepKey, string> = { height: 'LEP height of buildings', fsr: 'LEP floor space ratio' }
const MAP_NAME: Record<LepKey, string> = { height: 'Height of Buildings Map', fsr: 'Floor Space Ratio Map' }

const show = (key: LepKey, v: number) => (key === 'height' ? `${v} m` : `${v}:1`)

export const mapDay = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
}

export interface LepValue {
  value: number
  /** 'map': read from the NSW planning map; 'typed': entered under Lot facts. */
  from: 'map' | 'typed'
  /** The map's own value, when it was read (and differs from a typed one, it's said). */
  map: number | null
  /** Where the number came from, in a sentence: "NSW planning map: LEP height of buildings, 9 m". */
  says: string
}

/** Why there's no map value: the block isn't placed (or read yet), the layer didn't answer, or the map has none at this lot. */
export type NoMap = 'not-looked-up' | 'failed' | 'none'

function mapValueOf(p: PlanningFacts | null | undefined, key: LepKey): number | NoMap {
  if (!p) return 'not-looked-up'
  if (p.failed.includes(key)) return 'failed'
  return p[key] ?? 'none'
}

/** The lot's LEP height or floor space ratio as the checks use it, or null with neither a typed nor a map value. */
export function lepValue(ms: Pick<Measures, 'settings' | 'planning'>, key: LepKey): LepValue | null {
  const typed = key === 'height' ? ms.settings.lepHeight : ms.settings.lepFsr
  const m = mapValueOf(ms.planning, key)
  const map = typeof m === 'number' ? m : null
  const fromMap = `NSW planning map: ${LAYER_WORDS[key]}, ${map === null ? '' : show(key, map)}`
  if (typed !== undefined) {
    // "Use the map's value" used to copy it in: the same number still reads as the map's.
    if (map !== null && Math.abs(typed - map) < 1e-9) return { value: map, from: 'map', map, says: fromMap }
    return { value: typed, from: 'typed', map, says: `Entered under Lot facts: ${show(key, typed)}${map !== null ? `. The NSW planning map says ${show(key, map)}` : ''}` }
  }
  return map === null ? null : { value: map, from: 'map', map, says: fromMap }
}

/** Why a row has no map value, in a sentence that says where to get one. */
export function noMapWords(ms: Pick<Measures, 'planning'>, key: LepKey): string {
  const m = mapValueOf(ms.planning, key)
  if (m === 'failed') return `The ${MAP_NAME[key]} didn’t answer: read the planning layers again under Site › Map, or enter the value under Lot facts.`
  if (m === 'none') return `The NSW planning map has no ${key === 'height' ? 'height' : 'floor space ratio'} at this lot: the LEP may set it in a clause instead. Check the LEP, and enter it under Lot facts.`
  return `Not looked up yet: place the block under Site › Map to read this lot’s ${MAP_NAME[key]}, or enter it under Lot facts.`
}

/** A council rule's source, with where its number came from: the map (and when it was read) or Lot facts. */
export function lepSource(base: Source, key: LepKey, v: LepValue, p: PlanningFacts | null | undefined): Source {
  const clause = `${base.clause}, ${MAP_NAME[key]}`
  if (v.from === 'typed') return { ...base, clause, asAt: `${base.asAt}; map value entered under Lot facts` }
  return { ...base, clause, asAt: `${v.says}, read ${p ? mapDay(p.at) : ''}`.trim() }
}

/** The minimum lot size map's value in m² ("449 m²", "1 ha", "40 ha"), or null when it can't be read as an area. */
export function lotSizeM2(text: string | null | undefined): number | null {
  const m = /^\s*([\d.,]+)\s*(m²|m2|sqm|ha|hectares?)?\s*$/i.exec(text ?? '')
  if (!m) return null
  const n = Number(m[1].replace(/,/g, ''))
  if (!Number.isFinite(n) || n <= 0) return null
  return m[2] && /^h/i.test(m[2]) ? n * 10000 : n
}
