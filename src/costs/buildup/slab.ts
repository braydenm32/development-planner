// Slabs and floors, built up from what they are made of: a slab on ground (a raft with edge and
// internal beams), a waffle pod slab, bearers and joists on piers, and the framed upper floors. The
// suspended slab stays at its flat rate. See README.md here.

import type { StartingPrice } from '../prices'
import { JOIST_SPAN, slabTakeoff, type GroundFloor, type SlabTakeoff, type UpperBeams } from '../takeoff/slab'
import { defineTrade, nonZero, part, pct, sundries, withWaste, type BuildContext, type Component } from './parts'

const TRADE = 'slab'
const p = (id: string, label: string, unit: StartingPrice['unit'], price: number, kind: StartingPrice['kind'], source: string): StartingPrice => ({ id: `slab-${id}`, trade: TRADE, label, unit, price, kind, source })

const IDLVR = 'iDeliver Trade Centre (Sydney building supplies, GST not stated), December 2026:'
const CONCRETER = 'Rough figure, from the concreter’s hourly rate in the Yellow Pages concreting guide ($70–120 an hour):'

/** The slab and floor trade's starting prices. */
export const P = {
  sitePrep: p('site-prep', 'Site preparation: trim, compact and set out the pad', 'm²', 6, 'labour', 'Rough figure: a small machine and a labourer trimming and compacting the levelled pad, about $4–8 per m²; the bulk cut and fill is on its own lines.'),
  sand: p('sand', 'Sand bed under the slab', 'm³', 90, 'materials', 'Rough figure: bedding or fill sand delivered in Sydney and the Illawarra, about $55–65 a tonne at 1.5 tonnes a m³.'),
  membrane: p('membrane', 'Vapour membrane, 0.2 mm polythene', 'm²', 1.5, 'materials', 'Rough figure: a 200 m² roll of builder’s film is about $250–350.'),
  trenches: p('trenches', 'Digging the beam trenches', 'm', 12, 'labour', 'Rough figure: a small excavator with a 300 mm bucket, about $110 an hour, digging 10 m an hour with the clean-up.'),
  formwork: p('formwork', 'Edge formwork, set up and stripped', 'm', 28, 'labour', 'Rough figure: edge boards and pegs are used again and again, so it is mostly the formworker’s time, about $20–35 a metre.'),
  concrete: p('concrete', 'Concrete, 25 MPa, delivered in full truckloads', 'm³', 345, 'materials', 'What’s the Damage, concreting in Sydney (December 2026, GST included): 25 MPa ready-mix, supply only, $345 / $435 / $550 a m³; a house slab is ordered in full loads, so the low figure. Small loads cost more: Holcim adds $80 for each m³ a load falls short of 4 m³.'),
  mesh: p('mesh', 'Slab mesh, SL72 sheets', 'm²', 10.83, 'materials', `${IDLVR} SL72 mesh $155.95 a 6 × 2.4 m sheet, $10.83 per m² of sheet. SL72 is the mesh the NCC Housing Provisions give for a raft on a class M site.`),
  trenchMesh: p('trench-mesh', 'Trench mesh in the beams, 11 mm bars', 'm', 12.57, 'materials', `${IDLVR} trench mesh, 300 mm wide with 11 mm bars, $75.43 a 6 m length.`),
  ribBars: p('rib-bars', 'Reinforcing bar in the ribs, N12', 'm', 3.5, 'materials', 'Rough figure: N12 deformed bar cut to length, about $18–24 a 6 m length.'),
  chairs: p('chairs', 'Bar chairs and spacers', 'm²', 1.2, 'materials', 'Rough figure: plastic bar chairs about 800 mm apart under the mesh, $25–35 a bag of 100.'),
  steelFixing: p('steel-fixing', 'Fixing the steel: mesh, trench mesh and chairs', 'm²', 9, 'labour', 'Rough figure: a steel fixer laying and tying the mesh and beam steel, about $7–12 per m² of slab. With placing, formwork and preparation it comes to about $60 a m² of labour, inside What’s the Damage’s $86–170 a m² for a plain slab laid and finished, concrete included.'),
  waffleFixing: p('waffle-fixing', 'Laying the pods and fixing the steel: mesh, rib bars and chairs', 'm²', 7, 'labour', 'Rough figure: on a waffle slab the pods are laid by hand on the levelled pad and each rib takes one bar, with no beam trenches to fix steel down into, so a little quicker than a raft, about $5–9 per m².'),
  pods: p('pods', 'Waffle pods, 1090 × 1090 × 300 mm', 'each', 17.5, 'materials', `${IDLVR} 300 mm waffle pods $17.50 each.`),
  podSpacers: p('pod-spacers', 'Pod spacers', 'each', 1.65, 'materials', `${IDLVR} pod spacers $1.65 each.`),
  pump: p('pump', 'Concrete pump visit: a boom pump for four hours, with travel', 'each', 1180, 'labour', 'iSeekPlant, concrete pump hire rates: a 21–30 m boom pump with operator $195–255 an hour and travel $155–195 an hour, plus GST; four hours on site and one travelling at the middle of those, GST added. The Quote Yard puts a NSW house slab booking higher, at $2,500–5,000.'),
  pumpHour: p('pump-hour', 'Concrete pump, an hour more on site for another level', 'each', 248, 'labour', 'iSeekPlant, concrete pump hire rates: a 21–30 m boom pump with operator $195–255 an hour plus GST; the middle, GST added. A split level’s pads are poured on the same visit, moving the boom between them.'),
  pumped: p('pumped', 'Pumping charge per m³ pumped', 'm³', 8.25, 'labour', 'iSeekPlant, concrete pump hire rates: $7–8 a m³ pumped through a line or 21–30 m boom, plus GST; $7.50 with GST added.'),
  placing: p('placing', 'Placing and finishing the concrete: screed and steel trowel', 'm²', 27, 'labour', `${CONCRETER} a crew of four at about $90 an hour places and trowels about 120 m² in a long day.`),
  termite: p('termite', 'Termite protection round the slab edge', 'm', 40, 'labour', 'Rough figure: a licensed installer’s physical or chemical barrier along the slab edge, with collars at pipes through it, about $30–50 a metre fitted.'),
  piers: p('piers', 'Piers: concrete footing and steel stump', 'each', 85, 'materials', 'Rough figure: a pad of concrete (about 0.1 m³) and a galvanised steel stump with its bracket, about $70–100 each.'),
  pierLabour: p('pier-labour', 'Digging and setting each pier', 'each', 95, 'labour', 'Rough figure: auger or hand digging, pouring and setting the stump to height, about an hour and a quarter of a two-person crew.'),
  antCaps: p('ant-caps', 'Ant caps on the piers', 'each', 6, 'materials', 'Rough figure: a galvanised ant cap for a stump, about $4–8 each.'),
  bearers: p('bearers', 'Bearers, treated pine', 'm', 22, 'materials', 'Rough figure: H3 treated pine or hardwood bearers (about 140 × 70 mm or two 140 × 45 mm), about $18–26 a metre.'),
  joists: p('joists', 'Floor joists on piers, 140 × 45 mm treated pine', 'm', 10, 'materials', 'Rough figure: H2 treated pine, MGP10 140 × 45 mm, about $8–12 a metre at a timber yard.'),
  upperJoists: p('upper-joists', 'Upper floor joists, 240 mm engineered (I-joist or LVL)', 'm', 22, 'materials', 'Rough figure: engineered I-joists or LVL about 240 mm deep, $18–28 a metre, spanning between the walls below.'),
  flooring: p('flooring', 'Sheet flooring, 19 mm particleboard', 'm²', 17.85, 'materials', 'Canterbury Timbers (Strathfield South), STRUCTAflor yellow tongue 3600 × 800 × 19 mm: $51.40 a sheet, GST included, $17.85 per m².'),
  glue: p('glue', 'Flooring glue, screws and nails', 'm²', 4, 'materials', 'Rough figure: one tube of flooring adhesive to about two sheets, with the screws and nails, about $3–5 per m².'),
  carpenter: p('carpenter', 'Carpenter: subfloor frame and flooring', 'm²', 55, 'labour', 'Rough figure: a carpenter and labourer setting bearers and joists on the piers and laying the sheets, about $45–65 per m² of floor.'),
  upperCarpenter: p('upper-carpenter', 'Carpenter: upper floor frame and flooring', 'm²', 50, 'labour', 'Rough figure: standing the joists on the walls below, blocking and laying the sheets, about $40–60 per m² of floor.'),
  beams: p('beams', 'Beams under the upper floor, LVL about 360 × 63 mm', 'm', 95, 'materials', 'Rough figure: a 360 × 63 mm LVL beam, about $80–110 a metre at a timber yard, carrying the joists over a room below wider than they span (4.8 m, LP SolidStart span tables).'),
  beamFixing: p('beam-fixing', 'Lifting in and fixing each beam, with its hangers', 'each', 300, 'labour', 'Rough figure: two carpenters for about two hours a beam, lifting it onto its posts or walls, packing it level and fixing the joist hangers, at about $75 an hour each.'),
  secondStorey: p('second-storey', 'What a second storey adds on site: scaffold to the upper floor, edge protection and crane time', 'm', 220, 'labour', 'Rough figure: scaffold and edge protection round an upper floor for the 8–12 weeks of the frame, roof and cladding, about $8,000–14,000 for a house, and a crane for a day or two at $1,500–3,000; per metre round the upper floor. The general site scaffold stays in preliminaries.'),
  sundries: p('sundries', 'Fixings and sundries', 'share', 0.05, 'materials', 'Rough figure: what the list doesn’t name, such as tie wire, plastic edge, tape, curing compound, joist hangers, bracing and offcuts, as 5% of the materials.'),
} satisfies Record<string, StartingPrice>

/**
 * A slab on ground (raft): its thickness, beam sizes (width × depth overall, m) and beam spacing
 * (m). The NCC Housing Provisions (Table 4.2.14c) give a stiffened raft on a class M site under
 * articulated brick veneer beams 400 mm deep with 3-L11TM trench mesh, no more than 6 m apart, and
 * SL72 mesh; 300 mm is a usual beam width.
 */
export const RAFT = { slab: 0.1, edge: { width: 0.3, depth: 0.4 }, internal: { width: 0.3, depth: 0.4 }, spacing: 6, sandBed: 0.05 }
/** A waffle pod slab: pod size and spacing (centre to centre, so 110 mm ribs), pod depth, topping, edge beam width (m); 385 mm deep overall, as the earthworks dig for it. */
export const WAFFLE = { pod: 1.09, module: 1.2, depth: 0.3, topping: 0.085, edge: 0.3 }
/** Bearers and joists on piers: piers along bearers this far apart each way, joists this far apart (m). */
export const PIERS = { grid: 1.8, joists: 0.45 }
/** Upper floor joists this far apart (m). */
export const UPPER = { joists: 0.45 }
/** Waste on each material, as a share. */
export const WASTE = { concrete: 0.05, sand: 0.1, membrane: 0.15, mesh: 0.15, trenchMesh: 0.1, bars: 0.1, timber: 0.1, flooring: 0.1, joists: 0.15, pods: 0.02 }

const w = (x: number) => (x > 0 ? `, with ${pct(x)} waste` : '')
const m = (x: number) => `${Math.round(x * 1000)} mm`

/** Internal beams both ways about RAFT.spacing apart: length (m) inside an edge of `edge` m round `a` m². */
export const internalBeams = (a: number, edge: number) => Math.max(0, (2 * a) / RAFT.spacing - edge / 4)

/**
 * The pump: one visit for the house, on the first line poured, and an hour more for each other
 * level poured on the ground, as a split level's pads are poured on the same visit.
 */
const pumping = (ctx: BuildContext, f: GroundFloor, m3: number): Component[] => {
  const visits = f.visit ? 1 : 0
  const more = f.pours - visits
  return [
    part(ctx, P.pump, visits, 'Concrete pump visit: a boom pump for four hours, with travel'),
    part(ctx, P.pumpHour, more, more === 1 ? 'Concrete pump, an hour more for another level' : `Concrete pump, ${more} hours more for the other levels`),
    part(ctx, P.pumped, m3, 'Pumping charge per m³ pumped'),
  ]
}

/** What every slab poured on the ground has after its concrete and steel: the pump, placing, the steel fixer and termite protection. */
const pour = (ctx: BuildContext, f: GroundFloor, a: number, m3: number, fixing: typeof P.steelFixing): Component[] => [
  ...pumping(ctx, f, m3),
  part(ctx, P.placing, a),
  part(ctx, fixing, a),
  part(ctx, P.termite, f.edge, 'Termite protection along the slab edge'),
]

function raft(ctx: BuildContext, f: GroundFloor, a: number): Component[] {
  const { edge, internal } = RAFT
  const inner = internalBeams(a, f.edge)
  const concrete = withWaste(a * RAFT.slab + f.edge * edge.width * (edge.depth - RAFT.slab) + inner * internal.width * (internal.depth - RAFT.slab), WASTE.concrete)
  return [
    part(ctx, P.sitePrep, a),
    part(ctx, P.sand, withWaste(a * RAFT.sandBed, WASTE.sand), `Sand bed under the slab, ${m(RAFT.sandBed)}${w(WASTE.sand)}`),
    part(ctx, P.membrane, withWaste(a, WASTE.membrane), `Vapour membrane, 0.2 mm polythene, with ${pct(WASTE.membrane)} for laps`),
    part(ctx, P.trenches, f.edge + inner, `Digging the beam trenches: ${f.edge.toFixed(1)} m of edge beam and ${inner.toFixed(1)} m of internal beams`),
    part(ctx, P.formwork, f.edge, 'Edge formwork round the slab, set up and stripped'),
    part(
      ctx,
      P.concrete,
      concrete,
      `Concrete: a ${m(RAFT.slab)} slab, edge beams ${m(edge.width)} wide and ${m(edge.depth)} deep, internal beams ${m(internal.width)} × ${m(internal.depth)} about ${RAFT.spacing} m apart each way${w(WASTE.concrete)}`,
    ),
    part(ctx, P.mesh, withWaste(a, WASTE.mesh), `Slab mesh, SL72, with ${pct(WASTE.mesh)} for laps`),
    part(ctx, P.trenchMesh, withWaste(f.edge + inner, WASTE.trenchMesh), `Trench mesh in the edge and internal beams, with ${pct(WASTE.trenchMesh)} for laps`),
    part(ctx, P.chairs, a),
    ...pour(ctx, f, a, concrete, P.steelFixing),
  ]
}

/** How many pods fit inside the edge beam of a waffle slab of `a` m² with an edge of `edge` m. */
export const podsFor = (a: number, edge: number) => Math.ceil(Math.max(0, a - edge * WAFFLE.edge) / WAFFLE.module ** 2)

function waffle(ctx: BuildContext, f: GroundFloor, a: number): Component[] {
  const pods = podsFor(a, f.edge)
  const rib = (WAFFLE.module ** 2 - WAFFLE.pod ** 2) * WAFFLE.depth
  const ribs = pods * 2 * WAFFLE.module
  // The pad is dug to the slab's full depth by the earthworks, so the edge beam needs no trench.
  const concrete = withWaste(a * WAFFLE.topping + pods * rib + f.edge * WAFFLE.edge * WAFFLE.depth, WASTE.concrete)
  return [
    part(ctx, P.sitePrep, a),
    part(ctx, P.membrane, withWaste(a, WASTE.membrane), `Vapour membrane, 0.2 mm polythene, with ${pct(WASTE.membrane)} for laps`),
    part(ctx, P.formwork, f.edge, 'Edge formwork round the slab, set up and stripped'),
    part(ctx, P.pods, Math.ceil(withWaste(pods, WASTE.pods)), `Waffle pods, ${pods} at ${WAFFLE.module} m apart inside a ${m(WAFFLE.edge)} edge beam${w(WASTE.pods)}`),
    part(ctx, P.podSpacers, pods, 'Pod spacers, one a pod'),
    part(
      ctx,
      P.concrete,
      concrete,
      `Concrete: an ${m(WAFFLE.topping)} topping, ${m(WAFFLE.module - WAFFLE.pod)} ribs between the pods and a ${m(WAFFLE.edge)} edge beam, ${m(WAFFLE.topping + WAFFLE.depth)} deep overall${w(WASTE.concrete)}`,
    ),
    part(ctx, P.mesh, withWaste(a, WASTE.mesh), `Slab mesh, SL72, with ${pct(WASTE.mesh)} for laps`),
    part(ctx, P.ribBars, withWaste(ribs, WASTE.bars), `One N12 bar along each rib${w(WASTE.bars)}`),
    part(ctx, P.trenchMesh, withWaste(f.edge, WASTE.trenchMesh), `Trench mesh in the edge beam, with ${pct(WASTE.trenchMesh)} for laps`),
    part(ctx, P.chairs, a),
    ...pour(ctx, f, a, concrete, P.waffleFixing),
  ]
}

/** Piers on a grid PIERS.grid apart each way, edges included: about a/g² + edge/2g + 1. */
export const piersFor = (a: number, edge: number) => Math.ceil(a / PIERS.grid ** 2 + edge / (2 * PIERS.grid) + 1)

function onPiers(ctx: BuildContext, f: GroundFloor, a: number): Component[] {
  const piers = piersFor(a, f.edge)
  const bearers = a / PIERS.grid + f.edge / 4
  const joists = a / PIERS.joists + f.edge / 4
  return [
    part(ctx, P.piers, piers, `Piers, ${piers} on a ${PIERS.grid} m grid`),
    part(ctx, P.pierLabour, piers, 'Digging and setting the piers'),
    part(ctx, P.antCaps, piers, 'Ant caps, one on each pier'),
    part(ctx, P.bearers, withWaste(bearers, WASTE.timber), `Bearers ${PIERS.grid} m apart${w(WASTE.timber)}`),
    part(ctx, P.joists, withWaste(joists, WASTE.timber), `Floor joists ${m(PIERS.joists)} apart${w(WASTE.timber)}`),
    part(ctx, P.flooring, withWaste(a, WASTE.flooring), `Sheet flooring, 19 mm particleboard${w(WASTE.flooring)}`),
    part(ctx, P.glue, a),
    part(ctx, P.carpenter, a),
  ]
}

/** The beams under the upper floor, where a room below is too wide for its joists: none, nothing shows. */
function beams(ctx: BuildContext, b: UpperBeams): Component[] {
  if (!b.count) return []
  const over = b.spaces === 1 ? 'a room below' : `${b.spaces} rooms below`
  return [
    part(ctx, P.beams, b.length, `Beams under the upper floor: ${b.count}, across ${over} wider than the joists span (${JOIST_SPAN} m), wall to wall`),
    part(ctx, P.beamFixing, b.count, `Lifting in and fixing ${b.count === 1 ? 'the beam' : `the ${b.count} beams`}, with their hangers`),
  ]
}

function upper(ctx: BuildContext, t: SlabTakeoff, a: number): Component[] {
  // The edge round the levels, shared down to the framed part where a slab is drawn under some of it.
  const edge = t.upper.area > 0 ? (t.upper.edge * a) / t.upper.area : 0
  return [
    part(ctx, P.upperJoists, withWaste(a / UPPER.joists, WASTE.joists), `Floor joists ${m(UPPER.joists)} apart, with ${pct(WASTE.joists)} for rim boards, trimmers and waste`),
    part(ctx, P.flooring, withWaste(a, WASTE.flooring), `Sheet flooring, 19 mm particleboard${w(WASTE.flooring)}`),
    part(ctx, P.glue, a),
    part(ctx, P.upperCarpenter, a),
    ...beams(ctx, t.upper.beams),
    part(ctx, P.secondStorey, edge, `What a second storey adds on site: scaffold to the upper floor, edge protection and crane time, ${edge.toFixed(1)} m round it`),
  ]
}

/** The floor a ground line is: its kind's share of the ground, or the slab under a split level. */
function groundOf(ctx: BuildContext, t: SlabTakeoff): GroundFloor | null {
  if (ctx.line === 'floor-slab-under') return t.under
  return t.ground[ctx.rate.replace(/^floor-/, '')] ?? null
}

export function buildSlab(ctx: BuildContext, t: SlabTakeoff): Component[] | null {
  const a = ctx.qty
  let parts: Component[] | null = null
  if (ctx.rate === 'floor-upper') parts = upper(ctx, t, a)
  else {
    const f = groundOf(ctx, t)
    if (!f) return null
    // The edge follows the line's own area, should the two ever differ.
    const g = f.area > 0 && f.area !== a ? { ...f, edge: (f.edge * a) / f.area } : f
    parts = ctx.rate === 'floor-slab' ? raft(ctx, g, a) : ctx.rate === 'floor-waffle' ? waffle(ctx, g, a) : ctx.rate === 'floor-piers' ? onPiers(ctx, g, a) : null
  }
  if (!parts) return null
  const kept = nonZero(parts)
  return [...kept, sundries(ctx, P.sundries, kept)]
}

export default defineTrade({
  id: TRADE,
  label: 'Slab and floor',
  rates: ['floor-slab', 'floor-waffle', 'floor-piers', 'floor-upper'],
  prices: Object.values(P),
  takeoff: slabTakeoff,
  build: buildSlab,
})
