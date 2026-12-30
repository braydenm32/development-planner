import type { BasixAnswers } from '../basix/model'
import type { CheckSettings } from '../checks/types'
import type { DaSettings } from '../da/model'
import { normalizeFinishes, normalizeWallFinishList, type Finishes, type WallFinishes } from '../finishes/model'
import type { Stormwater } from '../drainage/model'
import type { Vec2 } from '../lib/geom'
import { normalizeGrading, type Grading } from '../grading/model'
import { landscapeField, type LandPiece } from '../landscape/model'
import type { SiteLocation } from '../sun/location'
import { LEVEL_AREA_PAST_SLAB, STEEPEST_FILL_BATTER } from './builderDefaults'
import { levelBuildsAs, migrateFloorTypes, type FloorTypeId, type LevelFloor } from './floorTypes'
import type { OpeningStyle } from './openingStyles'
import type { RoomTypeId } from './roomTypes'
import { linkStairs } from './stairs'

/**
 * A house plan. All plan geometry is in metres in the house's own frame
 * (x along the house's main axis, y at right angles to it); `placement`
 * puts that frame on the site.
 */
export interface Plan {
  version: 1
  /** What the project is called on drawings and file names. */
  name?: string
  levels: Level[]
  walls: Wall[]
  openings: Opening[]
  rooms: Room[]
  areas: Area[]
  roofs: Roof[]
  stairs: Stair[]
  /** Missing in plans saved before furniture; filled in as [] when loaded. */
  furniture: Furniture[]
  /** Short text labels dropped on the plan. Missing in plans saved before notes; filled in as [] when loaded. */
  notes?: PlanNote[]
  placement: Placement
  /** Cut and fill settings; defaults apply when missing. */
  earthworks?: Earthworks
  /** Facts about the block the checks need and the approval pathway to check; defaults apply when missing. */
  checks?: CheckSettings
  /** The stormwater concept's tank settings (src/drainage); defaults apply when missing. */
  stormwater?: Stormwater
  /** The DA pack's revision letter (src/da); revision A when missing. */
  da?: DaSettings
  /** What the person has told the BASIX checklist (src/basix); defaults apply when missing. */
  basix?: BasixAnswers
  /** Section lines drawn across the plan (Design › Sections). Missing in plans saved before them, which have none. */
  sections?: SectionLine[]
  /** Where the block is, for the sun and shadows; missing means Sydney (see locationOf). */
  location?: SiteLocation
  /** How the house looks in 3D: cladding, roof, colours, floors (src/finishes). Missing is plain, as before. */
  finishes?: Finishes
  /**
   * The sketch layer: construction lines, arcs, circles and curves, and the measurements kept on
   * the plan (src/sketch). They change nothing else; drawing snaps to them. Missing in plans saved
   * before them, which have none.
   */
  sketch?: SketchItem[]
  /**
   * What each sketch colour stands for, as the person named it ("Old fence"): shown in the Key and
   * on the PDF plans. Missing, or missing a colour, when it hasn't been named.
   */
  sketchNames?: Partial<Record<SketchColour, string>>
  /** Ground painted with the Cut and Fill brushes (src/grading). Missing in plans without any. */
  grading?: Grading
  /** Paths, outdoor steps, garden beds and fences on the ground (src/landscape). Missing in plans without any. */
  landscape?: LandPiece[]
  /**
   * Each level keeps its own floor type, wherever it sits. Missing in plans saved before that,
   * whose levels above the lowest were all framed (see migrateFloorTypes); set when loaded.
   */
  floorsByLevel?: true
}

/**
 * A cut through the house and the ground, drawn as a line across the plan (in the house frame) and
 * named like a cut A–A. Its drawing runs from `a` on the left to `b` on the right, looking to the
 * line's left.
 */
export interface SectionLine {
  id: string
  /** The letter at both ends: A, B, … */
  label: string
  a: Vec2
  b: Vec2
}

/**
 * line: a chain of straight lines through `pts` (2 or more; closed when the last is on the first).
 * arc: through three points, start, a point on the arc, and end.
 * circle: its centre and a point on it.
 * curve: a smooth curve through `pts` (2 or more).
 * measure: a kept measurement, a dimension line through `pts` (2 or more, one per click).
 */
export type SketchKind = 'line' | 'arc' | 'circle' | 'curve' | 'measure'

/** The colours a sketch line can be, to tell kinds of feature apart (src/sketch/colours). */
export const SKETCH_COLOURS = ['blue', 'red', 'green', 'purple', 'amber'] as const
export type SketchColour = (typeof SKETCH_COLOURS)[number]
export const isSketchColour = (c: unknown): c is SketchColour => typeof c === 'string' && (SKETCH_COLOURS as readonly string[]).includes(c)

/** One thing on the sketch layer, on the level it was drawn on (it shows on every level). */
export interface SketchItem {
  id: string
  level: string
  kind: SketchKind
  pts: Vec2[]
  /** A sketch line's colour; missing is blue. Kept measurements have none (they're grey). */
  colour?: SketchColour
}

/** A floor on piers' framing: sizes and spacings in metres. Any left out take the usual one (FRAMING_DEFAULTS in ./framing). */
export interface FloorFraming {
  /** Show the piers, bearers and joists in 3D and on the plan, and print them as a part of their own. */
  show?: boolean
  /** Which way the bearers run, degrees from the plan's x axis: 0 or 90. The joists cross them. */
  angle?: number
  /** Centre to centre between bearers: the joists' span. */
  bearerSpacing?: number
  /** Centre to centre between piers along a bearer: the bearers' span. */
  pierSpacing?: number
  /** Centre to centre between joists. */
  joistSpacing?: number
  bearerWidth?: number
  bearerDepth?: number
  joistWidth?: number
  joistDepth?: number
  /** Square piers, this wide. */
  pierSize?: number
  /**
   * A framed floor's parts with no floor under them: on piers (bearers on piers to the ground, the
   * default) or cantilevered (the joists run out past the walls below, with nothing under them).
   */
  open?: 'piers' | 'cantilever'
}

export interface Level {
  id: string
  name: string
  /** Height of this floor's finished level above the ground floor's (m). */
  elevation: number
  /** Floor-to-ceiling height (m). */
  height: number
  /**
   * How its floor is built (see FLOOR_TYPES in ./floorTypes), or framed. Rooms follow it unless
   * they set their own. Asked of every level that sits on the ground; it stays with the level
   * whatever order the levels are in. Missing means not asked yet: the lowest level builds as a
   * slab on ground, any other as a framed floor.
   */
  floorType?: LevelFloor
  /**
   * A floor on piers: how its bearers, joists and piers are laid out (see ./framing). Missing
   * uses the usual sizes and spacings; the framing then shows in 3D only once `show` is set.
   */
  framing?: FloorFraming
}

/** Retaining walls hold back earth on the site; they aren't part of the house. */
export type WallKind = 'external' | 'internal' | 'retaining'

export interface Wall {
  id: string
  level: string
  a: Vec2
  b: Vec2
  thickness: number
  kind: WallKind
  /** Retaining walls: what it holds back. Missing (as in older plans) means its height follows the ground. */
  retain?: Retain
  /** Outside walls: its own finish in 3D (src/finishes), one or two. Missing follows the house's. */
  finish?: WallFinishes
}

/** Finished ground on one side of a retaining wall: an RL, or the house pad (which follows the floor). */
export type SideLevel = number | 'pad'

/**
 * What a retaining wall holds back. A side with a level becomes level ground beside the wall,
 * `…Bench` metres wide, which then batters back to the natural ground.
 */
export interface Retain {
  /** The side holding back the higher ground, looking from the wall's start to its end. */
  high: 'left' | 'right'
  /** RL of the top of the wall; missing follows the higher ground plus the freeboard. */
  top?: number
  /** Finished ground on the high side; missing keeps the natural ground. */
  highLevel?: SideLevel
  /** Finished ground on the low side; missing keeps the natural ground. */
  lowLevel?: SideLevel
  /** How far the level ground runs out from each face before it batters back (m). */
  highBench?: number
  lowBench?: number
  /**
   * The answer to "How high is the earth behind it?" (m), kept as typed so the panel shows it back
   * and can say when the finished ground gives a different height. Missing until it's asked.
   */
  askedHeight?: number
  /**
   * Older saves only: a wall drawn with the Retaining wall tool used to wait for Keep, and went
   * again if it was left. A drawn wall is kept now, so opening a plan clears this (never drops the wall).
   */
  draft?: boolean
  /**
   * The level whose part of the house (and pad) the wall is beside, when that isn't the level it
   * was drawn on: worked out from where the wall is when it's drawn, and changed in its panel.
   * Missing (and in older plans) means the wall's own level.
   */
  pad?: string
  /**
   * The level ground beside it slopes (batters) back to the natural ground at its open edges. Missing
   * (the default) leaves those edges as they are: the wall holds its step and nothing else is dug or
   * filled; where the level ground meets the natural ground at a different level the step is flagged
   * (an open edge, src/grading/implied.ts) until it's sloped here or a wall is drawn along it.
   */
  slopes?: boolean
  /**
   * What set `high`: 'hand' when it was picked for this wall (it's never turned again by itself),
   * 'house' when it was worked out from the levels either side as a house wall went on top
   * (./earthSide.ts). Missing (and in older plans): as it was drawn.
   */
  sideBy?: 'hand' | 'house'
  /** `highLevel` came with picking the lower side as the earth side (it's filled up to hold that side), not from anyone typing it. */
  filledSide?: boolean
}

/** Level ground beside a retaining wall when its width isn't set (m). */
export const DEFAULT_BENCH = 2

/**
 * 'opening' is a plain gap with a head over it, such as a cased opening or an archway.
 * 'garage' is a garage door: a wide opening with an overhead door and no swing.
 */
export type OpeningKind = 'door' | 'window' | 'opening' | 'garage'

/** What each kind of opening is called, in panels and on the plan. */
export const OPENING_NAMES: Record<OpeningKind, string> = { door: 'Door', window: 'Window', opening: 'Opening', garage: 'Garage door' }

export interface Opening {
  id: string
  wall: string
  kind: OpeningKind
  /** Distance from the wall's start point to the opening's centre (m). */
  offset: number
  width: number
  height: number
  /** Height of the opening's bottom above the floor (0 for doors). */
  sill: number
  /** Doors: hinge at the far end instead of the near end. */
  flipHinge: boolean
  /** Doors: swing to the wall's right side instead of its left. */
  flipSwing: boolean
  /**
   * What kind of door or window it is (sliding, bifold, awning…; see ./openingStyles). Missing in
   * plans saved before kinds: a door is then hinged, and a window is drawn as it always was.
   */
  style?: OpeningStyle
  /**
   * Doors: it's glass, so it counts towards the BASIX glazing when it's in an outside wall. Missing
   * goes by its kind (see isGlassDoor in ./openingStyles): sliding, bifold and double doors are glass.
   */
  glazed?: boolean
}

/** How the lowest floor is held up: one of FLOOR_TYPES (slab on ground, bearers and joists on piers, …). */
export type Foundation = FloorTypeId

/** A room is a named point; its shape is the enclosed area of walls around that point. */
export interface Room {
  id: string
  level: string
  name: string
  at: Vec2
  /** This room's own floor type, on a level built on the ground. Missing follows its level's (see roomFloorType). */
  foundation?: Foundation
  /** A living area, for the hours of winter sun on its windows. Missing goes by the room's type, else its name (see isLiving). */
  living?: boolean
  /** What kind of room it is (src/plan/roomTypes.ts). Missing in rooms drawn before types: those go by their name. */
  type?: RoomTypeId
}

/**
 * slab: flat concrete at a set level, with the ground levelled under it.
 * driveway: concrete that slopes from its garage end to its street end, on the finished ground or to its own levels.
 * deck: a framed deck on posts.
 * garden: an outline on the ground (lawn, garden bed), with no structure.
 */
export type AreaKind = 'slab' | 'driveway' | 'deck' | 'garden'

/**
 * A drawn outline with no walls, such as a deck, patio, porch, lawn or driveway. It is on the
 * ground, so it shows and is changed the same whichever level is showing; it only says which level
 * it goes with (`level`, unless `site`), for that level's plan page and its part of a 3D print.
 */
export interface Area {
  id: string
  /**
   * The level it goes with (Belongs with), and the floor `top` is measured from. Always one of the
   * plan's levels: an area that goes with the site keeps the lowest level here.
   */
  level: string
  name: string
  pts: Vec2[]
  /** Missing means a concrete slab (older plans). */
  kind?: AreaKind
  /** Top of a slab or deck above the level's floor (m); missing means 0. Not used when `rl` is set. */
  top?: number
  /**
   * Its top level as an RL, when it was set from the ground or typed for an area out in the yard:
   * it stays there when a floor moves. A lawn or garden bed with one is levelled (Level this area);
   * without one it follows the ground. Missing in older plans, whose slabs and decks go by `top`.
   */
  rl?: number
  /**
   * It goes with the site, not a level (Belongs with › The site): on the site plan only, and in the
   * ground's part of a 3D print. Missing (and in older plans) means it goes with `level`.
   */
  site?: true
  /**
   * Driveways: the levels it is built to at each end. A missing street end follows the ground; a
   * missing garage end meets the garage's slab where the drive runs up to the house, and follows
   * the ground otherwise (see driveLevelsOf in ./driveway).
   */
  drive?: DriveLevels
  /**
   * Driveways: its garage and street ends are the other way round from the ones the app works out
   * (Design › Driveway › Swap ends). Missing means as worked out: from the garage door or the
   * house edge it touches, out towards the street (see driveEndPoints in ./driveway).
   */
  swapEnds?: boolean
  /** Driveways: it runs across the way the app worked out, a quarter turn round (Design › Driveway › Turn it). Missing means as worked out. */
  turned?: boolean
  /**
   * Driveways on a battle-axe lot: how far past its drawn street end it runs on, straight, to the
   * street (m), down an access handle the survey leaves out (Design › Driveway › Where it meets the
   * street). Missing means its drawn end is where it meets the street, or the lot's boundary.
   */
  streetPast?: number
  /** Driveways: the street levels its footpath crossing is checked against. Missing until one is given. */
  crossing?: CrossingFacts
}

/**
 * The street side of a driveway's footpath crossing, as the person gives it: the kerb's level
 * where the drive meets the road (the gutter's lowest point), typed or read from the state's
 * elevation data, and the footpath's width from the kerb to the boundary. See src/plan/crossing.ts.
 */
export interface CrossingFacts {
  kerb?: { rl: number; from: 'typed' | 'state' }
  /** Kerb to boundary (m); missing takes the council's standard, or the app's. */
  footpath?: number
  /** The design car the swept path drives in (src/plan/swept.ts); missing is the B85. */
  car?: 'B85' | 'B99'
}

/** Where a driveway's street-end level comes from: the kerb, a surveyed spot level, or a typed RL. */
export type DriveLevelSource = 'kerb' | 'spot' | 'typed'

/**
 * A driveway's own levels, at its street end and its garage end. A street end without one follows
 * the ground there; so does a garage end that isn't at the house.
 */
export interface DriveLevels {
  /** The street end: an RL, and where it was read from. */
  street?: { rl: number; from: DriveLevelSource }
  /** The garage end: the garage's slab (which follows the floor), or a typed RL. */
  garage?: 'slab' | number
}

/** `dutch`: a Dutch gable, a hip roof with a small gable (a gablet) at the top of its chosen ends. */
export type RoofType = 'hip' | 'gable' | 'skillion' | 'flat' | 'dutch'

/**
 * A dormer standing on one sloping face of a hip, gable or Dutch gable roof: its front wall is
 * upright, set back a little from the wall line, and its own roof runs back into the main roof.
 */
export interface Dormer {
  id: string
  /** The edge of the roof's `pts` whose face it stands on. */
  edge: number
  /** Where its middle is along that edge's wall line, from the edge's start (0) to its end (1). */
  at: number
  /** Width across its front (m). */
  width: number
  /** A gable dormer has a little ridge running back into the roof; a shed dormer one flat slope. */
  type: 'gable' | 'shed'
  /** Degrees from horizontal. A shed dormer's is lower than the roof's, so it runs back into it. */
  pitch: number
  /** How tall its front wall stands above the roof there (m); missing is DORMER_FRONT (src/plan/roof.ts), 1.2 m. */
  front?: number
  /** How far its front wall stands in from the wall line (m); missing is DORMER_SETBACK, 0.6 m. */
  setback?: number
}

/** A roof sitting on top of a level's walls. */
export interface Roof {
  id: string
  level: string
  /** Eaves line before the overhang (usually the outside face of the walls), counter-clockwise. */
  pts: Vec2[]
  type: RoofType
  /** Degrees from horizontal. */
  pitch: number
  /** How far the roof reaches past `pts` (m). */
  overhang: number
  /** Gable roofs: which edges of `pts` are gable ends. Dutch gables: which ends have a gablet. */
  gables: boolean[]
  /** Dutch gables: how tall the gablet is (m). Missing: DEFAULT_GABLET (src/plan/roof.ts). */
  gablet?: number
  /** Dormers on its sloping faces (hip, gable and Dutch gable roofs). Missing on most: none. */
  dormers?: Dormer[]
  /** Skillion roofs: the edge of `pts` at the low side. */
  lowEdge: number
  /**
   * Where its eaves line sits (see roofEavesRL in ./roofline). Missing: on top of its own level's
   * walls, at that level's ceiling. Set, it shares a roofline with another level or roof, or sits at
   * a typed RL (a section's eaves drag will set this too).
   */
  eaves?: RoofEaves
  /**
   * How far the roof's surface sits above its usual height over the wall line (m). 0 on every roof
   * drawn now: the eaves level is taken at the wall plate, so the roof's top there is the roof's
   * own depth above the eaves line and a wider overhang runs down past it, never lifting the ridge.
   * Missing on roofs saved before that, whose eaves level was taken at the overhang's outer edge:
   * they sit overhang × tan(pitch) higher at the wall and keep that look (see roofPlateLift).
   */
  plateLift?: number
  /**
   * Per edge of `pts`, where the roof meets a storey instead of ending in open eaves. Missing (or
   * 'eaves' for an edge): open eaves with the overhang, as on every roof drawn by hand. 'wall': a
   * storey above stands on this edge, so the roof rises to its wall and stops there, with no
   * overhang (a lean-to on the storey above). 'gutter': a level beside it stands higher than
   * these eaves, so the roof slopes up away from that wall, with no overhang poking into it.
   */
  sides?: RoofSide[]
  /** Flat roofs: the fall towards the low side (`lowEdge`), degrees. Missing: dead level, as flat roofs were drawn before. */
  fall?: number
  /** Made by Roof one building, which replaces it when it's run again. Reshaping it by hand makes it the person's own. */
  auto?: boolean
  /** What the roof covers when it isn't a whole level ("Lower roof over Garage"). Missing: named by its level (roofName). */
  name?: string
}

/** How a roof meets the wall line on one edge (see Roof.sides). */
export type RoofSide = 'eaves' | 'wall' | 'gutter'

/**
 * A roof's eaves line: a typed RL, another level's ceiling (it follows that level), or another
 * roof's eaves (it follows that roof), so roofs over a split-level house can share one roofline.
 */
export type RoofEaves = { rl: number } | { level: string } | { roof: string }

export type StairShape = 'straight' | 'l' | 'u'

export interface Stair {
  id: string
  level: string
  /** Middle of the front edge of the bottom step. */
  at: Vec2
  /** Direction of travel going up, degrees anticlockwise from the plan's x axis. */
  angle: number
  width: number
  /** Height of the bottom of the stair above the level's floor (m); negative is below it. */
  base: number
  /**
   * Total height climbed (m). With `toLevel` set it follows that level: the app keeps it at the
   * gap between the two floors less `base` (see followLevels in ./stairs).
   */
  rise: number
  /**
   * The level the stair goes up to, so its top follows that floor when a level's height changes.
   * null: a top RL the person typed, left where they put it. Missing (plans saved before stairs
   * were joined to levels, or a stair on the top level): joined on load to the one level its top
   * meets, when there is just one.
   */
  toLevel?: string | null
  /** Tread depth (m). */
  going: number
  shape: StairShape
  /** L and U stairs: which way the second flight turns. */
  turn: 'left' | 'right'
  /**
   * How many risers the person set (the treads are one fewer, less a landing). Missing: the fewest
   * that keep each riser within 190 mm, as before. Set, it stays put when the rise changes, and the
   * NCC ticks say when the risers it gives are too tall or too short.
   */
  risers?: number
  /** Risers up to the landing (L and U stairs, and a straight stair with a landing). Missing: half, the extra one before it. */
  split?: number
  /** A straight stair's landing part way up: its length along the stair (m). Missing or 0: no landing. */
  landing?: number
}

/**
 * A piece of furniture or a fixture, drawn from the catalog in ./furniture.
 * Its own frame has x across its width and y from its front (-depth/2) to its back (+depth/2).
 */
export interface Furniture {
  id: string
  level: string
  /** Catalog key, e.g. 'bed-queen'. */
  kind: string
  /** Centre of its footprint (m). */
  at: Vec2
  /** Degrees anticlockwise. At 0 its back faces +y. */
  rotation: number
  /** Across the front, front to back, and overall height (m). */
  width: number
  depth: number
  height: number
  /** Shown instead of the catalog name. */
  label?: string
  /** Mirrored left to right, for a handed piece (a corner sofa, a bath's tap end). Missing in older plans: as drawn. */
  mirrored?: boolean
  /**
   * A pool or tank set in the ground or on a level base of its own (src/plan/groundPieces.ts).
   * Missing in older plans: it stands at its floor level, as drawn, and moves no earth.
   */
  ground?: PieceGround
  /** Its own settings (a kitchen run's wall cupboards, a shower's screen: src/plan/furnitureCatalog.ts). Missing: the catalogue's. */
  opts?: Record<string, string | boolean>
}

/** How a pool or tank sits: dug into the ground, or standing on a level base. Levels are RLs. */
export interface PieceGround {
  sits: 'above' | 'in'
  /** Floor to top edge (m). Missing: the piece's usual depth (a pool's 1.5 m, a tank's own height). */
  depth?: number
  /** In the ground: the top edge (coping or lid). Missing: follows the ground at its highest corner. */
  top?: number
  /** Above ground: the level base it stands on. Missing: the mean ground under it. */
  base?: number
}

/** A short text label on the plan, on one level, at a point in the house's frame (m). */
export interface PlanNote {
  id: string
  level: string
  at: Vec2
  text: string
}

export interface Earthworks {
  /** Level ground this far past the edge of slabs (m). */
  margin: number
  /** Batter slopes as horizontal run per 1 m of height; 0 means a retaining wall. */
  cutBatter: number
  fillBatter: number
  /** Gap kept between the ground and the underside of floors on piers (m). */
  subfloor: number
  /**
   * How far below the finished floor the ground is dug under a slab on ground: the slab and its bed
   * (m). Missing (older plans, and the default) means DEFAULT_SLAB_BED.
   */
  slabBed?: number
  /**
   * How far below the finished floor the ground is dug under a waffle pod slab: the pods and their
   * topping (m). Missing means the plan's slabBed if it was saved before depths went by floor type
   * (no bedByType), else DEFAULT_WAFFLE_BED.
   */
  waffleBed?: number
  /** The depths were set by floor type (Under the floor): a slab's depth no longer stands for a waffle pod slab's. */
  bedByType?: boolean
  /**
   * The design takes earth away (or brings it in) on purpose: "Out of balance" stays quiet. Missing
   * (older plans, and the default) means it's flagged.
   */
  keepNet?: boolean
  /**
   * How each levelled thing's edges meet the natural ground (Design › Ground › Cut and fill), by its platform
   * id ('pad', 'slab:<area id>', 'grade:<area id>', a driveway's area id), with '*' for any without
   * its own. Missing means 'slope': batters at the slopes above (see src/plan/edges.ts).
   */
  edges?: Record<string, EdgeChoice>
  /**
   * The house pads (by platform id) whose open sides were asked about once a room stood on retaining
   * walls (src/flow/store.ts edgesFor): answered, they aren't asked again.
   */
  edgesAsked?: string[]
  /** Topsoil stripped off the ground the works disturb before they start (m); missing means TOPSOIL_STRIP (CE-14). */
  topsoil?: number
  /** The stripped topsoil goes off site on the trucks; missing keeps it on site to spread back. */
  topsoilAway?: boolean
}

/**
 * How a levelled thing's edges meet the natural ground: batters ('slope'), retaining walls all
 * round ('walls'), or walls only where a batter breaks a rule and slopes elsewhere ('auto'). Older
 * plans whose one slope was set to Retaining wall keep that as walls on that kind of edge only.
 */
export type EdgeChoice = 'slope' | 'walls' | 'auto' | 'cut-walls' | 'fill-walls'

export interface Placement {
  /** Site coordinates (easting, northing) of the plan's origin. */
  e: number
  n: number
  /** Anticlockwise rotation of the plan's x axis from east, degrees. */
  rotation: number
  /**
   * RL that each level's "Above ground floor" height is measured from. A level's floor
   * is at ffl + its elevation (see floorRL); the ground floor normally has elevation 0.
   */
  ffl: number
}

export const WALL_PRESETS: { label: string; kind: WallKind; thickness: number }[] = [
  { label: 'External (masonry, 300 mm)', kind: 'external', thickness: 0.3 },
  { label: 'External (brick veneer, 270 mm)', kind: 'external', thickness: 0.27 },
  { label: 'External (lightweight clad, 200 mm)', kind: 'external', thickness: 0.2 },
  { label: 'Internal (stud, 110 mm)', kind: 'internal', thickness: 0.11 },
  { label: 'Retaining (concrete block, 200 mm)', kind: 'retaining', thickness: 0.2 },
  { label: 'Retaining (sleepers, 150 mm)', kind: 'retaining', thickness: 0.15 },
]

export const WALL_KINDS: { id: WallKind; label: string }[] = [
  { id: 'external', label: 'External' },
  { id: 'internal', label: 'Internal' },
  { id: 'retaining', label: 'Retaining' },
]

/** What a house wall can be changed to: a retaining wall is drawn with its own tool, and picking it here opened up the house (draw-24). */
export const HOUSE_WALL_KINDS = WALL_KINDS.filter(k => k.id !== 'retaining')

export const isRetaining = (w: Pick<Wall, 'kind'>) => w.kind === 'retaining'

/**
 * The level a retaining wall is beside: the one its 'pad' and its house are (Retain.pad), else the
 * level it was drawn on. A site wall isn't on a storey, so this never depends on the level open.
 */
export function padLevelOf<W extends { level?: string; retain?: Pick<Retain, 'pad'> }>(plan: Pick<Plan, 'levels'>, w: W): W['level'] {
  const id = w.retain?.pad
  return id !== undefined && plan.levels.some(l => l.id === id) ? id : w.level
}

/** The walls that make up the house, leaving out retaining walls. */
export const houseWalls = (walls: Wall[]) => walls.filter(w => !isRetaining(w))

export const DOOR_DEFAULT = { width: 0.82, height: 2.04, sill: 0 }
export const WINDOW_DEFAULT = { width: 1.2, height: 1.2, sill: 0.9 }
export const OPENING_DEFAULT = { width: 2.4, height: 2.1, sill: 0 }
/** A double garage door. */
export const GARAGE_DOOR_DEFAULT = { width: 4.8, height: 2.1, sill: 0 }

export const FLOOR_STRUCTURE = 0.3 // allowance between ceiling and the floor above (m)
export const SLAB_THICKNESS = 0.1 // outdoor concrete slabs and driveways (m)
export const DECK_DEPTH = 0.2 // deck boards and joists (m)
export const MAX_RISER = 0.19 // m

/** The depth dug under a slab on ground unless the plan says otherwise: the slab and its bed (m). */
export const DEFAULT_SLAB_BED = 0.3
/** The depth dug under a waffle pod slab unless the plan says otherwise: 300 mm pods and an 85 mm topping (m). */
export const DEFAULT_WAFFLE_BED = 0.385

/** The earthworks settings a plan has until it saves its own; the builder's defaults are in ./builderDefaults.ts. */
export const DEFAULT_EARTHWORKS: Earthworks = { margin: LEVEL_AREA_PAST_SLAB, cutBatter: 2, fillBatter: STEEPEST_FILL_BATTER, subfloor: 0.4 }

export const AREA_KINDS: { id: AreaKind; label: string }[] = [
  { id: 'slab', label: 'Concrete slab' },
  { id: 'driveway', label: 'Driveway (slopes, garage to street)' },
  { id: 'deck', label: 'Deck on posts' },
  { id: 'garden', label: 'Garden or lawn' },
]

export const areaKind = (a: Area): AreaKind => a.kind ?? 'slab'

/** Does the area go with this level (its plan page, its part of a 3D print)? Never for one that goes with the site. */
export const areaGoesWith = (a: Pick<Area, 'level' | 'site'>, levelId: string): boolean => !a.site && a.level === levelId

/**
 * The RL of an area's top: a slab's or deck's finished surface, a levelled lawn's ground. Its own
 * RL when it has one, else its level's floor plus `top`. A lawn or bed without an RL follows the ground.
 */
export const areaTopRL = (plan: Plan, a: Pick<Area, 'level' | 'top' | 'rl'>): number => a.rl ?? floorRL(plan, a.level) + (a.top ?? 0)

/** Is this a lawn or garden bed made flat (Level this area), rather than following the ground? */
export const isLevelledGarden = (a: Area): boolean => areaKind(a) === 'garden' && a.rl !== undefined

/** Does the area level the ground under it, as a slab does (a concrete slab, or a levelled lawn or bed)? */
export const levelsGround = (a: Area): boolean => areaKind(a) === 'slab' || isLevelledGarden(a)

let counter = 0
export function newId(prefix: string): string {
  counter = (counter + 1) % 1_000_000
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function emptyPlan(placement: Placement): Plan {
  return {
    version: 1,
    levels: [{ id: 'level_ground', name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: [],
    openings: [],
    rooms: [],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    placement,
    floorsByLevel: true,
  }
}

/** Fill in anything an older saved plan is missing. */
export function normalizePlan(p: Plan): Plan {
  return linkStairs(migrateFloorTypes(adoptOrphans({
    ...p,
    rooms: p.rooms ?? [],
    openings: p.openings ?? [],
    areas: (p.areas ?? []).map(areaFields),
    roofs: p.roofs ?? [],
    stairs: p.stairs ?? [],
    furniture: p.furniture ?? [],
    notes: p.notes ?? [],
    // Kept only when there are some, so older plans load exactly as they were saved.
    ...(Array.isArray(p.sections) ? { sections: p.sections.filter(isSectionLine) } : {}),
    ...(p.grading !== undefined ? gradingField(p.grading) : {}),
    ...(p.landscape !== undefined ? landscapeField(p.landscape) : {}),
    ...(Array.isArray(p.sketch) ? { sketch: p.sketch.filter(isSketchItem).map(sketchColourField) } : {}),
    ...(p.sketchNames !== undefined ? { sketchNames: sketchNamesOf(p.sketchNames) } : {}),
    ...(p.finishes !== undefined ? { finishes: normalizeFinishes(p.finishes) } : {}),
    ...(p.walls ? { walls: keepDraftWalls(normalizeWallFinishList(p.walls)) } : {}),
    ...(p.earthworks ? { earthworks: migrateVerticalSlopes(p.earthworks) } : {}),
  })))
}

/**
 * An area's own top RL and Belongs with, as saved: an RL that isn't a number, or a site mark that
 * isn't true, is dropped (the area then goes by its level, as older plans' do). Unchanged otherwise.
 */
function areaFields(a: Area): Area {
  const badRl = 'rl' in a && (typeof a.rl !== 'number' || !Number.isFinite(a.rl))
  const badSite = 'site' in a && a.site !== true
  if (!badRl && !badSite) return a
  const out: Area = { ...a }
  if (badRl) delete out.rl
  if (badSite) delete out.site
  return out
}

/**
 * Older plans set a slope to Retaining wall (0) for every levelled thing at once; that's now each
 * thing's edge choice. The same walls and volumes: every thing without its own choice gets walls on
 * that kind of edge, and the slope goes back to the default for anything set to Slope later.
 */
export function migrateVerticalSlopes(ew: Earthworks): Earthworks {
  const cut = ew.cutBatter === 0
  const fill = ew.fillBatter === 0
  if (!cut && !fill) return ew
  const all: EdgeChoice = cut && fill ? 'walls' : cut ? 'cut-walls' : 'fill-walls'
  const edges = ew.edges ?? {}
  return {
    ...ew,
    cutBatter: cut ? DEFAULT_EARTHWORKS.cutBatter : ew.cutBatter,
    fillBatter: fill ? DEFAULT_EARTHWORKS.fillBatter : ew.fillBatter,
    edges: { ...edges, '*': edges['*'] ?? all },
  }
}

/** The walls with any an older save left waiting for Keep kept; the same list when there are none. */
const keepDraftWalls = (walls: Wall[]): Wall[] => (walls.some(w => w.retain?.draft) ? walls.map(keepDraftWall) : walls)

/** A retaining wall an older save left waiting for Keep is a wall like any other: it's kept. */
export function keepDraftWall(w: Wall): Wall {
  if (!w.retain?.draft) return w
  const { draft: _, ...retain } = w.retain
  return { ...w, retain }
}

/** A saved plan's grading, kept only when there's some to keep. */
function gradingField(g: unknown): { grading?: Grading } {
  const n = normalizeGrading(g)
  return n && (n.areas.length || n.dismissed?.length) ? { grading: n } : { grading: undefined }
}

const isPoint = (v: unknown): v is Vec2 => Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && Number.isFinite(n))

/** A section line that can be drawn: an id, a label and two ends. */
const isSectionLine = (s: unknown): s is SectionLine => {
  const x = s as SectionLine | null
  return !!x && typeof x.id === 'string' && typeof x.label === 'string' && isPoint(x.a) && isPoint(x.b)
}

/** How many points each kind of sketch item has: an exact count, or at least `min`. */
const SKETCH_POINTS: Record<SketchKind, { min: number; exact?: boolean }> = {
  line: { min: 2 },
  arc: { min: 3, exact: true },
  circle: { min: 2, exact: true },
  curve: { min: 2 },
  measure: { min: 2 },
}

/** A sketch item that can be drawn: an id, a level, a known kind and the right number of points. */
const isSketchItem = (s: unknown): s is SketchItem => {
  const x = s as SketchItem | null
  const want = x && typeof x.kind === 'string' && Object.hasOwn(SKETCH_POINTS, x.kind) ? SKETCH_POINTS[x.kind] : undefined
  return !!x && !!want && typeof x.id === 'string' && typeof x.level === 'string' && Array.isArray(x.pts) && x.pts.every(isPoint) && (want.exact ? x.pts.length === want.min : x.pts.length >= want.min)
}

/** A sketch item with its colour kept only when it's one there is (and never on a measurement). */
function sketchColourField(s: SketchItem): SketchItem {
  if (s.colour === undefined || (isSketchColour(s.colour) && s.kind !== 'measure')) return s
  const { colour: _, ...rest } = s
  return rest
}

/** Longest name a sketch colour can have. */
export const SKETCH_NAME_MAX = 40

/** The names given to sketch colours, keeping only real colours with a name; undefined when there are none. */
export function sketchNamesOf(v: unknown): Partial<Record<SketchColour, string>> | undefined {
  if (!v || typeof v !== 'object') return undefined
  const out: Partial<Record<SketchColour, string>> = {}
  for (const c of SKETCH_COLOURS) {
    const n = (v as Record<string, unknown>)[c]
    if (typeof n === 'string' && n.trim()) out[c] = n.trim().slice(0, SKETCH_NAME_MAX)
  }
  return Object.keys(out).length ? out : undefined
}

export function earthworksOf(plan: Plan): Earthworks {
  return { ...DEFAULT_EARTHWORKS, ...plan.earthworks }
}

const depth = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined)

/** How far below its floor the ground is dug under a slab of this kind (Under the floor): the plan's own depth, else the floor type's (m). */
export function padDepthFor(plan: Pick<Plan, 'earthworks'>, type: 'slab' | 'waffle'): number {
  const ew = plan.earthworks
  const slab = depth(ew?.slabBed)
  if (type === 'slab') return slab ?? DEFAULT_SLAB_BED
  // Before depths went by floor type one depth stood for every slab: a plan that saved one keeps it.
  return depth(ew?.waffleBed) ?? (ew?.bedByType ? undefined : slab) ?? DEFAULT_WAFFLE_BED
}

/**
 * How far below a level's floor the ground is dug under its slab: the pad is this far under the
 * floor (m). It goes by the level's floor type (a waffle pod slab sits deeper than a slab on
 * ground); with no level given, the lowest one's.
 */
export function slabBedOf(plan: Pick<Plan, 'earthworks'> & { levels?: Level[] }, levelId?: string): number {
  const levels = plan.levels
  if (!levels?.length) return padDepthFor(plan, 'slab')
  const id = levelId ?? [...levels].sort((a, b) => a.elevation - b.elevation)[0].id
  return padDepthFor(plan, levelBuildsAs({ levels }, id) === 'waffle' ? 'waffle' : 'slab')
}

export function wallLength(w: Pick<Wall, 'a' | 'b'>): number {
  return Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
}

export function wallDir(w: Pick<Wall, 'a' | 'b'>): Vec2 {
  const len = wallLength(w) || 1
  return [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len]
}

export function pointOnWall(w: Pick<Wall, 'a' | 'b'>, offset: number): Vec2 {
  const d = wallDir(w)
  return [w.a[0] + d[0] * offset, w.a[1] + d[1] * offset]
}

/** House frame -> site local frame (x = E - origin E, y = N - origin N). */
export function toSite(p: Vec2, pl: Placement, origin: Vec2): Vec2 {
  const t = (pl.rotation * Math.PI) / 180
  const c = Math.cos(t)
  const s = Math.sin(t)
  return [p[0] * c - p[1] * s + pl.e - origin[0], p[0] * s + p[1] * c + pl.n - origin[1]]
}

/** Site local frame -> house frame. */
export function fromSite(p: Vec2, pl: Placement, origin: Vec2): Vec2 {
  const t = (pl.rotation * Math.PI) / 180
  const c = Math.cos(t)
  const s = Math.sin(t)
  const x = p[0] + origin[0] - pl.e
  const y = p[1] + origin[1] - pl.n
  return [x * c + y * s, -x * s + y * c]
}

/**
 * Things saved on a level the plan no longer has (drawn while a level that had just been undone
 * away was still showing) come back on the lowest level, where the plan opens, rather than
 * staying in the file where no level shows them. The same plan when there are none.
 */
export function adoptOrphans(plan: Plan): Plan {
  const ids = new Set(plan.levels.map(l => l.id))
  const lost = (x: { level: string }) => !ids.has(x.level)
  const kinds = [plan.walls, plan.rooms, plan.areas, plan.roofs, plan.stairs, plan.furniture, plan.notes ?? [], plan.sketch ?? []]
  if (!ids.size || !kinds.some(k => k.some(lost))) return plan
  const home = sortedLevels(plan)[0].id
  const fix = <T extends { level: string }>(xs: T[]): T[] => (xs.some(lost) ? xs.map(x => (lost(x) ? { ...x, level: home } : x)) : xs)
  return {
    ...plan,
    walls: fix(plan.walls),
    rooms: fix(plan.rooms),
    areas: fix(plan.areas),
    roofs: fix(plan.roofs),
    stairs: fix(plan.stairs),
    furniture: fix(plan.furniture),
    ...(plan.notes ? { notes: fix(plan.notes) } : {}),
    ...(plan.sketch ? { sketch: fix(plan.sketch) } : {}),
  }
}

export function levelById(plan: Plan, id: string): Level | undefined {
  return plan.levels.find(l => l.id === id)
}

export function sortedLevels(plan: Plan): Level[] {
  return [...plan.levels].sort((a, b) => a.elevation - b.elevation)
}

/**
 * RL of a level's finished floor: the placement's FFL plus the level's height above the
 * ground floor. With no level given, the lowest level's: the floor that sits on the ground.
 * Every floor level the app shows, draws, prints or levels the ground for comes from here.
 */
export function floorRL(plan: Plan, levelId?: string): number {
  const level = levelId === undefined ? sortedLevels(plan)[0] : levelById(plan, levelId)
  return plan.placement.ffl + (level?.elevation ?? 0)
}

/** The placement FFL that puts the lowest level's floor at `rl`. */
export function fflForGroundRL(plan: Plan, rl: number): number {
  return rl - (sortedLevels(plan)[0]?.elevation ?? 0)
}
