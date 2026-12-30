// The planning and building words the app uses, each said plainly in a line or two. The guide's
// Words section lists them all; a dotted underline on a label or a key-number chip shows one on
// hover, focus or tap; and ⌘K finds each by its short and long names.
//
// The definitions are general (NSW, where the checks come from); the checks panel has the exact
// clauses.

import { ENGINEER_TEXT } from '../checks/engineer'

export interface Term {
  id: string
  /** As the app writes it: "FFL". */
  short: string
  /** Its long name, when it is an abbreviation. */
  long?: string
  /** One or two plain sentences. */
  says: string
  /** Words in a label that mean this term (whole words). Leave out to match `short` alone. */
  match?: RegExp
}

export const TERMS: Term[] = [
  { id: 'ffl', short: 'FFL', long: 'Finished floor level', says: 'The floor level: the height of the top of a level’s finished floor, as an RL. The lowest level’s FFL sets how high or low the house sits on the block.', match: /\bFFL\b/ },
  { id: 'rl', short: 'RL', long: 'Reduced level', says: 'A height in metres above a fixed datum, usually AHD. Every level on a survey is an RL, so RL 45.50 is 45.5 m above it.', match: /\bRL\b/ },
  { id: 'ahd', short: 'AHD', long: 'Australian Height Datum', says: 'The datum most Australian surveys measure heights from: roughly mean sea level.', match: /\bAHD\b/ },
  { id: 'cdc', short: 'CDC', long: 'Complying development certificate', says: 'The fast-track approval, also called complying development: for a house that meets fixed rules (in NSW, the Housing Code). A council or a registered certifier issues it, without a full council assessment.', match: /\bCDC\b/ },
  { id: 'da', short: 'DA', long: 'Development application', says: 'The usual council approval. The council weighs the design against its LEP and DCP, and neighbours can comment. It’s the way to go when a design doesn’t fit the CDC rules.', match: /\bDA\b/ },
  { id: 'planning-certificate', short: 'Planning certificate', long: 'Section 10.7 certificate', says: 'A certificate the council issues for a lot, for a fee, listing the planning rules that apply to it: its zone, and whether it’s heritage, flood or bushfire land. It says for sure whether the fast-track (CDC) route is open. A contract of sale has one attached.', match: /section 10\.7( planning)? certificate|planning certificate/i },
  { id: 'lep', short: 'LEP', long: 'Local environmental plan', says: 'The council’s legal planning rules: zones, and limits such as building height and floor space ratio.', match: /\bLEP\b/ },
  { id: 'dcp', short: 'DCP', long: 'Development control plan', says: 'The council’s detailed guidelines for a DA: setbacks, landscaping, privacy, cut and fill and the like.', match: /\bDCP\b/ },
  { id: 'fsr', short: 'FSR', long: 'Floor space ratio', says: 'Gross floor area divided by the block’s area. A ratio of 0.5:1 on a 600 m² block allows 300 m² of floor.', match: /\bFSR\b|floor space ratio/i },
  { id: 'gfa', short: 'GFA', long: 'Gross floor area', says: 'The floor area of every level, measured to the inside of the outside walls, with the walls between rooms counted. The rules say what counts: the checks here leave out one garage space, up to 18 m². The plain “Floor area” on the strip and in Costs is bigger: it goes to the outside of the walls.', match: /\bGFA\b|gross floor area/i },
  { id: 'height', short: 'Building height', says: 'The most the house rises above the natural ground under it: the ground as it was before any digging. The rules set a limit.', match: /\bbuilding height\b|\babove ground\b/i },
  { id: 'storey', short: 'Storey', says: 'What the planning rules count: a level of the house that sits over another. The app calls each one a level. A split level, where levels step up the slope side by side, can still count as one storey if no level sits over another.', match: /\bstoreys?\b/i },
  { id: 'cut-fill', short: 'Cut and fill', says: 'Cut is earth dug away to make level ground for the house; fill is earth put back to build ground up. Both are measured in cubic metres (m³).', match: /\bcut and fill\b|\bcut · fill\b|\bcut\b|\bfill\b/i },
  { id: 'out-of-balance', short: 'Out of balance', says: 'When the cut and the fill are far from equal, so earth has to be trucked away or brought in. Raising or lowering the floor can balance them.', match: /out of balance/i },
  { id: 'batter', short: 'Batter', says: 'A slope of earth left at the edge of a cut or fill instead of a wall. Written 1 in 2, which means 2 m across for every 1 m up or down: the bigger the second number, the gentler the slope.', match: /\bbatters?\b/i },
  { id: 'retaining-wall', short: 'Retaining wall', says: `A wall that holds back ground that’s higher on one side. One holding back over ${ENGINEER_TEXT} needs an engineer’s certificate under the NSW Housing Code; a council’s own rule can differ.`, match: /\bretaining walls?\b|\btallest wall\b/i },
  { id: 'setback', short: 'Setback', says: 'How far the house sits from a boundary. The rules set a least distance at the front, the sides and the rear.', match: /\bsetbacks?\b/i },
  { id: 'building-line', short: 'Building line', says: 'The line a house must sit behind, a set distance back from the front boundary. A lot’s width is measured along it.', match: /\bbuilding line\b/i },
  { id: 'battle-axe', short: 'Battle-axe lot', says: 'A block behind another, reached by a long, narrow driveway (the handle). Its setbacks are often worked out differently.', match: /\bbattle-axe\b/i },
  { id: 'landscaped', short: 'Landscaped area', says: 'The part of the block that’s planted, like lawn and garden beds, not built on or paved. The rules ask for a least share of the block.', match: /\blandscaped area\b|\blandscaped\b/i },
  { id: 'private-open-space', short: 'Private open space', says: 'An outdoor area for the house’s own use, usually out the back off the living rooms, with a least size and width.', match: /\bprivate open space\b/i },
  { id: 'tpz', short: 'TPZ', long: 'Tree protection zone', says: 'The ground round a tree to keep clear of digging and building so the tree survives: a circle about 12 times its trunk’s width.', match: /\bTPZ\b|tree protection zone/i },
  { id: 'easement', short: 'Easement', says: 'A strip of the block that someone else has a right to use, often for drains or sewer pipes. Building over one usually isn’t allowed.', match: /\beasements?\b/i },
  { id: 'basix', short: 'BASIX', says: 'The NSW sustainability index. Every new house needs a BASIX certificate setting what it must achieve for water, energy and comfort.', match: /\bBASIX\b/ },
  { id: 'contour', short: 'Contour', says: 'A line joining ground at the same level. Close together means steep; far apart means gentle.', match: /\bcontours?\b/i },
  { id: 'fall', short: 'Fall', says: 'How much the ground drops across a distance. A block that falls 3 m front to back is 3 m lower at the back.', match: /\bfall\b/i },
  // The driveway's words: each check says it plainly first, with the engineer's word after it.
  { id: 'grade', short: 'Grade', says: 'How steep something is along its length. 1 in 10 (10%) rises or falls 1 m for every 10 m along. About 1 in 4 (25%) is as steep as a car can drive.', match: /\bgrades?\b/i },
  { id: 'cross-fall', short: 'Cross-fall', says: 'How much a driveway or path tilts from one side to the other, across the way you travel. More than about 1 in 16 is too much to drive or park on comfortably.', match: /\bcross-fall\b/i },
  { id: 'crossing', short: 'Footpath crossing', says: 'Where a driveway crosses the footpath and the kerb to reach the road, also called a crossover. The council sets its shape and levels, and builds or approves it.', match: /\bcrossing\b|\bcrossover\b/i },
  { id: 'layback', short: 'Layback', says: 'The kerb ramp: the sloped piece of kerb at a driveway that a car’s wheels roll up, in place of the upright kerb. It rises about 150 to 200 mm from the gutter.', match: /\blayback\b|\bkerb ramp\b/i },
  { id: 'summit', short: 'Summit', says: 'A hump: where a driveway’s slope changes over a crest, as it does leaving a level garage floor to head downhill. A sharp one can catch the middle of a car’s underside.', match: /\bsummit\b|\bhump\b/i },
  { id: 'sag', short: 'Sag', says: 'A dip: where a driveway’s slope changes through a hollow, as it does where a steep drive meets a flatter footpath. A sharp one can catch a car’s front or rear bumper.', match: /\bsag\b|\bdip\b/i },
  { id: 'transition', short: 'Transition', says: 'A short stretch of driveway, about 2 m long, at a slope in between the ones either side of a hump or a dip, so a car’s underside and bumpers clear it.', match: /\btransitions?\b/i },
  { id: 'design-car', short: 'B85 and B99 cars', says: 'The two standard cars the Australian parking standard (AS/NZS 2890.1) checks a driveway with. The B85 is an ordinary car, sized to cover 85 in 100 cars on the road, used for turning in. The B99 is a large one, sized to cover nearly all of them, used for whether the underside scrapes.', match: /\bB85\b|\bB99\b/ },
  { id: 'slab', short: 'Slab on ground', says: 'A concrete floor poured on a level pad of ground. On a slope, the pad is made by cutting and filling.', match: /\bslab\b/i },
  { id: 'piers', short: 'Piers', says: 'Posts or footings that hold a framed floor up off the ground, so the ground under it can stay as it is.', match: /\bpiers\b/i },
  // The earthworks' own words (NU-17, FL-17): each thing has one name on screen, said here.
  { id: 'natural-ground', short: 'Natural ground', says: 'The ground as it is now, before any digging or filling: what the survey measured. Heights and the planning rules are measured from it.', match: /\bnatural ground\b/i },
  { id: 'finished-ground', short: 'Finished ground', says: 'The ground as it will be once the cut and fill is done: levelled where the house and slabs sit, then sloping back (the batters) to the natural ground.', match: /\bfinished ground\b|\bfinished contours\b/i },
  { id: 'levelled-ground', short: 'Levelled ground', says: 'Ground cut or filled to one level: the house pad, a concrete slab’s pad, a driveway, a bench beside a retaining wall, or ground painted with the grading brush. Design › Ground › Cut and fill lists each with its cut and fill.', match: /\blevell?ed ground\b|\bpainted ground\b/i },
  { id: 'house-pad', short: 'House pad', says: 'The level ground the house stands on. Under a slab it sits the slab’s depth below the floor (FFL), so it follows the floor level; under floors on piers it is the gap below the floor. Each level on the ground has its own.', match: /\b(house|slab) pad\b|\bpads?\b/i },
  { id: 'level-area', short: 'Level area past the slab', says: 'How far the house pad runs past the slab’s edges, level, before the batters start: working room for the builder round the house. It changes every volume.', match: /\blevel area past\b/i },
  { id: 'site-scrape', short: 'Site scrape', says: 'The shallow dig under a slab, for the slab and its bed of sand or gravel, so the finished floor lands at its level. Design › Levels › Under the floor sets how deep.', match: /\bsite scrape\b|\bslab bed\b/i },
  { id: 'bench', short: 'Bench', says: 'A level step of ground between two retaining walls, or between a wall and the house pad, so a slope comes down in steps instead of one tall wall.', match: /\bbench(es)?\b/i },
  { id: 'return', short: 'Return', says: 'A short length of retaining wall turned back into the slope at its end, so the earth it holds doesn’t spill round the end of the wall.', match: /\b\d+(\.\d+)? m returns?\b|\breturns of\b/i },
  { id: 'implied-wall', short: 'Needed wall', says: 'A retaining wall the cut and fill needs but nobody has drawn yet: where an edge is set to walls, or where two of the house’s pads step. It counts in the wall totals, the checks and the costs until you add it as a real wall.', match: /\b(needed|implied) (retaining )?walls?\b/i },
  { id: 'earth-side', short: 'Earth side', says: 'The side of a retaining wall with the higher ground: the earth the wall holds back. The other, lower side is the low side.', match: /\bearth side\b/i },
  { id: 'low-side', short: 'Low side', says: 'The lower side of a retaining wall, in front of it, away from the earth it holds back. It can be left natural, or cut or filled to a level. Not the same as an open edge, the end of level ground that no wall holds.', match: /\blow side\b/i },
]

/** Words a field label explains by itself; everyday words (cut, fill, slab) only where asked. */
export const LABEL_TERMS = [
  'ffl', 'rl', 'ahd', 'cdc', 'da', 'lep', 'dcp', 'fsr', 'gfa', 'batter', 'setback', 'building-line', 'battle-axe', 'landscaped', 'private-open-space', 'tpz', 'easement', 'basix', 'crossing', 'layback', 'cross-fall',
  // The earthworks' own words (NU-17).
  'natural-ground', 'finished-ground', 'house-pad', 'level-area', 'site-scrape', 'bench', 'implied-wall', 'earth-side', 'low-side',
]

const BY_ID = new Map(TERMS.map(t => [t.id, t]))

export const termById = (id: string): Term | undefined => BY_ID.get(id)

/** Its long name inside a line: "finished floor level", and a proper name as it is written. */
const inLine = (long: string): string => (/^Australian\b/.test(long) ? long : long.toLowerCase())

/** "FFL: finished floor level" or "Batter". */
export const termTitle = (t: Term): string => (t.long ? `${t.short}: ${inLine(t.long)}` : t.short)

/**
 * The first term a label mentions, and where: "Floor level (FFL)" finds FFL. Earlier in the
 * label wins, then the longer match, so "Ground behind the wall, finished RL" finds RL, and
 * "Holds back up to" finds nothing.
 */
export function findTerm(text: string, only?: string[]): { term: Term; start: number; end: number } | null {
  let best: { term: Term; start: number; end: number } | null = null
  for (const term of TERMS) {
    if (only && !only.includes(term.id)) continue
    const m = (term.match ?? new RegExp(`\\b${term.short}\\b`)).exec(text)
    if (!m) continue
    const start = m.index
    const end = start + m[0].length
    if (!best || start < best.start || (start === best.start && end - start > best.end - best.start)) best = { term, start, end }
  }
  return best
}
