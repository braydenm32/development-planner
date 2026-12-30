// Wall frames and roof trusses, timber or steel, built up from what they are made of: prefabricated
// wall frames by the m² of wall drawn (outside walls drawn as masonry have none), roof trusses by
// what each roof covers on plan, ceiling battens under them, lintels and beams over the openings in
// framed outside walls, bracing and tie-down, and the eaves (fascia and lining). See README.md here.

import type { StartingPrice } from '../prices'
import { BEAM_BEARING, BEAM_OVER, frameTakeoff, LINTEL_BANDS, type FrameTakeoff } from '../takeoff/frame'
import { defineTrade, nonZero, part, pct, sundries, withWaste, type BuildContext, type Component } from './parts'

const TRADE = 'frame'
const p = (id: string, label: string, unit: StartingPrice['unit'], price: number, kind: StartingPrice['kind'], source: string): StartingPrice => ({ id: `frame-${id}`, trade: TRADE, label, unit, price, kind, source })

const ROUGH_PLANT = 'Rough figure: frame and truss plants price each house as a whole job from its drawings, and publish no rate;'
const ROUGH_CARPENTER = 'Rough figure: frame carpenters quote lock-up as a whole job, at about $70–110 an hour a carpenter;'

/** The frame trade's starting prices. */
export const P = {
  wallFrames: p('wall-frames', 'Wall frames, prefabricated pine, supplied', 'm²', 48, 'materials', `${ROUGH_PLANT} 90 mm pine wall frames delivered come to about $40–55 per m² of wall.`),
  steelWallFrames: p('steel-wall-frames', 'Wall frames, prefabricated light steel, supplied', 'm²', 60, 'materials', `${ROUGH_PLANT} light steel wall frames delivered come to about a quarter over pine, $50–70 per m² of wall.`),
  standing: p('standing', 'Carpenter standing the wall frames', 'm²', 28, 'labour', `${ROUGH_CARPENTER} standing, plumbing and fixing prefabricated frames comes to about $22–35 per m² of wall.`),
  trusses: p('trusses', 'Roof trusses, pine, supplied', 'm²', 42, 'materials', `${ROUGH_PLANT} pine trusses delivered come to about $35–50 per m² of roof on plan, girders and gable ends included.`),
  steelTrusses: p('steel-trusses', 'Roof trusses, light steel, supplied', 'm²', 52, 'materials', `${ROUGH_PLANT} light steel trusses delivered come to about a quarter over pine, $45–62 per m² of roof on plan.`),
  erecting: p('erecting', 'Carpenter standing and bracing the roof trusses', 'm²', 24, 'labour', `${ROUGH_CARPENTER} standing, tying down and bracing trusses comes to about $18–30 per m² of roof on plan.`),
  battens: p('battens', 'Ceiling battens, steel furring channel', 'm²', 5, 'materials', 'Rough figure: steel furring channel at 450 mm centres with its clips, about $1.80–2.50 a metre at about 2.3 m a m² of ceiling.'),
  battenFixing: p('batten-fixing', 'Fixing ceiling battens', 'm²', 6, 'labour', `${ROUGH_CARPENTER} about $5–8 per m² of ceiling.`),
  bracing: p('bracing', 'Bracing and tie-down: bracing ply and straps, tie-down rods and straps', 'm²', 6, 'materials', 'Rough figure: structural ply and strap bracing, tie-down rods and cyclone straps for a framed house, about $5–8 per m² of wall frame.'),
  bracingFixing: p('bracing-fixing', 'Fixing bracing and tie-down', 'm²', 4, 'labour', `${ROUGH_CARPENTER} about $3–5 per m² of wall frame.`),
  lintelSmall: p('lintel-small', 'Lintel, up to 1.2 m wide', 'each', 45, 'materials', 'Rough figure: a laminated pine or LVL lintel for a small window, about $35–60 from a frame plant or timber yard.'),
  lintelMid: p('lintel-mid', 'Lintel, 1.2 to 2.4 m wide', 'each', 110, 'materials', 'Rough figure: a laminated pine or LVL lintel for a large window or sliding door, about $80–140.'),
  lintelWide: p('lintel-wide', 'Lintel, 2.4 to 3 m wide', 'each', 190, 'materials', 'Rough figure: a deep LVL or hardwood lintel for a wide opening, about $150–240.'),
  beam: p('beam', 'Beam over a garage door or an opening over 3 m, LVL or steel', 'm', 130, 'materials', 'Rough figure: a deep LVL or a steel beam sized by the engineer, about $90–180 a metre.'),
  beamFixing: p('beam-fixing', 'Lifting in and fixing a beam', 'each', 250, 'labour', `${ROUGH_CARPENTER} two carpenters for an hour or two a beam, with its posts and fixings.`),
  fascia: p('fascia', 'Fascia and barge boards, steel, prefinished', 'm', 22, 'materials', 'Rough figure: prefinished steel fascia and barge, about $16–28 a metre with its brackets.'),
  fasciaFixing: p('fascia-fixing', 'Fixing fascia and barge boards', 'm', 18, 'labour', `${ROUGH_CARPENTER} about $14–24 a metre of eaves.`),
  eavesLining: p('eaves-lining', 'Eaves lining sheets, fibre cement', 'm²', 14, 'materials', 'Rough figure: 4.5 mm fibre cement eaves lining with its joiners, about $11–18 per m².'),
  eavesFixing: p('eaves-fixing', 'Framing and lining the eaves', 'm²', 45, 'labour', `${ROUGH_CARPENTER} trimmers and lining under the overhang, slow overhead work, about $35–60 per m².`),
  sundries: p('sundries', 'Fixings and sundries', 'share', 0.06, 'materials', 'Rough figure: what the list doesn’t name, such as nails and screws, framing anchors, joist hangers, packers and delivery, as 6% of the materials.'),
} satisfies Record<string, StartingPrice>

/** Waste on each material, as a share. Frames and trusses are made to size: none. */
const WASTE = { battens: 0.1, bracing: 0.05, fascia: 0.05, lining: 0.1 }

const w = (x: number) => `, with ${pct(x)} waste`
const m2 = (x: number) => `${x.toFixed(1)} m²`
const openings = (n: number) => `${n} opening${n === 1 ? '' : 's'}`

function buildFrame(ctx: BuildContext, t: FrameTakeoff): Component[] | null {
  const steel = ctx.rate === 'frame-steel'
  if (!steel && ctx.rate !== 'frame-timber') return null
  // Double brick picked in Materials: every outside wall is two skins of brick, with no frame, and
  // the cladding carries its lintels. The wall between split levels isn't an outside one, so nothing
  // prices it as brick: it stays framed.
  const brick = ctx.choices.walls === 'double-brick'
  const between = t.walls.between ?? 0
  const outside = brick ? 0 : t.walls.outside
  const inside = brick ? t.walls.inside + between : t.walls.inside
  const walls = outside + inside
  const { bands, beams } = brick ? (t.lintels.between ?? { bands: [0, 0, 0], beams: { count: 0, length: 0 } }) : t.lintels
  const roof = t.roof.plan
  const band = (x: number) => `${x.toFixed(1)} m`
  const parts = [
    part(ctx, steel ? P.steelWallFrames : P.wallFrames, walls, `${steel ? 'Steel' : 'Pine'} wall frames, supplied: ${m2(outside)} outside, ${m2(inside)} inside${brick && between > 0 ? ' and between the levels' : ''}`),
    part(ctx, P.standing, walls),
    part(ctx, P.bracing, withWaste(walls, WASTE.bracing), `${P.bracing.label}${w(WASTE.bracing)}`),
    part(ctx, P.bracingFixing, walls),
    part(ctx, P.lintelSmall, bands[0], `Lintels over ${openings(bands[0])} up to ${band(LINTEL_BANDS[0])} wide`),
    part(ctx, P.lintelMid, bands[1], `Lintels over ${openings(bands[1])} ${band(LINTEL_BANDS[0])} to ${band(LINTEL_BANDS[1])} wide`),
    part(ctx, P.lintelWide, bands[2], `Lintels over ${openings(bands[2])} ${band(LINTEL_BANDS[1])} to ${band(LINTEL_BANDS[2])} wide`),
    part(ctx, P.beam, beams.length, `Beams over garage doors and openings wider than ${band(BEAM_OVER)}: ${beams.count}, each ${BEAM_BEARING * 1000} mm past both sides`),
    part(ctx, P.beamFixing, beams.count),
    part(ctx, steel ? P.steelTrusses : P.trusses, roof, `${steel ? 'Steel' : 'Pine'} roof trusses, supplied, for ${m2(roof)} of roof on plan`),
    part(ctx, P.erecting, roof),
    part(ctx, P.battens, withWaste(roof, WASTE.battens), `Ceiling battens under the roof, steel furring channel${w(WASTE.battens)}`),
    part(ctx, P.battenFixing, roof),
    part(ctx, P.fascia, withWaste(t.eaves.length, WASTE.fascia), `${P.fascia.label}, round the eaves${w(WASTE.fascia)}`),
    part(ctx, P.fasciaFixing, t.eaves.length),
    part(ctx, P.eavesLining, withWaste(t.eaves.area, WASTE.lining), `${P.eavesLining.label}, under the overhang${w(WASTE.lining)}`),
    part(ctx, P.eavesFixing, t.eaves.area),
  ]
  const kept = nonZero(parts)
  if (!kept.length) return null
  return [...kept, sundries(ctx, P.sundries, kept)]
}

export default defineTrade({
  id: TRADE,
  label: 'Wall frames and roof trusses',
  rates: ['frame-timber', 'frame-steel'],
  prices: Object.values(P),
  takeoff: frameTakeoff,
  build: buildFrame,
})
