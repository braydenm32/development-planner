// The roof, built up from what it is made of: Colorbond sheets, concrete tiles or terracotta tiles,
// with what goes under them, their cappings and flashings, the gutters and downpipes, and the
// roofer or tiler. See README.md here; cladding.ts is the pattern.

import type { StartingPrice } from '../prices'
import { roofTakeoff, DOWNPIPE_EVERY, type RoofTakeoff } from '../takeoff/roof'
import { defineTrade, nonZero, part, pct, sundries, withWaste, type BuildContext, type Component } from './parts'

const TRADE = 'roof'
const p = (id: string, label: string, unit: StartingPrice['unit'], price: number, kind: StartingPrice['kind'], source: string): StartingPrice => ({ id: `rf-${id}`, trade: TRADE, label, unit, price, kind, source })

const WTD = 'What’s the Damage, roofing in Sydney (GST included):'

/** The roofing trade's starting prices. */
export const P = {
  sheets: p('sheets', 'Colorbond roof sheets, 0.42 mm', 'm²', 25, 'materials', 'Bunnings: Fielders 0.42 mm Colorbond corrugated (S-rib) sheet $19.03 a metre, which covers 762 mm: about $25 per m² of roof.'),
  blanket: p('blanket', 'Roof insulation blanket under the sheets, R1.3', 'm²', 10, 'materials', 'Blacktown Building Supplies: Anticon roofing blanket $230–304 a roll, the R1.3 roll 24 m²: about $10 per m².'),
  screws: p('screws', 'Roofing screws', 'm²', 2, 'materials', 'Rough figure: about 7 screws a m² of sheet at $0.25–0.30 each in boxes of 100.'),
  roofer: p('roofer', 'Roofer: battens, blanket and sheets laid, cappings and flashings fixed', 'm²', 50, 'labour', 'Yellow Pages Colorbond guide (May 2026): a 100 m² roof’s installation $4,000–6,000, labour alone; the middle of that.'),
  ridgeCapping: p('ridge-capping', 'Ridge and hip capping, Colorbond', 'm', 18, 'materials', 'Rough figure: roll-formed Colorbond ridge and hip capping, about $14–22 a metre.'),
  valleyGutter: p('valley-gutter', 'Valley gutters, Colorbond', 'm', 25, 'materials', 'Rough figure: a pressed Colorbond valley gutter, about $20–30 a metre.'),
  bargeCapping: p('barge-capping', 'Barge capping, Colorbond', 'm', 15, 'materials', 'Rough figure: folded Colorbond barge capping, about $12–18 a metre.'),
  concreteTiles: p('concrete-tiles', 'Concrete roof tiles', 'each', 2.5, 'materials', 'Rough figure: makers don’t list prices; a plain concrete tile is about $2–3 delivered, about 11 to the m² (Monier’s Atura).'),
  terracottaTiles: p('terracotta-tiles', 'Terracotta roof tiles', 'each', 5, 'materials', 'Rough figure: makers don’t list prices; a terracotta tile is about $4–6 delivered, about 13 to the m² (Monier’s Marseille).'),
  sarking: p('sarking', 'Sarking under the tiles', 'm²', 1.85, 'materials', 'Bunnings: Ametalin Silversark HD reflective sarking, 1350 mm × 60 m roll (81 m²), $149.85.'),
  clips: p('clips', 'Tile clips and nails', 'm²', 1.5, 'materials', 'Rough figure: a clip or nail for most tiles against the wind, about $0.10–0.15 each.'),
  tiler: p('tiler', 'Roof tiler: battens, sarking and tiles laid', 'm²', 40, 'labour', 'Rough figure: tilers price by the square metre on quote; Airtasker’s new roof guide puts a concrete tile roof at $45–80 a m² with the tiles, and roofers at $47–70 an hour in Sydney.'),
  ridgeTiles: p('ridge-tiles', 'Ridge, hip and barge tiles', 'm', 22, 'materials', 'Rough figure: about 2.7 capping tiles a metre at $7–9 each for concrete.'),
  terracottaRidge: p('terracotta-ridge', 'Ridge, hip and barge tiles, terracotta', 'm', 40, 'materials', 'Rough figure: about 2.7 capping tiles a metre at $13–17 each for terracotta.'),
  bedding: p('bedding', 'Bedding mortar and pointing compound', 'm', 6, 'materials', 'Rough figure: a bag of bedding mortar and a tub of flexible pointing for about every 4 m of capping.'),
  pointing: p('pointing', 'Bedding and pointing the capping tiles', 'm', 35, 'labour', `${WTD} re-bedding and re-pointing a whole roof’s ridges $920 / $2,525 / $4,025, about 40–60 m on a house; new work, with no old bedding to strip, a little less: a rough split.`),
  valleyIrons: p('valley-irons', 'Valley irons', 'm', 20, 'materials', 'Rough figure: galvanised or Colorbond valley irons, about $15–25 a metre.'),
  battens: p('battens', 'Roof battens, steel, 40 mm', 'm', 3.9, 'materials', 'Bunnings: Roll Form Industries 40 mm zinc roof batten, 7.5 m, $29.30: about $3.90 a metre.'),
  flashing: p('flashing', 'Flashings where the roof meets a wall', 'm', 18, 'materials', 'Rough figure: a folded Colorbond apron or step flashing, about $14–22 a metre.'),
  flashingFixing: p('flashing-fixing', 'Fixing the flashings into the wall', 'm', 20, 'labour', 'Rough figure: a roof plumber cutting in and sealing a flashing, about a metre every 10 minutes at $50–80 an hour, with the setting out.'),
  gutters: p('gutters', 'Gutters, Colorbond quad 115 mm', 'm', 24, 'materials', 'Trade Centre online: 115 mm quad hi-front Colorbond gutter, 6.0 m, $145.31: about $24 a metre.'),
  gutterFitting: p('gutter-fitting', 'Fitting the gutters, with brackets, stop ends and outlets', 'm', 30, 'labour', `${WTD} gutters replaced $46 / $63 / $125 a metre with the gutter; new work has no old gutter to take down: the typical figure less the gutter and the removal, a rough split.`),
  downpipes: p('downpipes', 'Downpipes, 90 mm', 'm', 15, 'materials', 'Rough figure: a 90 mm PVC or 100 × 50 mm Colorbond downpipe, about $10–20 a metre, with its bends and brackets.'),
  downpipeFitting: p('downpipe-fitting', 'Fitting the downpipes and joining them to the stormwater', 'm', 45, 'labour', `${WTD} downpipes replaced $40 / $69 / $105 a metre; the typical figure less the pipe and the removal, a rough split.`),
  sundries: p('sundries', 'Fixings and sundries', 'share', 0.05, 'materials', 'Rough figure: what the list doesn’t name, such as gutter brackets and stop ends, sealant, rivets, ridge and valley fillers and offcuts, as 5% of the materials.'),
} satisfies Record<string, StartingPrice>

/** Waste on each material, as a share. Sheets carry their cutting at hips and valleys. */
export const WASTE = { sheets: 0.1, tiles: 0.05, blanket: 0.1, sarking: 0.1, battens: 0.05, cappings: 0.1, gutters: 0.05 }
/** Batten spacing up the slope (m): sheets span further than tiles hang. */
export const BATTEN_SPACING = { sheets: 0.9, tiles: 0.33 }
/** Tiles to the m² of roof: Monier’s figures for its Atura (concrete) and Marseille (terracotta). */
export const TILES_PER_M2 = { concrete: 11, terracotta: 13 }

const w = (x: number) => (x > 0 ? `, with ${pct(x)} waste` : '')
const m = (x: number) => `${x.toFixed(1)} m`
/** "20.6 m of ridge and 34.1 m of hips": the ones there are. */
const lengths = (xs: [number, string][]) => {
  const said = xs.filter(([x]) => x > 1e-9).map(([x, what]) => `${m(x)} of ${what}`)
  return said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : (said[0] ?? '')
}

/** Battens across the slope at a spacing, per m² of roof. */
function battens(ctx: BuildContext, a: number, spacing: number): Component {
  return part(ctx, P.battens, withWaste(a / spacing, WASTE.battens), `Roof battens, ${Math.round(spacing * 1000)} mm apart up the slope${w(WASTE.battens)}`)
}

function colorbond(ctx: BuildContext, a: number, t: RoofTakeoff): Component[] {
  const capped = t.ridges + t.hips
  return [
    part(ctx, P.sheets, withWaste(a, WASTE.sheets), `Colorbond roof sheets, the side laps in their cover${w(WASTE.sheets)} for cutting at hips and valleys`),
    battens(ctx, a, BATTEN_SPACING.sheets),
    part(ctx, P.blanket, withWaste(a, WASTE.blanket), `Roof insulation blanket, R1.3${w(WASTE.blanket)} for laps`),
    part(ctx, P.screws, a),
    part(ctx, P.ridgeCapping, withWaste(capped, WASTE.cappings), `Ridge and hip capping, ${lengths([[t.ridges, 'ridge'], [t.hips, 'hips']])}${w(WASTE.cappings)}`),
    part(ctx, P.valleyGutter, withWaste(t.valleys, WASTE.cappings), `Valley gutters, ${m(t.valleys)}${w(WASTE.cappings)}`),
    part(ctx, P.bargeCapping, withWaste(t.barges, WASTE.cappings), `Barge capping, ${m(t.barges)} along gable ends and open sides${w(WASTE.cappings)}`),
    part(ctx, P.roofer, a),
  ]
}

function tiles(ctx: BuildContext, a: number, t: RoofTakeoff, terracotta: boolean): Component[] {
  const each = terracotta ? TILES_PER_M2.terracotta : TILES_PER_M2.concrete
  const capped = t.ridges + t.hips + t.barges
  return [
    part(ctx, terracotta ? P.terracottaTiles : P.concreteTiles, withWaste(a * each, WASTE.tiles), `${terracotta ? 'Terracotta' : 'Concrete'} roof tiles, about ${each} a m²${w(WASTE.tiles)}`),
    battens(ctx, a, BATTEN_SPACING.tiles),
    part(ctx, P.sarking, withWaste(a, WASTE.sarking), `Sarking under the tiles${w(WASTE.sarking)} for laps`),
    part(ctx, P.clips, a),
    part(ctx, terracotta ? P.terracottaRidge : P.ridgeTiles, withWaste(capped, WASTE.cappings), `Capping tiles, ${lengths([[t.ridges, 'ridge'], [t.hips, 'hips'], [t.barges, 'barges']])}${w(WASTE.cappings)}`),
    part(ctx, P.bedding, capped, `Bedding mortar and pointing for ${m(capped)} of capping tiles`),
    part(ctx, P.pointing, capped),
    part(ctx, P.valleyIrons, withWaste(t.valleys, WASTE.cappings), `Valley irons, ${m(t.valleys)}${w(WASTE.cappings)}`),
    part(ctx, P.tiler, a),
  ]
}

/** What every roof has, whatever it is covered with: flashings at walls, gutters and downpipes. */
function drainage(ctx: BuildContext, t: RoofTakeoff): Component[] {
  const n = t.roofs.length
  return [
    part(ctx, P.flashing, withWaste(t.flashings, WASTE.cappings), `Flashings where the roof meets a wall, ${m(t.flashings)}${w(WASTE.cappings)}`),
    part(ctx, P.flashingFixing, t.flashings),
    part(ctx, P.gutters, withWaste(t.eaves, WASTE.gutters), `Gutters along ${m(t.eaves)} of eaves${w(WASTE.gutters)}`),
    part(ctx, P.gutterFitting, t.eaves),
    part(ctx, P.downpipes, t.downpipeLength, `Downpipes: ${t.downpipes}, one for each ${DOWNPIPE_EVERY} m of gutter and at least two a roof${n > 1 ? ` (${n} roofs)` : ''}, from the eaves to the ground`),
    part(ctx, P.downpipeFitting, t.downpipeLength),
  ]
}

export function buildRoof(ctx: BuildContext, t: RoofTakeoff): Component[] | null {
  const a = ctx.qty
  const cover =
    ctx.rate === 'roof-colorbond' ? colorbond(ctx, a, t) : ctx.rate === 'roof-concrete-tile' ? tiles(ctx, a, t, false) : ctx.rate === 'roof-terracotta' ? tiles(ctx, a, t, true) : null
  if (!cover) return null
  const kept = nonZero([...cover, ...drainage(ctx, t)])
  return [...kept, sundries(ctx, P.sundries, kept)]
}

export default defineTrade({
  id: TRADE,
  label: 'Roofing',
  rates: ['roof-colorbond', 'roof-concrete-tile', 'roof-terracotta'],
  prices: Object.values(P),
  takeoff: roofTakeoff,
  build: buildRoof,
})
