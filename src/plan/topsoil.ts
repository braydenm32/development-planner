// Topsoil (CE-14): before levelling, a builder strips the topsoil off the ground the works disturb,
// since it can't go back as fill under a house. It's stockpiled and spread back on the garden, or
// carted away. Its depth and where it goes are settings (Design › Ground › Cut and fill); the ground
// it comes off is wherever, on the block, the finished ground differs from the natural ground.

import { TOUCHED, type EarthworksResult } from '../lib/earthworks'
import type { Heightfield } from '../lib/terrain'
import { TOPSOIL_STRIP } from './builderDefaults'
import { earthworksOf, type Plan } from './model'

export interface Topsoil {
  /** How deep it's stripped (m). */
  depth: number
  /** The ground it comes off (m²). */
  area: number
  /** Its volume in the ground (m³). */
  volume: number
  /** It goes off site on the trucks, rather than being kept to spread back. */
  away: boolean
}

/** The plan's strip depth (m): its own, or the builder's default. */
export function topsoilDepth(plan: Pick<Plan, 'earthworks'>): number {
  const d = plan.earthworks?.topsoil
  return typeof d === 'number' && Number.isFinite(d) && d >= 0 ? d : TOPSOIL_STRIP
}

/**
 * Every grid node the finished ground moves off the natural ground (m²), past the boundary too: for
 * a result without its own count (EarthworksResult.disturbed, the ground on the block).
 */
export function disturbedArea(grid: Heightfield): number {
  const nat = grid.natural
  if (!nat || nat.z.length !== grid.z.length) return 0
  let n = 0
  for (let k = 0; k < grid.z.length; k++) if (Math.abs(grid.z[k] - nat.z[k]) > TOUCHED) n++
  return n * grid.cell * grid.cell
}

/** The topsoil stripped for the earthworks, on the block only; null when nothing is disturbed or the strip is set to none. */
export function topsoilStrip(plan: Pick<Plan, 'earthworks'>, earth: Partial<Pick<EarthworksResult, 'grid' | 'disturbed'>> | null | undefined): Topsoil | null {
  const depth = topsoilDepth(plan)
  const area = earth?.disturbed ?? (earth?.grid ? disturbedArea(earth.grid) : 0)
  if (depth <= 0 || area <= 0) return null
  return { depth, area, volume: area * depth, away: !!earthworksOf(plan as Plan).topsoilAway }
}

/** What goes off site and comes in (m³ in the ground). */
export interface OffSite {
  /** Earth to cart away: the spare earth, and the topsoil when it goes too. */
  away: number
  /** The spare earth: cut less fill, less the topsoil when it's carted away. */
  leftOver: number
  /** Fill to bring in. */
  bringIn: number
}

/**
 * Earth to cart away and fill to bring in (m³ in the ground), from cut less fill (`net`). Cut and
 * fill are measured from the natural ground, so where the ground is dug the topsoil is already in
 * the cut, and where it's filled the strip has to be filled back. Carted away, the topsoil leaves
 * net less its own volume of spare earth, and fill comes in for any it's short. Under 0.05 m³ is none.
 */
export function offSite(net: number, topsoil: Topsoil | null | undefined): OffSite {
  const soil = topsoil?.away ? topsoil.volume : 0
  const spare = net - soil
  const leftOver = spare >= 0.05 ? spare : 0
  return { away: leftOver + soil, leftOver, bringIn: spare <= -0.05 ? -spare : 0 }
}
