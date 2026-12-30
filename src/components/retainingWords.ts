// The retaining wall panel's words, in one place so they can be changed together.

import type { EarthSide } from '../plan/earthSide'
import { WALL_PRESETS, type Retain } from '../plan/model'

/** The labels the panel uses: plain words, one pair for the two sides, the earth side behind the wall and the low side in front (GROUND-10, GROUND-11). */
export const SIDE_WORDS = {
  earth: 'Ground behind the wall (earth side)',
  open: 'Ground in front (low side)',
  top: 'Top of wall',
  question: 'How high is the earth behind it?',
  details: 'Exact levels and wall details',
} as const

/** A retaining wall's types: the tool's card and the wall's panel offer the same ones. */
export const RETAINING_TYPES = WALL_PRESETS.filter(p => p.kind === 'retaining').map(p => ({ thickness: p.thickness, label: p.label.replace('Retaining (', '').replace(')', '') }))

/** The types a retaining wall can be (block or sleepers, by thickness), and its own when it's neither. */
export function retainingTypes(thickness: number): { id: number; label: string }[] {
  const types = RETAINING_TYPES.map(t => ({ id: t.thickness, label: t.label }))
  return types.some(t => Math.abs(t.id - thickness) < 1e-6) ? types : [...types, { id: thickness, label: `Custom, ${Math.round(thickness * 1000)} mm` }]
}

/**
 * Under the gap to the house: the ground between them is levelled to the house pad. On the cut
 * side that's digging a wall is expected to save, so say why it adds some, and what digs least (NU-25).
 */
export function benchNote(gap: number, addedCut: number): string {
  const base = 'Levelled to the house pad, as a flat strip (a bench) between them.'
  if (addedCut < 0.5) return base
  return `${base} Levelling those ${gap.toFixed(1)} m is why the wall adds ${addedCut.toFixed(1)} m³ of cut: a gap of 0, the wall against the house, digs least.`
}

/**
 * The one sentence the panel leads its numbers with: "Holds back 0.60 m of earth; exposed face
 * 0.70 m, with its posts or footing about as deep again below the low ground." A wall's height
 * is its face above the lower ground; what holds it up goes below that (CE-16).
 */
export const holdsBackSentence = (held: number, exposed: number) =>
  `Holds back ${held.toFixed(2)} m of earth; exposed face ${exposed.toFixed(2)} m, with its posts or footing about as deep again below the low ground.`

/** What one side of the wall looks like at the section, for its label. */
export interface SideLook {
  /** Uphill, Downhill, or the compass side. */
  slope: string
  /** The level the wall gives this side, in words ("RL 80.45", "house pad, RL 83.70"), or null for none. */
  level: string | null
  /** Most the finished ground is below and above the natural ground along the wall (m, both ≥ 0). */
  cut: number
  fill: number
  /** Which way it mostly goes: the mean of finished less natural (m). */
  net: number
  /** What changed the side when the wall gives it no level ("house pad"), or null. */
  by: string | null
}

/**
 * A side's label under the section, in two lines: the side and its level, then what was done to the
 * ground there, read from the finished ground against the natural ground (so a filled side never
 * says "cut", and a side the house pad cuts never says "kept natural").
 */
export function sideLabel(o: SideLook): { head: string; change: string } {
  const head = o.level ? `${o.slope} · ${o.level}` : o.slope
  const big = (v: number) => v >= 0.03
  let change: string
  if (!big(o.cut) && !big(o.fill)) change = o.level ? 'level with the ground' : 'kept natural'
  else {
    const fill = big(o.fill) && (!big(o.cut) || o.net >= 0)
    const most = (fill ? o.fill : o.cut).toFixed(2)
    change = big(o.cut) && big(o.fill) ? `mostly ${fill ? 'fill' : 'cut'}, up to ${most} m` : `${fill ? 'filled' : 'cut'} ${most} m`
    if (!o.level) change += o.by ? ` by the ${o.by}` : ' by other earthworks'
  }
  return { head, change }
}

/** A level's name where "level" follows it: "Split level", "Ground floor", "Rumpus level". Never "Living level level". */
export const levelLabel = (name: string) => (/(level|floor|storey)$/i.test(name.trim()) ? name.trim() : `${name.trim()} level`)

/**
 * Under the earth side of a wall the house stands on: where its side came from and how to change it.
 * `found` is what the levels say now. Null when it's as it was drawn (nothing has worked it out).
 */
export function earthSideNote(r: Pick<Retain, 'high' | 'sideBy'>, found: EarthSide): string | null {
  if (r.sideBy === 'hand') return 'You picked this side, so it stays.'
  if (r.sideBy !== 'house') return null
  if (found.side && found.side !== r.high) return 'The levels have changed since this side was worked out: the earth is now higher on the other side.'
  // One line in the card, which has to fit its panel; EARTH_SIDE_NOTE says more in the Notes fold.
  const from = found.by === 'levels' ? 'Worked out from the levels.' : found.side ? 'Worked out from the slope.' : 'The ground is level here.'
  return `${from} Pick the other side to change it.`
}

/** How the side is worked out, for the card's Notes fold. */
export const EARTH_SIDE_NOTE =
  'Earth side: with the house on top, it’s worked out from the house’s floor on the inside and the ground outside, or the natural slope where they’re level. A side you pick yourself is never changed.'

/** When part of the wall has its earth on the other side, high enough to need a wall of its own. `end` names that end of the wall ("north"). */
export function otherWayNote(found: EarthSide, end: string | null): string | null {
  const o = found.other
  if (!o) return null
  return `For ${o.length.toFixed(1)} m ${end ? `at the ${end} end` : 'along it'} the earth is on the other side, up to ${o.height.toFixed(2)} m high. To hold both, make that stretch a wall of its own.`
}
