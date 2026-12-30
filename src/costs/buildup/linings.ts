// The linings and the fix-out, built up from what they are made of: plasterboard on every ceiling
// and wall face (wet-area board in wet rooms), cornice, ceiling insulation and paint; then skirting,
// architraves, wardrobes and linen shelves, with the carpenter's fixing. One trade, two lines: each
// line's quantity stays its m² of floor, its rate the estimate over it. The inside face of walls
// whose outside is masonry is rendered by the cladding trade (masonryInsideFace), so gets no board.

import type { StartingPrice } from '../prices'
import { liningsTakeoff, type LiningsTakeoff } from '../takeoff/linings'
import { masonryInsideFace } from './cladding'
import { defineTrade, nonZero, part, pct, sundries, withWaste, type BuildContext, type Component } from './parts'

const TRADE = 'linings'
const p = (id: string, label: string, unit: StartingPrice['unit'], price: number, kind: StartingPrice['kind'], source: string, finish?: true): StartingPrice => ({ id: `lin-${id}`, trade: TRADE, label, unit, price, kind, source, ...(finish ? { finish } : {}) })

const WTD_PLASTER = 'What’s the Damage, plasterers in Sydney (GST included):'
const WTD_PAINT = 'What’s the Damage, painters in Sydney (GST included):'
const WTD_INSULATION = 'What’s the Damage insulation guide: ceiling batts $12 / $20 / $35 per m² supplied and installed (GST included); split here into the batts and the fitting, a rough split.'
const ROBES = 'The Quote Yard, built-in wardrobe costs in NSW:'
const CARPENTER = 'Rough figure: a carpenter at about $80–90 an hour'

/** The linings trade's starting prices. */
export const P = {
  board: p('board', 'Plasterboard, 10 mm', 'm²', 8.55, 'materials', 'Bunnings: Gyprock 2400 x 1200 x 10 mm plasterboard, $24.58 a 2.88 m² sheet.'),
  wetBoard: p('wet-board', 'Wet-area plasterboard, 10 mm', 'm²', 15.9, 'materials', 'Bunnings: Gyprock Aquachek 2400 x 1200 x 10 mm wet-area plasterboard, $45.80 a 2.88 m² sheet.'),
  boardSundries: p('board-sundries', 'Screws, adhesive, tape and setting compound', 'm²', 2.5, 'materials', 'Rough figure: stud adhesive, screws, paper tape, corner beads and three coats of compound, about $2–3 per m² of board.'),
  hanging: p('hanging', 'Hanging and setting plasterboard', 'm²', 47, 'labour', `${WTD_PLASTER} plasterboard hung and set, labour only, $29 / $47 / $75 per m² of board; board supplied separately.`),
  cornice: p('cornice', 'Cove cornice, 90 mm', 'm', 3, 'materials', 'Rough figure: 90 mm cove plaster cornice, about $13–16 a 4.8 m length.', true),
  garageCornice: p('garage-cornice', 'Plain cove cornice, for a garage', 'm', 3, 'materials', 'Rough figure: 90 mm cove plaster cornice, about $13–16 a 4.8 m length; a garage gets the plain one whatever the finish.'),
  corniceFixing: p('cornice-fixing', 'Fixing cornice', 'm', 14, 'labour', `${WTD_PLASTER} cornice installed $12 / $17 / $57 a metre; this is the typical figure less the cornice.`),
  ceilingBatts: p('ceiling-batts', 'Ceiling insulation batts, R4.0', 'm²', 14, 'materials', WTD_INSULATION),
  battsFitting: p('batts-fitting', 'Laying ceiling batts', 'm²', 6, 'labour', WTD_INSULATION),
  paint: p('paint', 'Interior paint', 'L', 25, 'materials', 'Rough figure: a washable low-sheen interior acrylic and its sealer, about $22–28 a litre in 10 L tins.'),
  painting: p('painting', 'Painting walls and ceilings, three coats', 'm²', 24, 'labour', `${WTD_PAINT} interior walls and ceilings $20 / $30 / $40 per m² of surface with the paint; this is the typical figure less the paint.`),
  doorPainting: p('door-painting', 'Painting a door and its frame, both sides', 'each', 130, 'labour', `${WTD_PAINT} doors $80 / $130 / $200 each, both sides, with the paint.`),
  skirting: p('skirting', 'Skirting, 66 mm primed pine', 'm', 4.5, 'materials', 'Rough figure: 66 x 18 mm primed finger-jointed pine or MDF, about $20–28 a 5.4 m length.', true),
  architraves: p('architraves', 'Architraves, 66 mm primed pine', 'm', 4.5, 'materials', 'Rough figure: 66 x 18 mm primed finger-jointed pine or MDF, about $20–28 a 5.4 m length.', true),
  skirtingFixing: p('skirting-fixing', 'Fixing skirting', 'm', 10, 'labour', `${CARPENTER}, cutting and fixing 8–10 m of skirting an hour.`),
  architraveFixing: p('architrave-fixing', 'Fixing architraves round a door or window', 'each', 45, 'labour', `${CARPENTER}, about half an hour a set of architraves.`),
  robe: p('robe', 'Built-in wardrobe: shelf, rail and sliding doors', 'm', 1000, 'materials', `${ROBES} a basic reach-in wardrobe $1,000–1,500 per metre supplied and installed (GST not stated); split here into the joinery and its fitting, a rough split.`, true),
  robeFitting: p('robe-fitting', 'Installing a built-in wardrobe', 'm', 250, 'labour', `${ROBES} a basic reach-in wardrobe $1,000–1,500 per metre supplied and installed (GST not stated); this is the fitting, a rough split.`),
  walkIn: p('walk-in', 'Walk-in robe shelves and hanging rails', 'm', 1200, 'materials', `${ROBES} a basic walk-in robe fit-out $1,200–1,800 per metre (GST not stated); split here into the joinery and its fitting, a rough split.`, true),
  walkInFitting: p('walk-in-fitting', 'Installing walk-in robe shelves and rails', 'm', 300, 'labour', `${ROBES} a basic walk-in robe fit-out $1,200–1,800 per metre (GST not stated); this is the fitting, a rough split.`),
  linen: p('linen', 'Linen cupboard shelves', 'each', 450, 'materials', 'Rough figure: four or five melamine shelves and their supports in a linen cupboard.', true),
  linenFitting: p('linen-fitting', 'Fitting the linen shelves', 'each', 150, 'labour', `${CARPENTER}, about two hours.`),
  sundries: p('sundries', 'Fixings and sundries', 'share', 0.05, 'materials', 'Rough figure: what the list doesn’t name, such as nails, glue, filler, sealant and caulk, sandpaper and offcuts, as 5% of the materials.'),
} satisfies Record<string, StartingPrice>

/** Paint: coats (a sealer and two top coats), and the m² a litre covers each coat. */
const PAINT = { coats: 3, cover: 14 }
/** The share of a wet room's walls that is painted: the rest is tiled. */
const WET_WALL_PAINTED = 0.5
/** A built-in wardrobe's width in each bedroom without a walk-in robe (m). */
const ROBE_WIDTH = 1.8
/** Waste on each material, as a share. */
const WASTE = { board: 0.1, cornice: 0.1, batts: 0.05, paint: 0.05, trim: 0.1 }

const w = (x: number) => (x > 0 ? `, with ${pct(x)} waste` : '')
const m2 = (x: number) => `${Math.round(x)} m²`

/** The board, after the masonry walls' inside face (rendered by the cladding trade) is taken off. */
export function boardAreas(ctx: Pick<BuildContext, 'choices'>, t: LiningsTakeoff) {
  const masonry = masonryInsideFace(t.cladding, ctx.choices)
  // The wall between split levels is drawn as an outside one but isn't priced as brick, so it's lined.
  const between = ctx.choices.walls === 'double-brick' ? (t.between ?? 0) : 0
  const outsideNet = (t.cladding?.all.net ?? 0) + between
  const share = outsideNet > 0 ? Math.min(1, masonry / outsideNet) : 0
  const dry = t.dry.outside * (1 - share) + t.dry.inside + t.dry.ceiling
  const wet = t.wet.outside * (1 - share) + t.wet.inside + t.wet.ceiling
  // Painted: every lined wall and ceiling, the rendered masonry face too, half a wet room's walls.
  const painted = t.dry.outside + t.dry.inside + t.dry.ceiling + WET_WALL_PAINTED * (t.wet.outside + t.wet.inside) + t.wet.ceiling
  return { dry, wet, painted, masonryShare: share }
}

function linings(ctx: BuildContext, t: LiningsTakeoff): Component[] {
  const a = boardAreas(ctx, t)
  const board = a.dry + a.wet
  const litres = withWaste((a.painted * PAINT.coats) / PAINT.cover, WASTE.paint)
  return [
    part(ctx, P.board, withWaste(a.dry, WASTE.board), `Plasterboard, 10 mm, for ${m2(a.dry)} of ceilings and walls${w(WASTE.board)}`),
    part(ctx, P.wetBoard, withWaste(a.wet, WASTE.board), `Wet-area plasterboard in the bathrooms, toilets and laundry, ${m2(a.wet)}${w(WASTE.board)}`),
    part(ctx, P.boardSundries, board),
    part(ctx, P.hanging, board, `Hanging and setting ${m2(board)} of plasterboard`),
    part(ctx, P.cornice, withWaste(t.cornice, WASTE.cornice), `Cove cornice round the ceilings${w(WASTE.cornice)}`),
    part(ctx, P.garageCornice, withWaste(t.garageCornice, WASTE.cornice), `Plain cove cornice round the garage ceiling${w(WASTE.cornice)}`),
    part(ctx, P.corniceFixing, t.cornice + t.garageCornice),
    part(ctx, P.ceilingBatts, withWaste(t.insulated, WASTE.batts), `Ceiling insulation batts, R4.0, under the roof${w(WASTE.batts)}`),
    part(ctx, P.battsFitting, t.insulated),
    part(ctx, P.paint, litres, `Interior paint, ${PAINT.coats} coats at ${PAINT.cover} m² a litre${w(WASTE.paint)}`),
    part(ctx, P.painting, a.painted, `Painting ${m2(a.painted)} of walls and ceilings, three coats`),
    part(ctx, P.doorPainting, t.doors),
  ]
}

function fixOut(ctx: BuildContext, t: LiningsTakeoff): Component[] {
  // A walk-in robe is its bedroom's wardrobe; every other bedroom gets a built-in one.
  const builtIn = Math.max(0, t.bedrooms - t.robes.count) * ROBE_WIDTH
  return [
    part(ctx, P.skirting, withWaste(t.skirting, WASTE.trim), `Skirting round the rooms, less doorways, none in the garage or wet rooms${w(WASTE.trim)}`),
    part(ctx, P.skirtingFixing, t.skirting),
    part(ctx, P.architraves, withWaste(t.architraves.length, WASTE.trim), `Architraves, ${t.architraves.sets} sets round doors and windows${w(WASTE.trim)}`),
    part(ctx, P.architraveFixing, t.architraves.sets),
    part(ctx, P.robe, builtIn, `Built-in wardrobes, ${ROBE_WIDTH} m wide in each bedroom without a walk-in robe`),
    part(ctx, P.robeFitting, builtIn),
    part(ctx, P.walkIn, t.robes.fitted, 'Walk-in robe shelves and hanging rails, along half its walls'),
    part(ctx, P.walkInFitting, t.robes.fitted),
    part(ctx, P.linen, 1, 'Linen cupboard shelves, one for the house'),
    part(ctx, P.linenFitting, 1),
  ]
}

function buildLinings(ctx: BuildContext, t: LiningsTakeoff): Component[] | null {
  const parts = ctx.rate === 'linings' ? linings(ctx, t) : ctx.rate === 'fix-out' ? fixOut(ctx, t) : null
  if (!parts) return null
  const kept = nonZero(parts)
  return [...kept, sundries(ctx, P.sundries, kept)]
}

export default defineTrade({
  id: TRADE,
  label: 'Linings and fix-out',
  rates: ['linings', 'fix-out'],
  prices: Object.values(P),
  takeoff: liningsTakeoff,
  build: buildLinings,
})
