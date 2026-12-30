import type { MapPlace } from './model'
import type { PlanningFacts } from './planning'
import type { LayerKey } from './services'

/** How well the survey sits on the lot, in words. */
export function fitWords(p: MapPlace): { text: string; loose: boolean } {
  const cm = (m: number) => (m < 1 ? `${Math.max(1, Math.round(m * 100))} cm` : `${m.toFixed(1)} m`)
  if (p.onGrid) return { text: `Your survey is already on the state’s grid (MGA), so it stays where it is. It sits within about ${cm(p.rms)} of the lot’s lines.`, loose: p.rms > 1.5 }
  const loose = p.rms > 1.5
  return {
    text: loose
      ? `That’s a loose fit: the survey’s boundary sits about ${cm(p.rms)} from the lot’s lines on average. Check it’s the right lot, or nudge it into place.`
      : `The survey’s boundary sits within about ${cm(p.rms)} of the lot’s lines on average${p.worst > 1 ? `, ${cm(p.worst)} at the worst point` : ''}. The state’s lot lines are often a little off, so a few tens of centimetres is normal.`,
    loose,
  }
}

/**
 * An address or a council name in plain case: "ST JOHN'S ROAD" → "St John's Road". A letter after
 * an apostrophe is capitalised (O'Connell, D'Arcy), except a possessive's s.
 */
export const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b([a-z])/g, c => c.toUpperCase())
    .replace(/(['’])S\b/g, '$1s')

/** The word for picking something on the map: Tap with a finger, Click with a mouse. */
export function pointWord(): 'Tap' | 'Click' {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'
}

/** Said in the row of a map that didn't answer: never "No" or "None", which nobody can tell. */
const UNREAD = 'Couldn’t be checked'

/** What the planning maps say about the lot, row by row. The height, floor space ratio and lot size rows show only where a map sets one (or couldn't be read). */
export function planningRows(f: PlanningFacts): [what: string, says: string][] {
  const or = (k: LayerKey, none: string) => (f.failed.includes(k) ? UNREAD : none)
  const list = (hits: { name: string; middle: boolean }[], k: LayerKey, none: string) =>
    hits.length ? hits.map(h => `${h.name}${h.middle ? '' : ' (part of the lot)'}`).join(', ') : or(k, none)
  const value = (what: string, k: LayerKey, v: string | null): [string, string][] => (v !== null || f.failed.includes(k) ? [[what, v ?? UNREAD]] : [])
  return [
    // The council comes from the LEP map, or the zone map where that has none.
    ['Council', f.lga ? titleCase(f.lga) : f.failed.includes('lep') || f.failed.includes('zone') ? UNREAD : 'Not found'],
    ['Zone', f.zones.length ? f.zones.map(z => `${z.name}${z.middle ? '' : ' (part)'}`).join(', ') : or('zone', 'Not found')],
    ...value('Height of buildings', 'height', f.height !== null ? `${f.height} m` : null),
    ...value('Floor space ratio', 'fsr', f.fsr !== null ? `${f.fsr}:1` : null),
    ...value('Minimum lot size', 'lotSize', f.lotSize || null),
    ['Heritage', f.heritage.length ? f.heritage.map(h => `${h.name}${h.kind && h.kind !== h.name ? `, ${h.kind.toLowerCase()}` : ''}`).join('; ') : or('heritage', 'None')],
    ['Bushfire prone', list(f.bushfire, 'bushfire', 'No')],
    ['Flood planning', list(f.flood, 'flood', f.lga === 'WOLLONGONG' ? 'Not on a map (ask council)' : 'No')],
    ['Landslide risk', list(f.landslide, 'landslide', 'No')],
  ]
}
