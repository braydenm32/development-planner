// Starting prices for the lines the estimate builds up from what they are made of (src/costs/buildup):
// materials by their real units and the labour to put them in, NSW, GST included, what a trade pays
// or charges before the builder's margin, as at December 2026. Each trade keeps its own list in its
// file under src/costs/buildup; this gathers them. Every price says where it comes from: a public
// page that was opened (named in PRICE_SOURCES), or "Rough figure" said plainly, with the reasoning.
// Any price can be changed for a project (Review › More › Rates), kept with its costs.

import { TRADES } from './buildup'
import type { CostsData } from './model'

/** When the starting prices were set. */
export const PRICES_AS_AT = 'December 2026'

/** The trades a build-up belongs to, one file each in src/costs/buildup. */
export type TradeId = 'cladding' | 'slab' | 'frame' | 'roof' | 'linings' | 'wetrooms' | 'openings'

/**
 * What a price is per. `thousand` is a thousand of something (bricks); `bag` a bag as sold
 * (20 kg of cement); `share` a share of the trade's materials (0.05 is 5%), for fixings and sundries.
 */
export type PriceUnit = 'm²' | 'm' | 'm³' | 'each' | 'thousand' | 'bag' | 'L' | 'share'

export type PriceKind = 'materials' | 'labour'

export interface StartingPrice {
  /** Unique across every trade: start it with the trade's own short name ("clad-"). */
  id: string
  trade: TradeId
  /** What it buys, as the rates list names it: "Face bricks". */
  label: string
  unit: PriceUnit
  /** $ per unit, GST included; for a `share`, the share (0 to 1). For a finish price, at a mid finish. */
  price: number
  kind: PriceKind
  /** Where the figure comes from, in a line: a public page, or "Rough figure" and why. */
  source: string
  /** Scaled by the finish level, as the fit-out rates are. */
  finish?: boolean
}

/** Every starting price, trade by trade in the registry's order. */
export const STARTING_PRICES: readonly StartingPrice[] = TRADES.flatMap(t => t.prices)

const byId = new Map(STARTING_PRICES.map(p => [p.id, p]))

export const priceInfo = (id: string): StartingPrice | undefined => byId.get(id)

export const isPriceId = (id: unknown): id is string => typeof id === 'string' && byId.has(id)

/** A price as the project has it: its own, or the starting price (no finish applied). */
export const priceFor = (data: Pick<CostsData, 'prices'>, id: string): number => data.prices?.[id] ?? priceInfo(id)?.price ?? 0

/** A price's unit in words, after the amount: "/m²", " a thousand", "%". */
export function priceUnitText(unit: PriceUnit): string {
  switch (unit) {
    case 'thousand':
      return 'a thousand'
    case 'bag':
      return 'a bag'
    case 'each':
      return 'each'
    case 'share':
      return '%'
    default:
      return `/${unit}`
  }
}

/** The public pages the starting prices come from (the rates' own are in rates.ts SOURCES). */
export const PRICE_SOURCES: { label: string; url: string }[] = [
  { label: 'Love elegant exterior cladding? Here’s what your project could cost (James Hardie)', url: 'https://www.jameshardie.com.au/blog/love-elegant-exterior-cladding-here-s-what-your-project-could-cost' },
  { label: 'Cladding cost (Airtasker, August 2024)', url: 'https://www.airtasker.com/au/costs/cladding/cladding-cost/' },
  { label: 'Painter costs, Sydney (What’s the Damage)', url: 'https://whatsthedamage.com.au/painter-cost-sydney/' },
  { label: 'Rendering costs (What’s the Damage)', url: 'https://whatsthedamage.com.au/rendering-cost/' },
  { label: 'Insulation costs (What’s the Damage)', url: 'https://whatsthedamage.com.au/insulation-cost/' },
  { label: 'Concreting costs, Sydney (What’s the Damage)', url: 'https://whatsthedamage.com.au/concreting-cost-sydney/' },
  { label: 'How much does concreting cost? (Yellow Pages, May 2026)', url: 'https://www.yellowpages.com.au/articles/concrete-contractors/how-much-does-concreting-cost' },
  { label: 'Concrete pumping in NSW (The Quote Yard)', url: 'https://www.thequoteyard.com.au/services/concrete-pumping-nsw' },
  { label: 'Concrete pump hire rates (iSeekPlant)', url: 'https://www.iseekplant.com.au/blog/concrete-pump-hire-rates' },
  { label: 'Footings and slabs, Housing Provisions Part 4.2 (NCC 2022, ABCB)', url: 'https://www.abcb.gov.au/editions/ncc-2022/adopted/housing-provisions/4-footings-and-slabs/part-42-footings-slabs-and-associated-elements' },
  { label: 'SL72 reinforcing mesh, 6 × 2.4 m (iDeliver Trade Centre)', url: 'https://tradecentre.idlvr.com.au/products/mesh-reinforcing-6m-2-4m-sl72' },
  { label: 'Trench mesh, 300 mm × 11 mm × 6 m (iDeliver Trade Centre)', url: 'https://tradecentre.idlvr.com.au/products/trench-mesh-300mm-x-11mm-x6m' },
  { label: 'Waffle pods and spacers (iDeliver Trade Centre)', url: 'https://tradecentre.idlvr.com.au/collections/waffle-pods' },
  { label: 'STRUCTAflor yellow tongue particleboard flooring (Canterbury Timbers)', url: 'https://www.canterburytimbers.com.au/products/structaflor-yellow-tongue-particle-board-flooring-sheets-19mm-x-3600-x-800' },
]
