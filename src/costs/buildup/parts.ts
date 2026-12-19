// What every trade's build-up is made of: the component, what a trade gives the registry, and the
// helpers that make components from a trade's prices. See README.md here for how to add a trade.

import type { Plan } from '../../plan/model'
import type { DesignQuantities } from '../../plan/quantities'
import type { Choices, RateId } from '../rates'
import type { PriceKind, PriceUnit, StartingPrice, TradeId } from '../prices'

/** One thing a built-up line is made of: amount = qty × price. */
export interface Component {
  /** Unique within its line: the price's id, unless a line uses one price twice. */
  id: string
  /** In plain words, with the waste said where there is some: "Face bricks, about 50 a m², with 5% waste". */
  label: string
  qty: number
  unit: PriceUnit
  priceId: string
  /** The project's price, finish level applied. For a `share`, the share and `qty` the materials in $. */
  price: number
  amount: number
  kind: PriceKind
}

/** What a trade's build is given for one line. */
export interface BuildContext {
  /** The line's id ("cladding", "cladding-masonry"). */
  line: string
  /** The flat rate the line would otherwise be priced at: which product the line is. */
  rate: RateId
  /** The line's own quantity (m² of wall, say): the build-up's amounts add up for exactly this. */
  qty: number
  choices: Choices
  /** The project's price for a price id, finish level applied. */
  price: (id: string) => number
}

export interface Trade<T = unknown> {
  id: TradeId
  /** Its name in Review › Costs › Rates: "Wall cladding". */
  label: string
  /** The flat rates whose lines it builds up; empty for a trade not built yet (its lines stay flat). */
  rates: readonly RateId[]
  prices: readonly StartingPrice[]
  /** Its quantities, from the plan and the design's quantities (src/costs/takeoff/<trade>.ts); null when there is nothing to count. */
  takeoff: (plan: Plan, q: DesignQuantities) => T | null
  /** The components for a line, or null to leave that line at its flat rate. */
  build: (ctx: BuildContext, takeoff: T) => Component[] | null
}

/** A trade for the registry, its take-off's type kept inside it. */
export const defineTrade = <T>(t: Trade<T>): Trade<unknown> => t as unknown as Trade<unknown>

/** A component: `qty` of a price at the project's price. Its words are the price's label unless given. */
export function part(ctx: Pick<BuildContext, 'price'>, p: StartingPrice, qty: number, label: string = p.label, id: string = p.id): Component {
  const price = ctx.price(p.id)
  return { id, label, qty, unit: p.unit, priceId: p.id, price, amount: qty * price, kind: p.kind }
}

/** A quantity with a share added for waste: withWaste(100, 0.05) is 105. */
export const withWaste = (qty: number, waste: number) => qty * (1 + waste)

/** "5%" for 0.05. */
export const pct = (x: number) => `${Number((x * 100).toFixed(1))}%`

/** The last component of a trade: fixings and sundries, a share (a `share` price) of the materials before it. */
export function sundries(ctx: Pick<BuildContext, 'price'>, p: StartingPrice, parts: Component[], label = `${p.label}, ${pct(ctx.price(p.id))} of the materials`): Component {
  const materials = parts.filter(c => c.kind === 'materials').reduce((t, c) => t + c.amount, 0)
  return part(ctx, p, materials, label)
}

/** Components with nothing in them left out. */
export const nonZero = (parts: Component[]) => parts.filter(c => c.qty > 1e-9)
