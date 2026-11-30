// Whether cut and fill are out of balance, judged and said by volume: the one rule the strip,
// the Overview, the steps and Design › Ground › Levelling all use. Earth left over that is no more than
// the slab's own bed (the site scrape under the slab: its area times the bed's depth) is earth
// any slab displaces, so it isn't out of balance; a pool's or tank's dig is never just the bed.

import type { EarthworksResult, PreparedEarthworks } from '../lib/earthworks'
import { isPieceId } from '../plan/groundPieces'
import { earthworksOf, slabBedOf, type Plan } from '../plan/model'
import { looseVolume } from '../plan/builderDefaults'
import type { Topsoil } from '../plan/topsoil'

/** Cut and fill this close (m³, or this share of the larger) are in balance: what Balance leaves. */
export const BALANCE_TOLERANCE = 1
export const BALANCE_SHARE = 0.05

/** Earth left over up to this much more than the slab's own bed still counts as the bed (the grid's edge falls between nodes). */
const BED_ALLOWANCE = 1.1

/** One truck's load of earth (m³): a tandem tipper. */
export const TRUCK_LOAD = 10

/**
 * Earth to cart away as it loads onto a truck (m³), from its volume in the ground: the builder's
 * bulking (loose earth takes about a quarter more room than it did in the ground,
 * ../plan/builderDefaults.ts), so every truckload and "to take away" figure follows it.
 */
export { looseVolume }

/** "about 5 truckloads", for earth to take away or bring in (m³ in the ground). */
export function truckloads(inGround: number): string {
  const n = Math.max(1, Math.ceil(looseVolume(Math.abs(inGround)) / TRUCK_LOAD - 1e-9))
  return n === 1 ? 'about one truckload' : `about ${n} truckloads`
}

/** "14.3 m³ loose (11.4 m³ in the ground), about 2 truckloads: 6.0 m³ left over and the topsoil". */
export function takeAwayText(away: number, leftOver: number, soil: Topsoil | null): string {
  const parts = soil?.away && leftOver > 0 ? `: ${leftOver.toFixed(1)} m³ left over and ${soil.volume.toFixed(1)} m³ of topsoil` : soil?.away && leftOver <= 0 ? ': the topsoil' : ''
  return `${looseVolume(away).toFixed(1)} m³ loose (${away.toFixed(1)} m³ in the ground), ${truckloads(away)} of ${TRUCK_LOAD} m³${parts}`
}

export type BalanceKind = 'balanced' | 'bed' | 'away' | 'in'

export interface BalanceStatus {
  kind: BalanceKind
  /** Cut less fill (m³): more than zero is earth to take away. */
  net: number
  /** The slab's own bed (padBed): the pads' level ground (m²), the bed's depth (m) and the volume it digs (m³). */
  bed: { area: number; depth: number; volume: number }
  /** The design takes earth away (or brings it in) on purpose: the strip stays quiet. */
  kept: boolean
  /** Out of balance and not kept: what the strip flags. */
  out: boolean
}

/**
 * The slab's own bed: what levelling the house's pads digs on ground level with the floor. Their
 * level ground (the slabs and the level area past them) times the bed's depth, and the little
 * batter that trims its edge back up to the ground: area (m²) and volume (m³).
 */
export function padBed(prep: PreparedEarthworks, depth: number): { area: number; volume: number } {
  const { nx, ny, cell } = prep.natural
  const level = new Uint8Array(prep.inside.length)
  let n = 0
  for (const p of prep.platforms) {
    if (!p.core) continue
    for (let k = 0; k < level.length; k++)
      if (p.dist[k] === 0 && prep.inside[k] && !level[k]) {
        level[k] = 1
        n++
      }
  }
  let edge = 0
  for (let k = 0; k < level.length; k++) {
    if (!level[k]) continue
    const i = k % nx
    const j = (k - i) / nx
    if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1 || !level[k - 1] || !level[k + 1] || !level[k - nx] || !level[k + nx]) edge++
  }
  const walled = prep.platforms.some(p => p.core && p.wallCut)
  const area = n * cell * cell
  const batter = walled ? 0 : prep.opts.cutBatter
  return { area, volume: area * depth + edge * cell * ((depth * depth * batter) / 2) }
}

/** Whether the earthworks are out of balance, by volume (see the top of this file). */
export function balanceStatus(plan: Pick<Plan, 'earthworks'>, prep: PreparedEarthworks, result: Pick<EarthworksResult, 'cut' | 'fill'>): BalanceStatus {
  const net = result.cut - result.fill
  const depth = slabBedOf(plan)
  const bed = { ...padBed(prep, depth), depth }
  const kept = !!earthworksOf(plan as Plan).keepNet
  const tolerance = Math.max(BALANCE_TOLERANCE, BALANCE_SHARE * Math.max(result.cut, result.fill))
  const pieces = prep.platforms.some(p => isPieceId(p.id))
  const kind: BalanceKind =
    Math.abs(net) < tolerance ? 'balanced' : net > 0 && !pieces && bed.volume > 0 && net <= bed.volume * BED_ALLOWANCE ? 'bed' : net > 0 ? 'away' : 'in'
  return { kind, net, bed, kept, out: (kind === 'away' || kind === 'in') && !kept }
}

const m3 = (v: number) => `${Math.abs(v).toFixed(1)} m³`

/** The status in a sentence, as Design › Ground › Levelling and the strip's tooltip say it. */
export function balanceWords(s: BalanceStatus): string {
  const bed = `the slab’s own ${Math.round(s.bed.depth * 1000)} mm bed (about ${m3(s.bed.volume)} across its ${s.bed.area.toFixed(0)} m² of level ground)`
  switch (s.kind) {
    case 'balanced':
      return Math.abs(s.net) < 0.05 ? 'Cut and fill balance.' : `Cut and fill about balance: ${m3(s.net)} ${s.net > 0 ? 'left over' : 'short'}.`
    case 'bed':
      return `The ${m3(s.net)} left over is no more than ${bed}: the site scrape any slab displaces, so it isn’t out of balance. It still goes off site (${truckloads(s.net)}).`
    case 'away':
      return `${s.kept ? '' : 'Out of balance: '}${m3(s.net)} of earth to take away, ${truckloads(s.net)}${s.bed.volume > 0 ? `, more than ${bed}` : ''}${s.kept ? ', as you mean to' : ''}.`
    case 'in':
      return `${s.kept ? '' : 'Out of balance: '}${m3(s.net)} of fill to bring in, ${truckloads(s.net)}${s.kept ? ', as you mean to' : ''}.`
  }
}
