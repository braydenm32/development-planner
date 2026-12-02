// Electrical, built up from its points: power points, lights and switches counted room by room
// (../takeoff/electrical.ts says what each kind of room gets), exhaust fans, smoke alarms, data and
// TV points, circuits of their own for the oven, cooktop, hot water and air conditioning, the
// switchboard and the mains from the street. Prices per point are for a new house, wired in the
// open frame before the plaster goes on: well under the fitted-to-an-existing-house prices.

import type { StartingPrice } from '../prices'
import { electricalTakeoff, HOUSE, ROOM_POINTS, type ElectricalTakeoff } from '../takeoff/electrical'
import { defineTrade, nonZero, part, pct, sundries, withWaste, type BuildContext, type Component } from './parts'

const TRADE = 'electrical'
const p = (id: string, label: string, unit: StartingPrice['unit'], price: number, kind: StartingPrice['kind'], source: string, finish?: true): StartingPrice => ({
  id: `elec-${id}`,
  trade: TRADE,
  label,
  unit,
  price,
  kind,
  source,
  ...(finish ? { finish } : {}),
})

const SHOP = 'Rough figure: at an electrical wholesaler or a hardware chain,'

/** The electrical trade's starting prices. */
export const P = {
  power: p('power', 'Double power point', 'each', 18, 'materials', `${SHOP} about $12–25 for a standard double power point.`, true),
  light: p('light', 'LED downlight', 'each', 30, 'materials', `${SHOP} about $20–45 for a dimmable LED downlight with its driver.`, true),
  switch: p('switch', 'Light switch and plate', 'each', 14, 'materials', `${SHOP} about $8–20 a switch plate.`, true),
  data: p('data', 'Data or TV outlet', 'each', 22, 'materials', `${SHOP} about $15–30 an outlet, with its share of cable.`),
  fan: p('fan', 'Exhaust fan, ducted outside', 'each', 150, 'materials', `${SHOP} about $100–220 for a ceiling exhaust fan with its duct.`),
  smoke: p('smoke', 'Smoke alarm, mains powered and linked', 'each', 70, 'materials', `${SHOP} about $50–90 for a 240 V photoelectric alarm that links to the others.`),
  outsideLight: p('outside-light', 'Outside wall light', 'each', 60, 'materials', `${SHOP} about $40–90 for a weatherproof wall light.`, true),
  outsidePower: p('outside-power', 'Weatherproof power point', 'each', 45, 'materials', `${SHOP} about $35–60.`),
  cable: p('cable', 'Cable, twin and earth', 'm', 2.2, 'materials', `${SHOP} about $200–250 a 100 m roll of 2.5 mm² twin and earth.`),
  point: p(
    'point',
    'Wiring a point and fitting it off, in an open frame',
    'each',
    70,
    'labour',
    'Rough figure: What’s the Damage puts Wollongong electricians at $86 / $110 / $160 an hour (GST included); a point in a new house takes about 35–40 minutes between running its cable before the plaster and fitting it off after, so about $65–75. Fitted to an existing house the same page says $215 a power point and $120 a downlight.',
  ),
  circuit: p('circuit', 'A circuit of its own: heavy cable, breaker and isolator', 'each', 120, 'materials', `${SHOP} about $90–160 for the cable run, a breaker and an isolating switch.`),
  circuitLabour: p('circuit-labour', 'Running a circuit of its own and connecting it', 'each', 200, 'labour', 'Rough figure: about 2 hours of an electrician at What’s the Damage’s typical $110 an hour (Wollongong), GST included.'),
  board: p('board', 'Switchboard: enclosure, main switch and safety switches for each circuit', 'each', 1000, 'materials', `${SHOP} about $800–1,300 for a board with 12–16 combined safety switches and breakers.`),
  boardFitting: p(
    'board-fitting',
    'Fitting and connecting the switchboard',
    'each',
    600,
    'labour',
    'Rough figure: about a day’s work; What’s the Damage puts a switchboard upgrade on an existing house in Wollongong at $970 / $2,425 / $3,775 with the board, more than a new one because the old one comes out.',
  ),
  mains: p(
    'mains',
    'Mains from the street: the service cable to the meter box, by a Level 2 electrician',
    'each',
    3050,
    'labour',
    'What’s the Damage, electricians in Wollongong: a new service main $1,400–4,700 (GST included), by a Level 2 service provider; the middle of that.',
  ),
  sundries: p('sundries', 'Fixings and sundries', 'share', 0.05, 'materials', 'Rough figure: what the list doesn’t name, such as mounting blocks, clips, conduit, junction boxes and labels, as 5% of the materials.'),
} satisfies Record<string, StartingPrice>

/** Cable to a point, from the board or the point before it (m), and the waste on it. */
export const CABLE_PER_POINT = 10
export const CABLE_WASTE = 0.1

const n = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`
const R = ROOM_POINTS

export function buildElectrical(ctx: BuildContext, t: ElectricalTakeoff): Component[] | null {
  if (ctx.line !== 'electrical') return null
  const inside = t.power + t.lights + t.switches + t.data + t.tv + t.fans + t.smokeAlarms
  const outside = t.outsideLights + t.outsidePower
  const points = inside + outside
  const c = t.circuits
  const circuits = c.oven + c.cooktop + c.hotWater + c.airCon
  const rooms = Object.values(t.rooms).reduce((s, x) => s + x.count, 0)
  const parts = [
    part(ctx, P.power, t.power, `Double power points in ${n(rooms, 'room')}: ${R.bedroom.power} a bedroom, ${R.living.power} a living room, ${R.kitchen.power} a kitchen, ${R.bathroom.power} a bathroom, more in big rooms`),
    part(ctx, P.light, t.lights, `LED downlights, about one each ${R.bedroom.lightEach} m² of room`),
    part(ctx, P.switch, t.switches, `Light switches, one or two a room`),
    part(ctx, P.data, t.data + t.tv, `Data and TV points: bedrooms, studies and living rooms`),
    part(ctx, P.fan, t.fans, `Exhaust fans, one a bathroom and toilet`),
    part(ctx, P.smoke, t.smokeAlarms, `Smoke alarms, linked: on each of ${n(t.storeys, 'storey')} and outside the bedrooms`),
    part(ctx, P.outsideLight, t.outsideLights, `Outside lights, one at each outside doorway`),
    part(ctx, P.outsidePower, t.outsidePower, `Weatherproof power points outside, ${HOUSE.outsidePower}`),
    part(ctx, P.cable, withWaste(points * CABLE_PER_POINT, CABLE_WASTE), `Cable, about ${CABLE_PER_POINT} m a point for ${n(points, 'point')}, with ${pct(CABLE_WASTE)} waste`),
    part(ctx, P.point, points, `Wiring and fitting off ${n(points, 'point')}`),
    part(ctx, P.circuit, circuits, `Circuits of their own: ${[c.oven && n(c.oven, 'oven'), c.cooktop && n(c.cooktop, 'cooktop'), n(c.hotWater, 'hot water system'), n(c.airCon, 'air conditioner')].filter(Boolean).join(', ')}`),
    part(ctx, P.circuitLabour, circuits, `Running ${n(circuits, 'circuit')} of their own`),
    part(ctx, P.board, 1),
    part(ctx, P.boardFitting, 1),
    part(ctx, P.mains, 1),
  ]
  const kept = nonZero(parts)
  return [...kept, sundries(ctx, P.sundries, kept)]
}

export default defineTrade({
  id: TRADE,
  label: 'Electrical',
  rates: ['electrical'],
  prices: Object.values(P),
  takeoff: electricalTakeoff,
  build: buildElectrical,
})
