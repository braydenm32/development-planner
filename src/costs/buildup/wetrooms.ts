// Bathrooms, toilets and laundries, built up from what their fit-out is made of: waterproofing, floor
// and wall tiles, the fixtures and tapware, screens, mirrors and rails. Their plumbing (rough-in and
// fit-off, which connects every fixture), linings, wiring and exhaust fans are on lines of their own,
// so nothing here prices them. The floors tiled here come out of the floor finishes line.

import type { CostsData } from '../model'
import type { StartingPrice } from '../prices'
import { finishLevel, type FinishLevel } from '../rates'
import { FIT_OUT_KINDS, wetroomsTakeoff, type FitOutKind, type FixturesDrawn, type WetRoomCount, type WetroomsTakeoff } from '../takeoff/wetrooms'
import { defineTrade, nonZero, part, pct, sundries, withWaste, type BuildContext, type Component } from './parts'

const TRADE = 'wetrooms'
const p = (id: string, label: string, unit: StartingPrice['unit'], price: number, kind: StartingPrice['kind'], source: string, finish?: boolean): StartingPrice => ({ id: `wr-${id}`, trade: TRADE, label, unit, price, kind, source, ...(finish ? { finish } : {}) })

const WTD_TILING = 'What’s the Damage, tiling in Sydney (Nov 2026, GST included):'
const WTD_BATHROOM = 'What’s the Damage bathroom renovation guide (Dec 2026, GST included):'
const WTD_WATERPROOFING = `${WTD_TILING} waterproofing wet areas $40 / $63 / $92 per m² (low / typical / high); split here into the membrane and the waterproofer’s work, a rough split.`
const LESS_FITTING = 'less the plumber’s fitting, which is on the plumbing line'

/** The wet rooms trade's starting prices; fixtures and tiles at a mid finish. */
export const P = {
  membrane: p('membrane', 'Waterproofing membrane, liquid, with its primer and bond-breaker', 'm²', 15, 'materials', WTD_WATERPROOFING),
  waterproofing: p('waterproofing', 'Applying the waterproofing, and its certificate', 'm²', 48, 'labour', WTD_WATERPROOFING),
  floorTiles: p('floor-tiles', 'Floor tiles, porcelain', 'm²', 70, 'materials', `${WTD_TILING} mid-range porcelain tiles $50 / $70 / $120 per m², supplied.`, true),
  wallTiles: p('wall-tiles', 'Wall tiles, ceramic', 'm²', 57, 'materials', `${WTD_TILING} wall and splashback ceramic tiles $34 / $57 / $115 per m², supplied.`, true),
  floorLaying: p('floor-laying', 'Tiler laying floor tiles', 'm²', 69, 'labour', `${WTD_TILING} standard floor tiling $46 / $69 / $105 per m², labour.`),
  wallLaying: p('wall-laying', 'Tiler laying wall tiles', 'm²', 69, 'labour', `${WTD_TILING} standard wall tiling $46 / $69 / $115 per m², labour.`),
  skirtingLaying: p('skirting-laying', 'Tiler laying tile skirting', 'm', 20, 'labour', 'Rough figure: cutting and fixing a tile skirting, about a quarter of an hour a metre at a tiler’s $80 an hour (What’s the Damage).'),
  screed: p('screed', 'Screed bed to the floor waste, tile adhesive and grout, for floors', 'm²', 25, 'materials', 'Rough figure: sand and cement screed laid to falls, about 30–40 mm, with flexible tile adhesive and grout, about $20–30 per m² of floor.'),
  adhesive: p('adhesive', 'Tile adhesive and grout, for walls', 'm²', 8, 'materials', 'Rough figure: a 20 kg bag of tile adhesive (about $30–45) does 4–5 m², grout about $2 a m².'),
  toilet: p('toilet', 'Toilet suite', 'each', 550, 'materials', `${WTD_BATHROOM} a toilet supplied and installed $400 / $700 / $1,200; about $550 supplied, ${LESS_FITTING}.`, true),
  vanity: p('vanity', 'Vanity with its basin and top, 900 mm', 'each', 1100, 'materials', `${WTD_BATHROOM} a vanity supplied and installed $500 / $1,500 / $3,500; about $1,100 supplied, ${LESS_FITTING}.`, true),
  doubleVanity: p('vanity-double', 'Vanity with two basins, 1500 mm', 'each', 1900, 'materials', 'Rough figure: a little under twice a single vanity, about $1,600–2,200 supplied at a mid finish.', true),
  bath: p('bath', 'Bath, built in, acrylic, 1700 mm', 'each', 700, 'materials', 'Rough figure: an acrylic inset bath at a plumbing supplier, about $500–900.', true),
  bathHob: p('bath-hob', 'Building the bath in: its frame, and the front and top waterproofed and tiled', 'each', 450, 'labour', 'Rough figure: a carpenter framing the hob, about two hours, and the tiler’s extra for its front and top.'),
  freestandingBath: p('bath-freestanding', 'Bath, freestanding', 'each', 2300, 'materials', `${WTD_BATHROOM} a freestanding bath installed $1,500 / $2,800 / $5,000; about $2,300 supplied, ${LESS_FITTING}.`, true),
  basinMixer: p('basin-mixer', 'Mixer tap, for a basin or tub', 'each', 180, 'materials', 'ArchiPro, the cost of replacing bathroom taps (2022): a simple mixer about $60, a chrome or matte one upwards of $200; $180 at a mid finish.', true),
  showerMixer: p('shower-mixer', 'Shower mixer, with a rail and head', 'each', 350, 'materials', 'Rough figure: a wall mixer and a rail shower at a plumbing supplier, about $250–450 at a mid finish.', true),
  bathMixer: p('bath-mixer', 'Bath mixer and spout', 'each', 250, 'materials', 'Rough figure: a wall mixer and spout, about $180–320 at a mid finish.', true),
  floorMixer: p('floor-mixer', 'Floor-standing bath mixer', 'each', 700, 'materials', 'Rough figure: a floor-standing bath filler, about $500–1,000 at a mid finish.', true),
  cornerScreen: p('screen-corner', 'Shower screen, frameless, front and one side', 'each', 1500, 'materials', `${WTD_BATHROOM} a frameless shower screen installed $800 / $1,500 / $2,500; supplied and fitted by the glazier.`, true),
  frontScreen: p('screen-front', 'Shower screen, frameless, across the front', 'each', 1000, 'materials', 'Rough figure: one panel and a door, about two thirds of a frameless corner screen ($1,500 typical, What’s the Damage), supplied and fitted.', true),
  mirror: p('mirror', 'Mirror or shaving cabinet over a vanity', 'each', 250, 'materials', 'Rough figure: a polished-edge mirror or a mirrored shaving cabinet, about $150–350.', true),
  accessories: p('accessories', 'Towel rails, toilet roll holder, robe hooks and a soap shelf', 'each', 350, 'materials', 'Rough figure: a set for one bathroom at a hardware chain, about $250–450 at a mid finish (unheated rails: a heated rail needs the electrician).', true),
  toiletAccessories: p('toilet-accessories', 'Toilet roll holder and a hand towel ring', 'each', 90, 'materials', 'Rough figure: about $60–120 at a hardware chain.', true),
  fixing: p('fixing', 'Fixing the mirror, rails and accessories', 'each', 150, 'labour', 'Rough figure: a carpenter or handyman, about two hours a room.'),
  tub: p('tub', 'Laundry tub in its own cabinet, 45 L', 'each', 356, 'materials', 'Bunnings: a 45 L poly laundry trough and cabinet, $356 (Dec 2026).', true),
  tubBench: p('tub-bench', 'Laundry bench with its tub and cupboards, 1200 mm', 'each', 1200, 'materials', 'Rough figure: a laminate laundry bench with an inset tub and cupboards under, about $900–1,500 supplied and fitted.', true),
  sundries: p('sundries', 'Fixings and sundries', 'share', 0.05, 'materials', 'Rough figure: what the list doesn’t name, such as silicone, tile trims and angles, primer, packers and screws, as 5% of the materials.'),
} satisfies Record<string, StartingPrice>

/** Waste on each material, as a share. */
export const WASTE = { tiles: 0.1, membrane: 0.1 }
/** How high the walls are tiled round a bathroom, by finish level (m); `null` is to the ceiling. */
export const BATHROOM_TILE_HEIGHT: Record<FinishLevel, number | null> = { basic: 1.2, mid: 2.1, high: null }
/** Shower walls are tiled at least this high, whatever the rest (m). */
export const SHOWER_TILE_HEIGHT = 2.1
/** Shower walls are waterproofed this high, and every wet floor's edge this far up the wall (AS 3740, m). */
export const WATERPROOF = { shower: 1.8, upturn: 0.15 }
/** A toilet room or laundry has a tile skirting this high round it (m), and a laundry a splashback this high behind its tub. */
export const SKIRTING = 0.1
export const SPLASHBACK = 0.6
/** The shower priced in a bathroom with none drawn: 900 × 900 with glass on the front and one side. */
export const SHOWER_ASSUMED = { width: 0.9, depth: 0.9, screen: 'corner' } as const
/** A laundry bench's width when none is drawn (m). */
export const TUB_BENCH_ASSUMED = 1.2

/** What is priced in a room of each kind with no fixture of its own drawn, in words and as fixtures. */
export const ASSUMED: Record<FitOutKind, { words: string; one?: boolean; fixtures: FixturesDrawn }> = {
  bathroom: { words: 'a bath, a shower, a vanity and a toilet', fixtures: { baths: 1, freestandingBaths: 0, showers: [{ ...SHOWER_ASSUMED }], vanities: 1, doubleVanities: 0, toilets: 1, tubs: 0, tubBenches: 0, tubWidth: 0 } },
  toilet: { words: 'a toilet', one: true, fixtures: { baths: 0, freestandingBaths: 0, showers: [], vanities: 0, doubleVanities: 0, toilets: 1, tubs: 0, tubBenches: 0, tubWidth: 0 } },
  laundry: { words: 'a laundry bench with its tub', one: true, fixtures: { baths: 0, freestandingBaths: 0, showers: [], vanities: 0, doubleVanities: 0, toilets: 0, tubs: 0, tubBenches: 1, tubWidth: TUB_BENCH_ASSUMED } },
}

const isKind = (k: string): k is FitOutKind => (FIT_OUT_KINDS as readonly string[]).includes(k)

/** A room's fixtures: those drawn in it, else its kind's default set. */
const fixturesOf = (r: WetRoomCount): FixturesDrawn => (r.drawn ? r.fixtures : ASSUMED[r.kind].fixtures)

/** The length of wall a shower stands against: three sides in a recess (front screen, or none), two in a corner (m). */
const showerWalls = (s: FixturesDrawn['showers'][number]) => (s.screen === 'corner' ? s.width + s.depth : s.width + 2 * s.depth)

/** What a line's rooms add up to, for its components. */
interface Totals {
  rooms: number
  floor: number
  waterproofed: number
  wallTiled: number
  skirting: number
  f: Omit<FixturesDrawn, 'showers'> & { showers: number; cornerScreens: number; frontScreens: number }
  /** Rooms with a mirror or rails to fix. */
  fitted: number
}

function totalsOf(rooms: WetRoomCount[], level: FinishLevel): Totals {
  const t: Totals = {
    rooms: rooms.length,
    floor: 0,
    waterproofed: 0,
    wallTiled: 0,
    skirting: 0,
    f: { baths: 0, freestandingBaths: 0, showers: 0, cornerScreens: 0, frontScreens: 0, vanities: 0, doubleVanities: 0, toilets: 0, tubs: 0, tubBenches: 0, tubWidth: 0 },
    fitted: 0,
  }
  for (const r of rooms) {
    const f = fixturesOf(r)
    t.floor += r.area
    const shower = f.showers.reduce((a, s) => a + showerWalls(s), 0)
    // Bathrooms and laundries have a floor waste, so their floor is waterproofed, and up the walls
    // round it; a toilet room's floor needs only to resist water, which its tiles do.
    if (r.kind !== 'toilet') t.waterproofed += r.area + r.perimeter * WATERPROOF.upturn + shower * WATERPROOF.shower
    if (r.kind === 'bathroom') {
      const h = Math.min(r.height, BATHROOM_TILE_HEIGHT[level] ?? r.height)
      const showerUp = Math.min(r.height, SHOWER_TILE_HEIGHT)
      t.wallTiled += r.perimeter * h + shower * Math.max(0, showerUp - h)
    } else {
      t.skirting += r.perimeter
      t.wallTiled += r.perimeter * SKIRTING + f.tubWidth * SPLASHBACK
    }
    for (const k of ['baths', 'freestandingBaths', 'vanities', 'doubleVanities', 'toilets', 'tubs', 'tubBenches', 'tubWidth'] as const) t.f[k] += f[k]
    t.f.showers += f.showers.length
    t.f.cornerScreens += f.showers.filter(s => s.screen === 'corner').length
    t.f.frontScreens += f.showers.filter(s => s.screen === 'front').length
    // A laundry has nothing on its walls to fix.
    if (r.kind !== 'laundry') t.fitted++
  }
  return t
}

const w = (x: number) => (x > 0 ? `, with ${pct(x)} waste` : '')

export function buildWetrooms(ctx: BuildContext, takeoff: WetroomsTakeoff): Component[] | null {
  const kind = ctx.rate
  if (!isKind(kind)) return null
  const rooms = takeoff.rooms.filter(r => r.kind === kind)
  if (!rooms.length) return null
  const level = finishLevel(ctx.choices.finish)
  const t = totalsOf(rooms, level)
  const f = t.f
  const tileHeight = BATHROOM_TILE_HEIGHT[level]
  const walls =
    kind === 'bathroom'
      ? `Wall tiles, ${tileHeight ? `${tileHeight} m up the walls${f.showers && tileHeight < SHOWER_TILE_HEIGHT ? `, the shower’s to ${SHOWER_TILE_HEIGHT} m` : ''}` : 'to the ceiling'}${w(WASTE.tiles)}`
      : `Wall tiles: a ${SKIRTING * 1000} mm skirting${f.tubWidth > 0 ? `, and ${SPLASHBACK} m up behind the tub` : ''}${w(WASTE.tiles)}`
  const basins = f.vanities + 2 * f.doubleVanities + f.tubs + f.tubBenches
  const parts = nonZero([
    part(ctx, P.membrane, withWaste(t.waterproofed, WASTE.membrane), `Waterproofing membrane: the floor${f.showers ? ',' : ' and'} ${WATERPROOF.upturn * 1000} mm up the walls round it${f.showers ? `, and the shower walls to ${WATERPROOF.shower} m` : ''}${w(WASTE.membrane)}`),
    part(ctx, P.waterproofing, t.waterproofed),
    part(ctx, P.floorTiles, withWaste(t.floor, WASTE.tiles), `Floor tiles${w(WASTE.tiles)}`),
    part(ctx, P.screed, t.floor),
    part(ctx, P.floorLaying, t.floor),
    part(ctx, P.wallTiles, withWaste(t.wallTiled, WASTE.tiles), walls),
    part(ctx, P.adhesive, t.wallTiled),
    part(ctx, P.wallLaying, kind === 'bathroom' ? t.wallTiled : t.wallTiled - t.skirting * SKIRTING, kind === 'bathroom' ? P.wallLaying.label : 'Tiler laying the splashback'),
    part(ctx, P.skirtingLaying, t.skirting),
    part(ctx, P.bath, f.baths),
    part(ctx, P.bathHob, f.baths),
    part(ctx, P.bathMixer, f.baths),
    part(ctx, P.freestandingBath, f.freestandingBaths),
    part(ctx, P.floorMixer, f.freestandingBaths),
    part(ctx, P.showerMixer, f.showers),
    part(ctx, P.cornerScreen, f.cornerScreens),
    part(ctx, P.frontScreen, f.frontScreens),
    part(ctx, P.vanity, f.vanities),
    part(ctx, P.doubleVanity, f.doubleVanities),
    part(ctx, P.tub, f.tubs),
    part(ctx, P.tubBench, f.tubBenches),
    part(ctx, P.basinMixer, basins, basins === 1 ? 'Mixer tap' : `Mixer taps, one for each ${kind === 'laundry' ? 'tub' : 'basin'}`),
    part(ctx, P.toilet, f.toilets),
    part(ctx, P.mirror, f.vanities + f.doubleVanities),
    part(ctx, kind === 'toilet' ? P.toiletAccessories : P.accessories, kind === 'laundry' ? 0 : t.rooms),
    part(ctx, P.fixing, t.fitted),
  ])
  if (!parts.length) return null
  return [...parts, sundries(ctx, P.sundries, parts)]
}

/** The line's note for its rooms with no fixture drawn: what is priced in them instead. Empty when every room has its own. */
export function assumedNote(takeoff: WetroomsTakeoff | null | undefined, kind: string): string {
  if (!takeoff || !isKind(kind)) return ''
  const rooms = takeoff.rooms.filter(r => r.kind === kind)
  const bare = rooms.filter(r => !r.drawn)
  if (!bare.length) return ''
  const where = bare.length === rooms.length ? (rooms.length > 1 ? ' in each' : '') : ` in ${bare.map(r => r.name).join(', ')}`
  return `${ASSUMED[kind].words} assumed${where}: ${ASSUMED[kind].one ? 'draw one to count it' : 'draw them to count them'}`
}

/**
 * The rooms whose floors are tiled on a wet room line built up here, so the floor finishes line
 * leaves them out: those with a floor finish, on a line whose flat rate the project hasn't changed
 * (a changed rate prices the line flat, and the flat fit-out has no floor in it).
 */
export function tiledFloors(takeoff: WetroomsTakeoff | null | undefined, data: Pick<CostsData, 'rates'>): { count: number; area: number; ids: string[] } {
  const out = { count: 0, area: 0, ids: [] as string[] }
  for (const r of takeoff?.rooms ?? []) {
    if (!r.finished || data.rates[r.kind] !== undefined) continue
    out.count++
    out.area += r.area
    out.ids.push(r.id)
  }
  return out
}

export default defineTrade({
  id: TRADE,
  label: 'Bathrooms, toilets and laundries',
  rates: ['bathroom', 'toilet', 'laundry'],
  prices: Object.values(P),
  takeoff: wetroomsTakeoff,
  build: buildWetrooms,
})
