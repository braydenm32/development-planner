// The trades whose lines are built up from what they are made of, one file each here. A trade's
// `rates` are the flat rates whose lines it prices instead; a trade with none leaves its lines flat.
// See README.md here for how to add one.

import type { RateId } from '../rates'
import cladding from './cladding'
import frame from './frame'
import linings from './linings'
import openings from './openings'
import roof from './roof'
import slab from './slab'
import wetrooms from './wetrooms'
import electrical from './electrical'
import type { Trade } from './parts'

export type { BuildContext, Component, Trade } from './parts'

export const TRADES: readonly Trade[] = [slab, frame, roof, cladding, openings, linings, wetrooms, electrical]

/** The trade that builds up the lines priced at a flat rate, if any. */
export const tradeOf = (rate: RateId | null): Trade | null => (rate ? (TRADES.find(t => t.rates.includes(rate)) ?? null) : null)
