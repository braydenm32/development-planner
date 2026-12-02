// The outside walls, built up from what they are made of: brick veneer, weatherboard, fibre cement
// sheet and double brick. The worked pattern for the other trades (README.md here).

import type { Choices } from '../rates'
import type { StartingPrice } from '../prices'
import { claddingTakeoff, type CladdingTakeoff, type WallSet } from '../takeoff/cladding'
import { defineTrade, nonZero, part, pct, sundries, withWaste, type BuildContext, type Component } from './parts'

const TRADE = 'cladding'
const p = (id: string, label: string, unit: StartingPrice['unit'], price: number, kind: StartingPrice['kind'], source: string): StartingPrice => ({ id: `clad-${id}`, trade: TRADE, label, unit, price, kind, source })

const ROUGH_BRICK = 'Rough figure: Sydney brickworks sell by the pallet, about'
const WTD_INSULATION = 'What’s the Damage insulation guide: wall batts in an open frame $10 / $15 / $25 per m² supplied and fitted (GST included); split here into the batts and the fitting, a rough split.'

/** The cladding trade's starting prices. */
export const P = {
  faceBricks: p('face-bricks', 'Face bricks', 'thousand', 1300, 'materials', `${ROUGH_BRICK} $1.00–1.60 a face brick delivered.`),
  commonBricks: p('common-bricks', 'Common bricks, for the inside skin', 'thousand', 850, 'materials', `${ROUGH_BRICK} $0.70–1.00 a common brick delivered.`),
  sand: p('sand', 'Brickie’s sand, for mortar', 'm³', 120, 'materials', 'Rough figure: bulk brickie’s sand delivered in Sydney and the Illawarra, about $70–90 a tonne at 1.5 tonnes a m³.'),
  cement: p('cement', 'Cement, 20 kg bag', 'bag', 12, 'materials', 'Rough figure: general purpose cement at a hardware chain, about $11–13 a 20 kg bag.'),
  lime: p('lime', 'Hydrated lime, 20 kg bag', 'bag', 18, 'materials', 'Rough figure: builder’s lime at a hardware chain, about $15–20 a 20 kg bag.'),
  ties: p('ties', 'Brick ties', 'each', 0.45, 'materials', 'Rough figure: galvanised veneer or cavity ties, about $35–50 a box of 100.'),
  laying: p('laying', 'Bricklaying, per thousand bricks laid', 'thousand', 1725, 'labour', 'What’s the Damage, bricklaying in Wollongong: labour only $1,075 / $1,725 / $2,375 per thousand bricks (low / typical / high, GST included); bricks, sand and cement bought separately.'),
  lintels: p('lintels', 'Steel lintels over openings, galvanised', 'm', 55, 'materials', 'Rough figure: a galvanised steel angle lintel, about $40–70 a metre, each one 150 mm longer than its opening at both ends.'),
  cleaning: p('cleaning', 'Brick cleaning', 'm²', 6, 'labour', 'Rough figure: a bricklayer’s acid wash or a cleaning contractor, about $4–8 per m² of new brickwork.'),
  baseFlashing: p('base-flashing', 'Base flashing and weep holes', 'm', 8, 'materials', 'Rough figure: damp-proof course and flashing along the base of the wall, with weep vents every 1.2 m or so.'),
  openingFlashing: p('opening-flashing', 'Flashings at windows and doors', 'each', 30, 'materials', 'Rough figure: head and sill flashings for one opening, about $20–40 of material.'),
  cavityInsulation: p('cavity-insulation', 'Cavity insulation boards', 'm²', 18, 'materials', 'Rough figure: rigid insulation boards for a brick cavity, about $15–22 per m².'),
  renderMaterials: p('render-materials', 'Render for the inside face: sand, cement and lime', 'm²', 12, 'materials', 'What’s the Damage rendering guide: cement render $30 / $45 / $60 per m²; split here into materials and labour, a rough split.'),
  renderLabour: p('render-labour', 'Rendering the inside face, hard plaster finish', 'm²', 33, 'labour', 'What’s the Damage rendering guide: cement render $30 / $45 / $60 per m²; this is the typical figure less the materials.'),
  wrap: p('wrap', 'Wall wrap', 'm²', 3.5, 'materials', 'Rough figure: a vapour-permeable wall wrap, about $100–150 a 30 m² roll.'),
  batts: p('batts', 'Wall insulation batts, R2.5', 'm²', 10, 'materials', WTD_INSULATION),
  battsFitting: p('batts-fitting', 'Fitting wall batts and wrap', 'm²', 5, 'labour', WTD_INSULATION),
  boards: p('boards', 'Fibre cement weatherboards', 'm²', 84, 'materials', 'James Hardie’s own cost page: Linea weatherboards about $79–88 per m² of wall, boards alone (no wrap, trims, paint, labour or waste).'),
  sheets: p('sheets', 'Fibre cement cladding sheets', 'm²', 59, 'materials', 'James Hardie’s own cost page: Axon cladding about $58.60 per m² of wall, sheets alone (no wrap, trims, paint, labour or waste).'),
  battens: p('battens', 'Cavity battens', 'm', 3.2, 'materials', 'Rough figure: fibre cement or treated pine cavity battens, about $2.50–4 a metre.'),
  fixings: p('fixings', 'Nails and screws for the cladding', 'm²', 2.5, 'materials', 'Rough figure: galvanised or stainless nails and screws, about $2–3 per m² of wall.'),
  boardFixing: p('board-fixing', 'Carpenter fixing weatherboards', 'm²', 60, 'labour', 'Airtasker cladding guide (August 2024): cladders charge $50–100 per m²; weatherboards take longer than sheets.'),
  sheetFixing: p('sheet-fixing', 'Carpenter fixing cladding sheets', 'm²', 50, 'labour', 'Airtasker cladding guide (August 2024): cladders charge $50–100 per m²; sheets go up faster than boards.'),
  trims: p('trims', 'Trims at corners and openings', 'm', 9, 'materials', 'Rough figure: aluminium or fibre cement corner and opening trims, about $6–12 a metre.'),
  paint: p('paint', 'Exterior paint', 'L', 30, 'materials', 'Rough figure: a premium exterior acrylic, about $25–35 a litre in 10 L tins.'),
  painting: p('painting', 'Painting, three coats', 'm²', 32, 'labour', 'What’s the Damage, painters in Sydney: exterior walls $25 / $40 / $60 per m² with the paint (GST included); this is the typical figure less the paint.'),
  sundries: p('sundries', 'Fixings and sundries', 'share', 0.05, 'materials', 'Rough figure: what the list doesn’t name, such as mortar additive, packers, sealant at control joints, tape and offcuts, as 5% of the materials.'),
} satisfies Record<string, StartingPrice>

/** Bricks in a m² of one skin. */
export const BRICKS_PER_M2 = 50
/** Mortar for a thousand bricks: brickie’s sand (m³), cement and lime (20 kg bags), a 1 : 1 : 6 mix. */
export const MORTAR = { sand: 0.5, cement: 6, lime: 2.5 }
/** Brick ties per m² (600 mm apart each way, more beside openings). */
export const TIES_PER_M2 = 3
/** A lintel's bearing at each end (m). */
export const LINTEL_BEARING = 0.15
/** Paint: coats, and the m² a litre covers each coat. */
export const PAINT = { coats: 3, cover: 14 }
/** Cavity battens per m² of wall (600 mm apart, with the extra at openings and corners). */
export const BATTENS_PER_M2 = 1.8
/** Waste on each material, as a share. */
export const WASTE = { bricks: 0.05, cladding: 0.1, wrap: 0.1, batts: 0.05, trims: 0.1, paint: 0.05, cavity: 0.05 }

const w = (x: number) => (x > 0 ? `, with ${pct(x)} waste` : '')

/** The parts a brick skin needs: bricks, mortar and laying. */
function skin(ctx: BuildContext, bricks: StartingPrice, area: number, name: string): Component[] {
  const laid = (area * BRICKS_PER_M2) / 1000
  const bought = withWaste(laid, WASTE.bricks)
  return [
    part(ctx, bricks, bought, `${name}, about ${BRICKS_PER_M2} a m²${w(WASTE.bricks)}`),
    part(ctx, P.sand, bought * MORTAR.sand, `Brickie’s sand for the ${name.toLowerCase()}’ mortar, ${MORTAR.sand} m³ a thousand`, `${P.sand.id}:${bricks.id}`),
    part(ctx, P.cement, bought * MORTAR.cement, `Cement for the ${name.toLowerCase()}’ mortar, ${MORTAR.cement} bags a thousand`, `${P.cement.id}:${bricks.id}`),
    part(ctx, P.lime, bought * MORTAR.lime, `Lime for the ${name.toLowerCase()}’ mortar, ${MORTAR.lime} bags a thousand`, `${P.lime.id}:${bricks.id}`),
    part(ctx, P.laying, laid, `Laying the ${name.toLowerCase()}`, `${P.laying.id}:${bricks.id}`),
  ]
}

/** What a framed wall has behind its cladding: wrap and insulation. */
const framedBack = (ctx: BuildContext, a: number): Component[] => [
  part(ctx, P.wrap, withWaste(a, WASTE.wrap), `Wall wrap${w(WASTE.wrap)} for laps`),
  part(ctx, P.batts, withWaste(a, WASTE.batts), `Wall insulation batts, R2.5${w(WASTE.batts)}`),
  part(ctx, P.battsFitting, a),
]

const lintels = (ctx: BuildContext, s: WallSet, skins: number) =>
  part(ctx, P.lintels, (s.openings.width + 2 * LINTEL_BEARING * s.openings.count) * skins, `Steel lintels over ${s.openings.count} openings, ${LINTEL_BEARING * 1000} mm past each side${skins > 1 ? ', one for each skin' : ''}`)

function brickVeneer(ctx: BuildContext, a: number, s: WallSet): Component[] {
  return [
    ...skin(ctx, P.faceBricks, a, 'Face bricks'),
    part(ctx, P.ties, a * TIES_PER_M2, `Brick ties, about ${TIES_PER_M2} a m²`),
    lintels(ctx, s, 1),
    part(ctx, P.cleaning, a),
    ...framedBack(ctx, a),
    part(ctx, P.baseFlashing, s.base, 'Base flashing and weep holes, along the base of the walls'),
    part(ctx, P.openingFlashing, s.openings.count),
  ]
}

function doubleBrick(ctx: BuildContext, a: number, s: WallSet): Component[] {
  return [
    ...skin(ctx, P.faceBricks, a, 'Face bricks'),
    ...skin(ctx, P.commonBricks, a, 'Common bricks'),
    part(ctx, P.ties, a * TIES_PER_M2, `Cavity ties, about ${TIES_PER_M2} a m²`),
    part(ctx, P.cavityInsulation, withWaste(a, WASTE.cavity), `Cavity insulation boards${w(WASTE.cavity)}`),
    lintels(ctx, s, 2),
    part(ctx, P.cleaning, a, 'Brick cleaning, the outside face'),
    part(ctx, P.baseFlashing, s.base, 'Base flashing and weep holes, along the base of the walls'),
    part(ctx, P.openingFlashing, s.openings.count),
    part(ctx, P.renderMaterials, a),
    part(ctx, P.renderLabour, a),
  ]
}

function boardsOrSheets(ctx: BuildContext, a: number, s: WallSet, sheet: boolean): Component[] {
  const litres = withWaste((a * PAINT.coats) / PAINT.cover, WASTE.paint)
  return [
    sheet ? part(ctx, P.sheets, withWaste(a, WASTE.cladding), `Fibre cement cladding sheets${w(WASTE.cladding)}`) : part(ctx, P.boards, withWaste(a, WASTE.cladding), `Fibre cement weatherboards${w(WASTE.cladding)}`),
    ...(sheet ? [part(ctx, P.battens, a * BATTENS_PER_M2, `Cavity battens, about ${BATTENS_PER_M2} m a m²`)] : []),
    part(ctx, P.fixings, a),
    part(ctx, sheet ? P.sheetFixing : P.boardFixing, a),
    part(ctx, P.trims, withWaste(s.corners + s.openings.edge, WASTE.trims), `Trims up the corners and round ${s.openings.count} openings${w(WASTE.trims)}`),
    part(ctx, P.paint, litres, `Exterior paint, ${PAINT.coats} coats at ${PAINT.cover} m² a litre${w(WASTE.paint)}`),
    part(ctx, P.painting, a),
    ...framedBack(ctx, a),
    part(ctx, P.openingFlashing, s.openings.count),
  ]
}

/** The walls a line is: the masonry line's, or the rest when masonry is on a line of its own, else all of them. */
function wallsOf(ctx: BuildContext, t: CladdingTakeoff): WallSet {
  if (ctx.line === 'cladding-masonry') return t.masonry
  return t.masonryWalls > 0 && ctx.choices.walls !== 'double-brick' ? t.clad : (t.rest ?? t.all)
}

export function buildCladding(ctx: BuildContext, t: CladdingTakeoff): Component[] | null {
  const s = wallsOf(ctx, t)
  const a = ctx.qty
  const parts =
    ctx.rate === 'wall-brick'
      ? brickVeneer(ctx, a, s)
      : ctx.rate === 'wall-double-brick'
        ? doubleBrick(ctx, a, s)
        : ctx.rate === 'wall-weatherboard' || ctx.rate === 'wall-fibre-cement'
          ? boardsOrSheets(ctx, a, s, ctx.rate === 'wall-fibre-cement')
          : null
  if (!parts) return null
  const kept = nonZero(parts)
  return [...kept, sundries(ctx, P.sundries, kept)]
}

/**
 * For the linings trade: the m² of outside wall whose inside face is rendered masonry, so gets no
 * plasterboard (double brick, as chosen in Materials or as drawn at 300 mm). Walls standing on
 * retaining walls are block, not rendered here, so their inside face is boarded whatever is chosen.
 */
export function masonryInsideFace(t: CladdingTakeoff | null, choices: Pick<Choices, 'walls'>): number {
  if (!t) return 0
  return choices.walls === 'double-brick' ? (t.rest ?? t.all).net : t.masonry.net
}

export default defineTrade({
  id: TRADE,
  label: 'Wall cladding',
  rates: ['wall-brick', 'wall-weatherboard', 'wall-fibre-cement', 'wall-double-brick'],
  prices: Object.values(P),
  takeoff: claddingTakeoff,
  build: buildCladding,
})
