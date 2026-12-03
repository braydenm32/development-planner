// Windows and doors, built up from what they are made of. Each window is priced by its own kind and
// size: a part per window (its kind's frame and sashes) and a part per m² of glass, by frame
// (aluminium or timber) and glazing (single or double), then fitting, flyscreens, reveals and
// flashing tape round it. Internal doors: the door, its frame, hinges, handle and hanging, with
// cavity sliders, double doors and bifolds priced as what they are. External doors: the door and
// frame, lock set, hinges, hanging and weather seals. Garage doors and glass sliding doors stay flat.
// Painting doors is with the linings and paint; head and sill flashings are with the walls.

import type { StartingPrice } from '../prices'
import { openingsTakeoff, type DoorCount, type OpeningsTakeoff, type WindowCount } from '../takeoff/openings'
import type { WindowStyle } from '../../plan/openingStyles'
import { defineTrade, nonZero, part, pct, sundries, withWaste, type BuildContext, type Component } from './parts'

const TRADE = 'openings'
const p = (id: string, label: string, unit: StartingPrice['unit'], price: number, kind: StartingPrice['kind'], source: string, finish?: true): StartingPrice => ({
  id: `open-${id}`,
  trade: TRADE,
  label,
  unit,
  price,
  kind,
  source,
  ...(finish ? { finish } : {}),
})

const ONEFLARE_ALU =
  'Oneflare aluminium windows guide (supply only, GST included): a 900 × 1210 mm sliding window $350, a 2100 × 1450 mm window $750, a 500 × 610 mm awning $205, double-hung from $600; read here as a part per window and about $205 per m², a rough split.'
const TIMBER =
  'Rough figure: Airtasker’s guides put timber-framed windows at $800–1,500 per m² and wooden frames at $800–2,000 a window; split here into a part per window and a part per m², single glazed.'
const AIRTASKER_DOORS = 'Airtasker door hanging guide:'
const HOURS = 'Airtasker door hanging guide: carpenters in Sydney $76–107 an hour;'

/** The openings trade's starting prices. */
export const P = {
  aluFixed: p('alu-fixed', 'Aluminium window, fixed: the part per window', 'each', 70, 'materials', ONEFLARE_ALU, true),
  aluSliding: p('alu-sliding', 'Aluminium window, sliding: the part per window', 'each', 130, 'materials', ONEFLARE_ALU, true),
  aluAwning: p('alu-awning', 'Aluminium window, awning, with its winder: the part per window', 'each', 150, 'materials', ONEFLARE_ALU, true),
  aluDoubleHung: p('alu-double-hung', 'Aluminium window, double-hung, with its balances: the part per window', 'each', 320, 'materials', ONEFLARE_ALU, true),
  aluArea: p('alu-area', 'Aluminium window frame and single glass, per m²', 'm²', 205, 'materials', ONEFLARE_ALU, true),
  timberFixed: p('timber-fixed', 'Timber window, fixed: the part per window', 'each', 200, 'materials', TIMBER, true),
  timberSliding: p('timber-sliding', 'Timber window, sliding: the part per window', 'each', 320, 'materials', TIMBER, true),
  timberAwning: p('timber-awning', 'Timber window, awning, with its winder: the part per window', 'each', 300, 'materials', TIMBER, true),
  timberDoubleHung: p('timber-double-hung', 'Timber window, double-hung, with its balances: the part per window', 'each', 450, 'materials', TIMBER, true),
  timberArea: p('timber-area', 'Timber window frame and single glass, per m²', 'm²', 700, 'materials', TIMBER, true),
  doubleGlazing: p(
    'double-glazing',
    'Double glazing, over single, per m² of glass',
    'm²',
    160,
    'materials',
    'Oneflare aluminium windows guide: plain float glass about $40 per m², double-glazed glass about $200 per m²; the difference.',
  ),
  flyscreens: p('flyscreens', 'Flyscreen for a window that opens', 'each', 50, 'materials', 'Rough figure: an aluminium-framed flyscreen made to size, about $35–70.'),
  windowFitting: p(
    'window-fitting',
    'Fitting a window into the frame: packed, plumb and fixed',
    'each',
    150,
    'labour',
    'Airtasker double glazed windows guide: about 1–3 hours a window at $70–90 an hour for a glazier; about 2 hours into a new open frame.',
  ),
  reveals: p('reveals', 'Timber reveals round a window', 'm', 12, 'materials', 'Rough figure: finger-jointed pine reveal boards for a brick veneer or framed wall, about $8–15 a metre.'),
  tape: p('tape', 'Flashing tape round a window, sealing it to the wall wrap', 'm', 5, 'materials', 'Rough figure: a self-adhesive window flashing tape, about $60–90 a 15–20 m roll; the head and sill flashings are counted with the walls.'),
  intDoor: p('int-door', 'Internal door, hollow core, primed', 'each', 165, 'materials', `${AIRTASKER_DOORS} hollow core doors $124–204, standard size.`, true),
  intFrame: p('int-frame', 'Internal door frame (jamb set), pine', 'each', 110, 'materials', 'Rough figure: a pine jamb set with stops for a standard door, about $90–140 at a hardware chain.'),
  doubleFrame: p('double-frame', 'Door frame for a pair of doors', 'each', 180, 'materials', 'Rough figure: a wider jamb set for a pair of doors, about $150–220.'),
  hinges: p('hinges', 'Door hinges', 'each', 6, 'materials', `${AIRTASKER_DOORS} hinges from $1.50 each; a 100 mm steel butt hinge with screws is about $4–8.`),
  handle: p('handle', 'Door handle, passage set', 'each', 45, 'materials', `${AIRTASKER_DOORS} door knobs $11–195 a pair; a mid passage lever set is about $35–60.`, true),
  flushBolts: p('flush-bolts', 'Flush bolts for the second leaf of a pair', 'each', 30, 'materials', 'Rough figure: a pair of flush bolts, about $20–40.'),
  hanging: p('hanging', 'Hanging a door: fitting the frame, the door, hinges and handle', 'each', 160, 'labour', `${HOURS} about 1.5–2 hours a door in a new house.`),
  cavityUnit: p('cavity-unit', 'Cavity sliding door unit (frame and track)', 'each', 260, 'materials', 'Rough figure: a cavity slider frame kit, about $200–350 at a hardware chain.'),
  cavityPull: p('cavity-pull', 'Flush pulls and latch for a cavity slider', 'each', 45, 'materials', 'Rough figure: a cavity slider pull set, about $30–70.', true),
  cavityFitting: p('cavity-fitting', 'Fitting a cavity slider: the unit into the frame, then the door', 'each', 320, 'labour', `${HOURS} about 3–4 hours, in two visits (before and after the plaster).`),
  bifold: p('bifold', 'Bifold doors, a pair of panels with track and pivots', 'each', 260, 'materials', 'Rough figure: a pair of hollow core bifold panels with the track kit, about $200–320.', true),
  bifoldFitting: p('bifold-fitting', 'Fitting a pair of bifold doors', 'each', 180, 'labour', `${HOURS} about 2 hours a pair.`),
  extDoor: p('ext-door', 'External door, solid, exterior grade', 'each', 550, 'materials', `Rough figure: ${AIRTASKER_DOORS.replace(':', '')} prices solid core internal doors at $176–286 and entry doors with sidelights from $1,299; a plain exterior grade door is about $400–700.`, true),
  frenchDoor: p('french-door', 'External glass door, one of a pair (French doors)', 'each', 500, 'materials', `${AIRTASKER_DOORS} French doors $500 a timber door.`, true),
  extFrame: p('ext-frame', 'External door frame with sill', 'each', 240, 'materials', 'Rough figure: a hardwood or primed jamb set with a sill for an outside door, about $180–300.'),
  extDoubleFrame: p('ext-double-frame', 'External frame with sill for a pair of doors', 'each', 380, 'materials', 'Rough figure: a wider outside jamb set with a sill, about $300–450.'),
  extHinges: p('ext-hinges', 'Door hinges, stainless, for an outside door', 'each', 12, 'materials', `${AIRTASKER_DOORS} hinges from $1.50 each; a stainless 100 mm hinge is about $8–15.`),
  lockSet: p('lock-set', 'Entrance lock set, keyed', 'each', 150, 'materials', `${AIRTASKER_DOORS} locks $30 (knob set) to $350 (digital); a keyed entrance lever set is about $120–200.`, true),
  extHanging: p('ext-hanging', 'Hanging an outside door: frame, door, hinges and lock', 'each', 250, 'labour', `${HOURS} about 2.5 hours a door.`),
  seals: p('seals', 'Weather seals: the door’s seal and a threshold seal', 'each', 60, 'materials', 'Rough figure: a door bottom seal and a perimeter seal, about $40–80 a door.'),
  sundries: p('sundries', 'Fixings and sundries', 'share', 0.05, 'materials', 'Rough figure: what the list doesn’t name, such as packers, screws, sealant, door stops and offcuts, as 5% of the materials.'),
} satisfies Record<string, StartingPrice>

/** Waste on the reveals and the flashing tape, as a share. */
const WASTE = { reveals: 0.1, tape: 0.1 }
/** Hinges on each leaf of a door. */
const HINGES_PER_LEAF = 3

const KIND: Record<WindowStyle, string> = { sliding: 'sliding', awning: 'awning', 'double-hung': 'double-hung', fixed: 'fixed' }
const PER_WINDOW: Record<'aluminium' | 'timber', Record<WindowStyle, StartingPrice>> = {
  aluminium: { fixed: P.aluFixed, sliding: P.aluSliding, awning: P.aluAwning, 'double-hung': P.aluDoubleHung },
  timber: { fixed: P.timberFixed, sliding: P.timberSliding, awning: P.timberAwning, 'double-hung': P.timberDoubleHung },
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const size = (x: number) => String(Number(x.toFixed(2)))
const w = (x: number) => (x > 0 ? `, with ${pct(x)} waste` : '')

function windows(ctx: BuildContext, list: WindowCount[]): Component[] | null {
  const frame = ctx.rate === 'win-timber' ? 'timber' : ctx.rate === 'win-aluminium' || ctx.rate === 'win-double' ? 'aluminium' : null
  if (!frame || !list.length) return null
  const double = ctx.rate === 'win-double'
  // Like windows together, so the fold stays short: "4 sliding windows, 1.8 × 1.2 m".
  const groups = new Map<string, { style: WindowStyle; styled: boolean; width: number; height: number; n: number }>()
  for (const x of list) {
    const key = `${x.style}:${x.styled}:${size(x.width)}x${size(x.height)}`
    const g = groups.get(key)
    if (g) g.n++
    else groups.set(key, { style: x.style, styled: x.styled, width: x.width, height: x.height, n: 1 })
  }
  const sorted = [...groups.entries()].sort(([, a], [, b]) => b.n - a.n || b.width * b.height - a.width * a.height)
  const each = sorted.map(([key, g]) =>
    part(ctx, PER_WINDOW[frame][g.style], g.n, `${plural(g.n, g.styled ? `${KIND[g.style]} window` : 'window')}, ${size(g.width)} × ${size(g.height)} m${g.styled ? '' : ', kind not set: priced as sliding'}`, `${PER_WINDOW[frame][g.style].id}:${key}`),
  )
  const n = list.length
  const glass = ctx.qty
  const opening = list.filter(x => x.style !== 'fixed').length
  const edge = list.reduce((t, x) => t + x.edge, 0)
  const area = `${size(glass)} m² over ${plural(n, 'window')}`
  return [
    ...each,
    part(ctx, frame === 'timber' ? P.timberArea : P.aluArea, glass, `${frame === 'timber' ? 'Timber' : 'Aluminium'} frames and glass by size, ${area}`),
    ...(double ? [part(ctx, P.doubleGlazing, glass, `Double glazing over single, ${area}`)] : []),
    part(ctx, P.flyscreens, opening, `Flyscreens, one for each window that opens (${opening})`),
    part(ctx, P.windowFitting, n, `Fitting ${plural(n, 'window')} into the frame`),
    part(ctx, P.reveals, withWaste(edge, WASTE.reveals), `Timber reveals round ${plural(n, 'window')}${w(WASTE.reveals)}`),
    part(ctx, P.tape, withWaste(edge, WASTE.tape), `Flashing tape round ${plural(n, 'window')}${w(WASTE.tape)}`),
  ]
}

function internalDoors(ctx: BuildContext, list: DoorCount[]): Component[] {
  const hinged = list.filter(d => d.style === 'hinged').length
  // A sliding door inside the house is a cavity slider, as a pocket door is; a pair of pocket doors is two.
  const sliders = list.filter(d => d.style === 'sliding' || d.style === 'pocket').length + 2 * list.filter(d => d.style === 'pocket-double').length
  const pairs = list.filter(d => d.style === 'double').length
  const bifolds = list.filter(d => d.style === 'bifold').length
  const leaves = hinged + sliders + 2 * pairs
  const hung = hinged + 2 * pairs
  const what = [hinged && plural(hinged, 'hinged door'), sliders && plural(sliders, 'cavity slider'), pairs && `${plural(pairs, 'pair')} of doors`].filter(Boolean).join(', ')
  return [
    part(ctx, P.intDoor, leaves, `Doors, hollow core, primed: ${what}`),
    part(ctx, P.intFrame, hinged, `Door frames, ${hinged}`),
    part(ctx, P.doubleFrame, pairs, `Door frames for ${plural(pairs, 'pair')} of doors`),
    part(ctx, P.hinges, hung * HINGES_PER_LEAF, `Hinges, ${HINGES_PER_LEAF} a door`),
    part(ctx, P.handle, hung, `Handles, one a door (a pair has one each side)`),
    part(ctx, P.flushBolts, pairs, `Flush bolts for the second door of each pair`),
    part(ctx, P.hanging, hung, `Hanging ${plural(hung, 'door')}`),
    part(ctx, P.cavityUnit, sliders, `Cavity slider units, ${sliders}`),
    part(ctx, P.cavityPull, sliders),
    part(ctx, P.cavityFitting, sliders, `Fitting ${plural(sliders, 'cavity slider')}`),
    part(ctx, P.bifold, bifolds, `Bifold doors, ${plural(bifolds, 'pair')} of panels with track`),
    part(ctx, P.bifoldFitting, bifolds, `Fitting ${plural(bifolds, 'pair')} of bifold doors`),
  ]
}

function externalDoors(ctx: BuildContext, list: DoorCount[]): Component[] {
  const single = list.filter(d => d.style !== 'double').length
  const pairs = list.length - single
  const leaves = single + 2 * pairs
  return [
    part(ctx, P.extDoor, single, `External doors, solid, exterior grade, ${single}`),
    part(ctx, P.frenchDoor, 2 * pairs, `Glass doors for ${plural(pairs, 'pair')} of French doors`),
    part(ctx, P.extFrame, single, `Frames with sills, ${single}`),
    part(ctx, P.extDoubleFrame, pairs, `Frames with sills for ${plural(pairs, 'pair')} of doors`),
    part(ctx, P.extHinges, leaves * HINGES_PER_LEAF, `Stainless hinges, ${HINGES_PER_LEAF} a door`),
    part(ctx, P.lockSet, list.length, `Entrance lock sets, one a doorway`),
    part(ctx, P.flushBolts, pairs, `Flush bolts for the second door of each pair`),
    part(ctx, P.seals, list.length, `Weather seals, one set a doorway`),
    part(ctx, P.extHanging, leaves, `Hanging ${plural(leaves, 'door')}`),
  ]
}

function buildOpenings(ctx: BuildContext, t: OpeningsTakeoff): Component[] | null {
  const parts =
    ctx.line === 'windows'
      ? windows(ctx, t.windows)
      : ctx.line === 'door-internal' && t.internal.length
        ? internalDoors(ctx, t.internal)
        : ctx.line === 'door-external' && t.external.length
          ? externalDoors(ctx, t.external)
          : null
  if (!parts) return null
  const kept = nonZero(parts)
  return [...kept, sundries(ctx, P.sundries, kept)]
}

export default defineTrade({
  id: TRADE,
  label: 'Windows and doors',
  rates: ['win-aluminium', 'win-double', 'win-timber', 'door-external', 'door-internal'],
  prices: Object.values(P),
  takeoff: openingsTakeoff,
  build: buildOpenings,
})
