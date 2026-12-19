// Rough starting rates for building in NSW, November 2026, including GST: what a trade charges
// to supply and install, before a builder's margin (which the estimate adds as its own line
// when a builder builds it). Every rate can be changed for a project (Review › Costs › Rates),
// and a quote replaces a line's estimate altogether.
//
// Each rate has a materials share: the part of it that is materials (and plant, tip fees or
// fees), the rest being labour. An owner-builder sees the two apart. Where a public guide gave
// a range, the source line names it; where none was found it says so plainly ("Rough figure").
//
// Late in November 2026 the house-building rates that had no public guide behind them (frame,
// upper floors, walls, windows and doors, fit-out, services, deck and garden) were raised by a
// quarter, to the nearest $5 under $1,000 and the nearest $50 above: estimates came in well under
// what one-off houses cost to build. Three of them were raised by half instead, because a quarter
// still left them short of what they usually cost: preliminaries (a builder's own run at 8% or
// more of a house), a suspended slab (formwork, propping and a pump) and drainage, connections
// and hot water (sewer, stormwater, water and a tank on most new houses). Fixed prices (fees, the
// owner-builder permit, site hire) and rates with a public guide behind them (earthworks,
// retaining walls, slabs, metal and concrete tile roofing, the driveway) were left where the
// guides put them.
//
// In December 2026 the lines were checked one by one against what each trade charges, and the
// ones the November rise had pushed past it (or left short) were corrected on their own: the
// bathroom and toilet fit-outs, windows, electrical, the deck, linings and the fees allowance.
// Stairs are priced by the height they climb, and the step between split levels, balustrades on
// high decks, design and drafting and tree removal have lines of their own. Totals moved a few
// percent.

/** When the starting rates were set. */
export const RATES_AS_AT = 'December 2026'

/** How far either way the true cost could reasonably land: the estimate's ± range. */
export const RANGE = 0.2

/** Contingency for the unknown, as a share of everything else (editable per project). */
export const CONTINGENCY = 0.1

/** A builder's margin and overheads on the building work (editable per project). */
export const MARGIN = 0.2

export type GroupId = 'prelims' | 'site' | 'floor' | 'frame' | 'roof' | 'walls' | 'openings' | 'fitout' | 'services' | 'outside' | 'fees' | 'gov'

export const GROUPS: { id: GroupId; label: string }[] = [
  { id: 'prelims', label: 'Preliminaries' },
  { id: 'site', label: 'Site works' },
  { id: 'floor', label: 'Slab and floor' },
  { id: 'frame', label: 'Frame' },
  { id: 'roof', label: 'Roof' },
  { id: 'walls', label: 'Walls and cladding' },
  { id: 'openings', label: 'Windows and doors' },
  { id: 'fitout', label: 'Fit-out' },
  { id: 'services', label: 'Services' },
  { id: 'outside', label: 'Outside' },
  { id: 'fees', label: 'Fees and allowances' },
  { id: 'gov', label: 'Council and government fees (rough)' },
]

/** The groups the builder's margin goes on: the building work, so not the fees. */
export const WORKS_GROUPS: GroupId[] = ['prelims', 'site', 'floor', 'frame', 'roof', 'walls', 'openings', 'fitout', 'services', 'outside']

/** The unit a rate is per: an area, a volume, one of something, or a lump sum. */
export type Unit = 'm²' | 'm³' | 'm² face' | 'm' | 'each' | 'room' | 'item'

export interface StartingRate {
  id: string
  group: GroupId
  /** What it buys, as the rates list names it. */
  label: string
  unit: Unit
  /** $ per unit, including GST. For a fit-out rate, at a mid finish. */
  rate: number
  /** The share of the rate that is materials (plant, tip fees and fees count as materials), 0 to 1. */
  materials: number
  /** Where the figure comes from, in a line. */
  source: string
  /** Scaled by the finish level (basic, mid, high). */
  finish?: boolean
}

/** The rates' groups as Review › Costs › Rates folds them, with the margin and contingency last. */
export const RATE_GROUPS = GROUPS.filter(g => g.id !== 'gov')

const OB_PERMIT = 'NSW owner-builder permit $233 (July 2026 to June 2027 fees, nsw.gov.au); the approved course, needed for work over $20,000, from about $180 (Edway, 2026)'

// Reviewed in November 2026 (audit C57): a mid-finish design came to about half the low end of
// the guide below. Part of the gap is the guide itself (custom-built houses), part was items a
// builder prices that no line counted: preliminaries and the fix-out. Those are lines now, and
// the frame, slab, linings and electrical rates moved up to the middle of what trades quote.
// The rates with no guide behind them were then raised by a quarter, three of them by half, and
// corrected line by line in December (see the top of this file).
export const STARTING_RATES = [
  // Preliminaries
  { id: 'prelims', group: 'prelims', label: 'Preliminaries: supervision, insurance, scaffolding and cleaning', unit: 'm²', rate: 255, materials: 0.5, source: 'Rough figure per m² of floor: a builder’s site supervision, home warranty insurance (HBCF), scaffolding, cleaning and the like, often 6–10% of a house.' },
  // Site works
  { id: 'site-setup', group: 'site', label: 'Site set-up: temporary fence, toilet, skips', unit: 'item', rate: 9500, materials: 0.6, source: 'Rough figure: hire for about six months.' },
  { id: 'cut', group: 'site', label: 'Dig out (cut), machine and operator', unit: 'm³', rate: 55, materials: 0.35, source: 'Oneflare excavation guide: $30–50/m³ in plain soil, up to $150/m³ with rock or roots.' },
  { id: 'fill', group: 'site', label: 'Fill from the site, placed and compacted', unit: 'm³', rate: 45, materials: 0.3, source: 'Rough figure, near the cost of digging it.' },
  { id: 'topsoil', group: 'site', label: 'Strip topsoil and stockpile it, machine', unit: 'm²', rate: 5, materials: 0.2, source: 'Rough figure: a machine strips 100–150 mm and pushes it into a stockpile; carting it away is on the take-away line.' },
  { id: 'spoil', group: 'site', label: 'Take away spare earth: trucks and tip fees', unit: 'm³', rate: 85, materials: 0.65, source: 'Rough figure for clean fill to a Sydney or Illawarra tip.' },
  { id: 'import', group: 'site', label: 'Bring in fill, placed and compacted', unit: 'm³', rate: 75, materials: 0.6, source: 'Rough figure.' },
  { id: 'retaining-sleeper', group: 'site', label: 'Retaining walls, concrete sleepers and steel posts', unit: 'm² face', rate: 450, materials: 0.5, source: 'Yellow Pages retaining wall guide, May 2026: sleeper walls $220–650/m².' },
  { id: 'retaining-block', group: 'site', label: 'Retaining walls, reinforced concrete block', unit: 'm² face', rate: 650, materials: 0.45, source: 'Yellow Pages retaining wall guide, May 2026: reinforced block $480–700/m², Besser block $550–850/m².' },
  { id: 'tree-removal', group: 'site', label: 'Trees removed: felled, taken away, stump ground out', unit: 'each', rate: 2500, materials: 0.3, source: 'Rough figure for a medium tree felled, taken away and its stump ground out; a large tree costs more.' },
  // Slab and floor
  { id: 'floor-slab', group: 'floor', label: 'Slab on ground', unit: 'm²', rate: 185, materials: 0.5, source: 'Yellow Pages slab guide, May 2026: $75–110/m², plus site preparation, steel, formwork, a pump and termite protection.' },
  { id: 'floor-waffle', group: 'floor', label: 'Waffle pod slab', unit: 'm²', rate: 155, materials: 0.5, source: 'Rough figure: a little under a slab on ground.' },
  { id: 'floor-piers', group: 'floor', label: 'Bearers and joists on piers, with flooring', unit: 'm²', rate: 250, materials: 0.5, source: 'Rough figure.' },
  { id: 'floor-suspended', group: 'floor', label: 'Suspended slab', unit: 'm²', rate: 570, materials: 0.45, source: 'Rough figure: formwork, propping and more steel.' },
  { id: 'floor-upper', group: 'floor', label: 'Upper floor framing and flooring', unit: 'm²', rate: 400, materials: 0.5, source: 'Rough figure: framing, flooring and the extra a second storey costs (scaffold, cranage, structure). Double storeys run 10–20% more per m² than single (co-architecture and homebuilds.com.au, Nov 2026).' },
  { id: 'piers-upper', group: 'floor', label: 'Piers under an upper floor where there’s no floor below', unit: 'each', rate: 550, materials: 0.45, source: 'Rough figure: a steel or timber post on a concrete pad footing, a storey or so tall, with its bearer’s share and subfloor bracing. Over 3 m, an engineer’s design (AS 1684 cl 3.7.3).' },
  { id: 'step-wall', group: 'floor', label: 'Step between floor levels: retaining wall or deep edge beam', unit: 'm² face', rate: 650, materials: 0.45, source: 'Priced as a reinforced block retaining wall.' },
  // Frame
  { id: 'frame-timber', group: 'frame', label: 'Wall frames and roof trusses, timber', unit: 'm²', rate: 325, materials: 0.55, source: 'Rough figure per m² of floor, with the carpentry to lock-up: eaves, fascia and wrap.' },
  { id: 'frame-steel', group: 'frame', label: 'Wall frames and roof trusses, steel', unit: 'm²', rate: 370, materials: 0.6, source: 'Rough figure: about 10–15% over timber.' },
  { id: 'stairs-rise', group: 'frame', label: 'Stairs, built and fixed, per metre climbed', unit: 'm', rate: 4000, materials: 0.5, source: 'Rough figure, with its balustrade and handrail: a full flight of about 3 m is about $12,000.' },
  // Roof
  { id: 'roof-colorbond', group: 'roof', label: 'Roofing, Colorbond, with sarking and gutters', unit: 'm²', rate: 115, materials: 0.55, source: 'Yellow Pages Colorbond guide, May 2026: $80–150/m² installed.' },
  { id: 'roof-concrete-tile', group: 'roof', label: 'Roofing, concrete tile, with sarking and gutters', unit: 'm²', rate: 120, materials: 0.5, source: 'Rough figure: about the same as Colorbond.' },
  { id: 'roof-terracotta', group: 'roof', label: 'Roofing, terracotta tile, with sarking and gutters', unit: 'm²', rate: 205, materials: 0.55, source: 'Rough figure.' },
  // Walls and cladding
  { id: 'wall-brick', group: 'walls', label: 'External walls, brick veneer', unit: 'm²', rate: 240, materials: 0.45, source: 'Rough figure, with wrap and insulation.' },
  { id: 'wall-weatherboard', group: 'walls', label: 'External walls, weatherboard', unit: 'm²', rate: 190, materials: 0.55, source: 'Rough figure, painted, with wrap and insulation.' },
  { id: 'wall-fibre-cement', group: 'walls', label: 'External walls, fibre cement', unit: 'm²', rate: 150, materials: 0.5, source: 'Rough figure, painted, with wrap and insulation.' },
  {
    id: 'wall-double-brick',
    group: 'walls',
    label: 'External walls, double brick (masonry)',
    unit: 'm²',
    rate: 330,
    materials: 0.45,
    source: 'Rough figure: two skins of face brick with a cavity, ties, insulation and lintels, about a third over brick veneer. Walls drawn as masonry (300 mm) are priced at it whatever Materials picks. The frame line is left as it is.',
  },
  // Windows and doors
  { id: 'win-aluminium', group: 'openings', label: 'Windows, aluminium', unit: 'm²', rate: 700, materials: 0.8, source: 'Rough figure, supplied and installed. Public guides run lower (Archicentre 2013 $240–500/m², about $400–850 today).', finish: true },
  { id: 'win-double', group: 'openings', label: 'Windows, double glazed', unit: 'm²', rate: 1000, materials: 0.8, source: 'Rough figure: about 40% over single glazed.', finish: true },
  { id: 'win-timber', group: 'openings', label: 'Windows, timber', unit: 'm²', rate: 1650, materials: 0.75, source: 'Rough figure.', finish: true },
  { id: 'door-external', group: 'openings', label: 'External doors, hung with locks', unit: 'each', rate: 2000, materials: 0.7, source: 'Rough figure.', finish: true },
  { id: 'door-stacker', group: 'openings', label: 'Stacker doors, aluminium and glass, installed', unit: 'm²', rate: 950, materials: 0.8, source: 'Rough figure for NSW in late 2026: a three-panel 3.3 m stacker installed runs about $5,000–7,500. Counted by its width × height, not as an external door.' },
  { id: 'door-garage', group: 'openings', label: 'Garage door, sectional, with motor', unit: 'each', rate: 4250, materials: 0.8, source: 'Rough figure for a double door.' },
  { id: 'door-internal', group: 'openings', label: 'Internal doors, hung with handles', unit: 'each', rate: 650, materials: 0.45, source: 'Rough figure, mid finish.', finish: true },
  // Fit-out
  { id: 'linings', group: 'fitout', label: 'Linings, ceiling insulation, cornice and paint', unit: 'm²', rate: 190, materials: 0.4, source: 'Rough figure per m² of floor, mid finish. Plasterboard hung and set runs $41–47 per m² of board (What’s the Damage, Nov–Dec 2026) and a house has about 3 m² of board per m² of floor; then cornice, insulation and paint.', finish: true },
  { id: 'fix-out', group: 'fitout', label: 'Fix-out: skirting, architraves, wardrobes and shelves', unit: 'm²', rate: 125, materials: 0.5, source: 'Rough figure per m² of floor, mid finish. Checked against co-architecture’s NSW 2026 cost calculator, Nov 2026.', finish: true },
  { id: 'floor-finishes', group: 'fitout', label: 'Floor finishes: tiles, timber or carpet', unit: 'm²', rate: 140, materials: 0.5, source: 'Rough figure, mid finish. Checked against co-architecture’s NSW 2026 cost calculator, Nov 2026.', finish: true },
  { id: 'kitchen', group: 'fitout', label: 'Kitchen: cabinets, benchtops and appliances', unit: 'room', rate: 42000, materials: 0.7, source: 'Rough figure, mid finish. Checked against co-architecture’s NSW 2026 cost calculator, Nov 2026.', finish: true },
  { id: 'bathroom', group: 'fitout', label: 'Bathroom, tiled and fitted out', unit: 'room', rate: 22000, materials: 0.5, source: 'The fit-out alone: waterproofing, tiles, vanity, screen, bath, toilet and taps. Its plumbing, linings, wiring and floor finish are on their own lines. Guides that say $20,000–35,000 price a whole renovation. Rough figure, mid finish.', finish: true },
  { id: 'laundry', group: 'fitout', label: 'Laundry, fitted out', unit: 'room', rate: 9400, materials: 0.55, source: 'Rough figure, mid finish.', finish: true },
  { id: 'toilet', group: 'fitout', label: 'Toilet, fitted out', unit: 'room', rate: 6000, materials: 0.5, source: 'Rough figure, mid finish; plumbing is its own line.', finish: true },
  // Services
  { id: 'electrical', group: 'services', label: 'Electrical: wiring, lights and power points', unit: 'm²', rate: 110, materials: 0.4, source: 'Rough figure per m² of floor, with smoke alarms and the switchboard. Counting points at What’s the Damage’s Wollongong prices (Nov 2026: about $215 a power point, $120 a downlight, fitted to an existing house) a 260 m² house comes to $22,000–31,000.', finish: true },
  { id: 'drainage', group: 'services', label: 'Drainage, connections and hot water', unit: 'item', rate: 22500, materials: 0.45, source: 'Rough figure: sewer, stormwater and water to the house, and a hot water system.' },
  { id: 'rain-tank', group: 'services', label: 'Rainwater tank on its base, with a pump, plumbed in', unit: 'each', rate: 3800, materials: 0.6, source: 'Rough figure: a 3,000–5,000 L poly tank about $1,300–2,200, a pump about $700, a base and the plumbing to toilets and laundry.' },
  { id: 'hot-water-heat-pump', group: 'services', label: 'Heat pump hot water, over a plain electric unit', unit: 'each', rate: 2500, materials: 0.75, source: 'Rough figure: a 270 L heat pump installed is about $4,000–5,500 before rebates; the drainage line already allows for a plain unit, so this is the difference.' },
  { id: 'air-con', group: 'services', label: 'Split-system air conditioner, about 7 kW, installed', unit: 'each', rate: 3200, materials: 0.65, source: 'Rough figure: a back-to-back install is about $2,200–3,500; a longer pipe run costs more.' },
  { id: 'plumbing', group: 'services', label: 'Plumbing to each wet room', unit: 'room', rate: 5650, materials: 0.4, source: 'Rough figure.' },
  { id: 'heating-cooling', group: 'services', label: 'Heating and cooling allowance', unit: 'item', rate: 14000, materials: 0.65, source: 'Rough allowance for reverse-cycle air conditioning (a few split systems or a small ducted system). Drawing the outdoor units in Design › Interior › Furniture prices them instead.' },
  { id: 'window-coverings', group: 'fitout', label: 'Window coverings allowance', unit: 'item', rate: 10000, materials: 0.7, source: 'Rough allowance for blinds and curtains: co-architecture puts window coverings at $5,000–20,000 (Nov 2026).', finish: true },
  // Outside
  { id: 'driveway', group: 'outside', label: 'Driveway, plain concrete', unit: 'm²', rate: 125, materials: 0.45, source: 'Yellow Pages driveway guide, May 2026: $110–130/m², about $10/m² more on a slope.' },
  { id: 'outdoor-slab', group: 'outside', label: 'Outdoor concrete slabs', unit: 'm²', rate: 115, materials: 0.45, source: 'Yellow Pages slab guide, May 2026: $60–90/m² plain, $100–170/m² decorative.' },
  { id: 'deck', group: 'outside', label: 'Decks on posts, hardwood', unit: 'm²', rate: 600, materials: 0.5, source: 'Yellow Pages decking guide, 2026: hardwood $350–700/m².' },
  { id: 'balustrade', group: 'outside', label: 'Balustrades on decks over 1 m above the ground', unit: 'm', rate: 450, materials: 0.6, source: 'Rough figure: aluminium or timber, with a handrail; glass costs about twice as much.' },
  { id: 'alfresco', group: 'outside', label: 'Alfresco roof on posts, Colorbond, with gutters', unit: 'm²', rate: 650, materials: 0.55, source: 'Rough figure: posts, beams and a low-pitch Colorbond roof fixed to the house, $500–850/m²; the slab or deck under it is its own line.' },
  { id: 'alfresco-ceiling', group: 'outside', label: 'Alfresco ceiling, lined and painted', unit: 'm²', rate: 110, materials: 0.45, source: 'Rough figure: a fibre cement or plasterboard ceiling under the roof, painted.' },
  { id: 'pergola', group: 'outside', label: 'Pergola, posts, beams and rafters', unit: 'm²', rate: 350, materials: 0.5, source: 'Rough figure: treated pine or steel, $250–500/m² built.' },
  { id: 'pergola-cover', group: 'outside', label: 'Clear roof sheets on a pergola', unit: 'm²', rate: 120, materials: 0.6, source: 'Rough figure: polycarbonate sheets with flashings, on the rafters.' },
  { id: 'garden', group: 'outside', label: 'Garden and lawn', unit: 'm²', rate: 70, materials: 0.5, source: 'Rough figure: soil, turf or planting.' },
  // Landscaping (src/landscape): paths by their paving, outdoor steps by what they're built of (per
  // metre of each step's width), garden beds' edges and soil, and fences by the metre.
  { id: 'path-concrete', group: 'outside', label: 'Paths, concrete', unit: 'm²', rate: 110, materials: 0.45, source: 'Rough figure, near an outdoor slab: Yellow Pages slab guide, May 2026, $60–90/m² plain.' },
  { id: 'path-pavers', group: 'outside', label: 'Paths, pavers on sand and a crushed rock base', unit: 'm²', rate: 150, materials: 0.5, source: 'Rough figure for concrete pavers laid; natural stone costs more.' },
  { id: 'path-gravel', group: 'outside', label: 'Paths, gravel or crushed rock with an edge', unit: 'm²', rate: 55, materials: 0.55, source: 'Rough figure.' },
  { id: 'path-stepping', group: 'outside', label: 'Paths, stepping stones in gravel', unit: 'm²', rate: 95, materials: 0.55, source: 'Rough figure.' },
  { id: 'steps-concrete', group: 'outside', label: 'Outdoor steps, concrete, per step a metre wide', unit: 'm', rate: 420, materials: 0.4, source: 'Rough figure: formed and poured, with a broom finish.' },
  { id: 'steps-sleeper', group: 'outside', label: 'Outdoor steps, sleepers, per step a metre wide', unit: 'm', rate: 260, materials: 0.45, source: 'Rough figure: a sleeper riser pinned with steel, gravel treads.' },
  { id: 'steps-stone', group: 'outside', label: 'Outdoor steps, stone or block, per step a metre wide', unit: 'm', rate: 600, materials: 0.5, source: 'Rough figure.' },
  { id: 'bed-sleeper', group: 'outside', label: 'Garden bed edges, sleepers', unit: 'm² face', rate: 300, materials: 0.5, source: 'Rough figure, below a sleeper retaining wall: low and with no drainage behind it.' },
  { id: 'bed-block', group: 'outside', label: 'Garden bed edges, blocks', unit: 'm² face', rate: 380, materials: 0.5, source: 'Rough figure.' },
  { id: 'bed-steel', group: 'outside', label: 'Garden bed edges, steel edging', unit: 'm² face', rate: 260, materials: 0.6, source: 'Rough figure.' },
  { id: 'garden-soil', group: 'outside', label: 'Garden soil for raised beds, delivered and spread', unit: 'm³', rate: 95, materials: 0.65, source: 'Rough figure for a garden mix in Sydney.' },
  { id: 'fence-colorbond', group: 'outside', label: 'Fences, Colorbond, 1.8 m', unit: 'm', rate: 140, materials: 0.55, source: 'Rough figure for a Colorbond boundary fence; a neighbour usually pays half of a dividing fence (Dividing Fences Act 1991).' },
  { id: 'fence-paling', group: 'outside', label: 'Fences, timber paling, 1.8 m', unit: 'm', rate: 170, materials: 0.5, source: 'Rough figure for a lapped and capped paling fence.' },
  { id: 'fence-pool', group: 'outside', label: 'Pool fences, aluminium, 1.2 m, with a gate', unit: 'm', rate: 330, materials: 0.6, source: 'Rough figure; frameless glass costs two to three times as much.' },
  // Fees and allowances
  { id: 'fees', group: 'fees', label: 'Engineer, certifier, BASIX, surveys and approvals', unit: 'item', rate: 20000, materials: 1, source: 'Rough allowance: soil test, surveys, structural and stormwater engineers, BASIX and the certifier. More on a steep block. Design is its own line.' },
  { id: 'design', group: 'fees', label: 'Design and drafting', unit: 'item', rate: 20000, materials: 1, source: 'Rough allowance for a building designer or draftsperson to draw the plans for approval and for the builder. An architect charges 8–15% of the build: put their fee here instead.' },
  { id: 'permit', group: 'fees', label: 'Owner-builder permit and course', unit: 'item', rate: 500, materials: 1, source: OB_PERMIT },
] as const satisfies readonly StartingRate[]

export type RateId = (typeof STARTING_RATES)[number]['id']

export const rateInfo = (id: RateId): StartingRate => STARTING_RATES.find(r => r.id === id)!

export const isRateId = (id: unknown): id is RateId => STARTING_RATES.some(r => r.id === id)

// ---------------------------------------------------------------------------
// Material choices: each picks which rate a line uses.

export type ChoiceGroup = 'frame' | 'walls' | 'roof' | 'windows' | 'finish'

export const FINISH_LEVELS = { basic: 0.75, mid: 1, high: 1.75 } as const
export type FinishLevel = keyof typeof FINISH_LEVELS

export interface Choice {
  id: string
  label: string
  /** The rate it uses; the finish level scales the fit-out rates instead. */
  rate?: RateId
}

export const CHOICES: Record<ChoiceGroup, { label: string; options: Choice[] }> = {
  frame: {
    label: 'Frame',
    options: [
      { id: 'timber', label: 'Timber', rate: 'frame-timber' },
      { id: 'steel', label: 'Steel', rate: 'frame-steel' },
    ],
  },
  walls: {
    label: 'Walls',
    options: [
      { id: 'brick', label: 'Brick veneer', rate: 'wall-brick' },
      { id: 'weatherboard', label: 'Weatherboard', rate: 'wall-weatherboard' },
      { id: 'fibre-cement', label: 'Fibre cement', rate: 'wall-fibre-cement' },
      { id: 'double-brick', label: 'Double brick', rate: 'wall-double-brick' },
    ],
  },
  roof: {
    label: 'Roof',
    options: [
      { id: 'colorbond', label: 'Colorbond', rate: 'roof-colorbond' },
      { id: 'concrete-tile', label: 'Concrete tile', rate: 'roof-concrete-tile' },
      { id: 'terracotta', label: 'Terracotta', rate: 'roof-terracotta' },
    ],
  },
  windows: {
    label: 'Windows',
    options: [
      { id: 'aluminium', label: 'Aluminium', rate: 'win-aluminium' },
      { id: 'double', label: 'Double glazed', rate: 'win-double' },
      { id: 'timber', label: 'Timber', rate: 'win-timber' },
    ],
  },
  finish: {
    label: 'Finish',
    options: [
      { id: 'basic', label: 'Basic' },
      { id: 'mid', label: 'Mid' },
      { id: 'high', label: 'High' },
    ],
  },
}

export const CHOICE_GROUPS = Object.keys(CHOICES) as ChoiceGroup[]

export type Choices = Record<ChoiceGroup, string>

export const DEFAULT_CHOICES: Choices = { frame: 'timber', walls: 'brick', roof: 'colorbond', windows: 'aluminium', finish: 'mid' }

/** The Walls choice that walls drawn as masonry are priced as, whatever is picked for the rest. */
export const MASONRY_CHOICE = 'double-brick'

/** The rate a choice uses, or the first option's when the choice isn't one of them. */
export function choiceRate(group: Exclude<ChoiceGroup, 'finish'>, id: string): RateId {
  const opts = CHOICES[group].options
  return (opts.find(o => o.id === id) ?? opts[0]).rate!
}

/** The finish level a choice names; mid when it isn't one of them. */
export const finishLevel = (id: string): FinishLevel => (id in FINISH_LEVELS ? id : 'mid') as FinishLevel

export const finishFactor = (id: string) => FINISH_LEVELS[finishLevel(id)]

/**
 * Rough guides to what a house costs to build per m² of floor at each finish level, GST
 * included. co-architecture's 2026 calculator puts a new NSW house at $2,300–3,400 (basic),
 * $3,300–4,700 (standard) and $4,800–7,200 (high end) per m², with about 9% professional fees in
 * them; these are those ranges with the fees taken out (checked Nov 2026).
 */
export const FINISH_GUIDES: Record<FinishLevel, { low: number; high: number }> = {
  basic: { low: 2100, high: 3100 },
  mid: { low: 3000, high: 4300 },
  high: { low: 4400, high: 6600 },
}

export const finishGuide = (id: string) => FINISH_GUIDES[(id in FINISH_GUIDES ? id : 'mid') as FinishLevel]

/** Where the finish guides come from, in a line. */
export const FINISH_GUIDE_SOURCE = 'co-architecture’s NSW 2026 cost calculator: a new house at $2,300–3,400 (basic), $3,300–4,700 (standard) and $4,800–7,200 (high end) per m² of floor with GST, less its about 9% professional fees. A volume builder can come in under these.'

/**
 * What a one-off builder prices in the house itself that no line here counts yet, named in the
 * bridge from the estimate to the guide. There is no rate for any of them, so no figure each.
 */
export const NOT_COUNTED = ['balustrades on balconies and around voids', 'built-in joinery beyond the kitchen and wardrobes']

/** What a guide is compared with: the house itself, so not site works, outside works or fees. */
export const HOUSE_GROUPS: GroupId[] = ['prelims', 'floor', 'frame', 'roof', 'walls', 'openings', 'fitout', 'services']

/** The public pages the starting rates and the owner-builder figures come from. */
export const SOURCES: { label: string; url: string }[] = [
  { label: 'Owner-builder permits: when one is needed (NSW Government)', url: 'https://www.nsw.gov.au/housing-and-construction/building-or-renovating-a-home/owner-builder/when-a-permit-needed' },
  { label: 'Fees for licences and certificates, July 2026 to June 2027 (NSW Government)', url: 'https://www.nsw.gov.au/business-and-economy/licences-and-credentials/building-and-trade/fees-for-licences-and-certificates' },
  { label: 'Cost to build a house in Australia, 2026 calculator: the finish guides (co-architecture)', url: 'https://site.co-architecture.com/advice/cost-to-build-or-renovate-a-house-in-australia-2026-calculator/' },
  { label: 'Build cost estimator (homebuilds.com.au): the double storey premium', url: 'https://homebuilds.com.au/build-cost-estimator' },
  { label: 'Riders Digest Sydney 2026: one-off houses (Rider Levett Bucknall)', url: 'https://www.rlb.com/wp-content/uploads/sites/1/2026/01/2026-RLB-Rider-Digest_Sydney_Digital_2.pdf' },
  { label: 'Excavation costs (Oneflare)', url: 'https://oneflare.com.au/costs/excavation' },
  { label: 'Retaining wall costs, 2026 (Yellow Pages)', url: 'https://www.yellowpages.com.au/articles/builders-and-building-contractors/retaining-wall-cost' },
  { label: 'Colorbond roofing costs, 2026 (Yellow Pages)', url: 'https://www.yellowpages.com.au/articles/roof-restoration-and-repairs/how-much-does-colorbond-roofing-cost' },
  { label: 'Concrete slab costs, 2026 (Yellow Pages)', url: 'https://www.yellowpages.com.au/articles/concrete-contractors/how-much-does-a-concrete-slab-cost' },
  { label: 'Concrete driveway costs, 2026 (Yellow Pages)', url: 'https://www.yellowpages.com.au/articles/concrete-contractors/how-much-does-a-concrete-driveway-cost' },
  { label: 'Decking cost per m², 2026 (Yellow Pages)', url: 'https://www.yellowpages.com.au/articles/carpenters-and-joiners/decking-cost-per-m2' },
  { label: 'Bricklaying costs, Wollongong (What’s the Damage)', url: 'https://whatsthedamage.com.au/bricklaying-cost-wollongong/' },
  { label: 'Electrician costs, Wollongong (What’s the Damage)', url: 'https://whatsthedamage.com.au/electrician-cost-wollongong/' },
  { label: 'Retaining wall costs, Wollongong (What’s the Damage)', url: 'https://whatsthedamage.com.au/retaining-wall-cost-wollongong/' },
  { label: 'Plastering costs, Sydney (What’s the Damage)', url: 'https://whatsthedamage.com.au/plastering-cost-sydney/' },
  { label: 'New home plumbing, NSW (Quote Yard)', url: 'https://www.thequoteyard.com.au/services/new-home-plumbing-nsw' },
]

/** Each stair is priced as climbing at least this far, however little it climbs (m). */
export const STAIR_LEAST_RISE = 0.75

/** A stair whose rise can't be read is priced as a full flight of this (m). */
export const STAIR_FULL_FLIGHT = 3

/** The old per-stair rate (before December 2026) is this many metres of the rate per metre climbed. */
export const STAIR_OLD_RISE = 3

/** NSW owner-builder thresholds (nsw.gov.au, checked November 2026). */
export const OWNER_BUILDER = {
  /** Work worth more than this, GST included, needs a permit ($). */
  permitOver: 10000,
  /** Work worth more than this also needs the approved course ($). */
  courseOver: 20000,
  /** The permit's fee for a year, July 2026 to June 2027 ($). */
  permitFee: 233,
}
