// Finding a piece of furniture by typing: its name, its room, or another word people use for it.

import { CATALOG, FURNITURE_GROUPS, type CatalogItem } from './furnitureCatalog'

/** Other words for a piece, by catalogue key: what people type when the catalogue calls it something else. */
const ALSO: Record<string, string> = {
  'bed-single': 'kids bed',
  'bed-king-single': 'kids bed',
  bedside: 'nightstand side table',
  wardrobe: 'robe closet cupboard storage built-in',
  'sofa-2': 'couch lounge settee loveseat',
  'sofa-3': 'couch lounge settee',
  armchair: 'chair recliner',
  'tv-unit': 'television telly entertainment unit',
  bench: 'kitchen bench counter worktop cabinets cupboards',
  island: 'kitchen island counter breakfast bar stools seating overhang',
  'kitchen-run': 'kitchen bench cupboards cabinets overheads wall cupboards sink cooktop stove galley',
  fridge: 'refrigerator freezer',
  cooktop: 'stove oven hob range hotplate',
  sink: 'kitchen sink basin',
  dishwasher: 'dish washer',
  washer: 'washing machine laundry',
  dryer: 'tumble dryer clothes dryer',
  tub: 'trough laundry sink',
  'tub-bench': 'trough laundry sink cupboard',
  toilet: 'wc loo lavatory',
  vanity: 'basin sink bathroom cabinet',
  'vanity-double': 'basin sink bathroom cabinet his hers twin',
  shower: 'shower recess screen glass',
  'shower-1200': 'shower recess screen glass',
  bath: 'bathtub tub',
  'bath-freestanding': 'bathtub tub free standing',
  desk: 'study table office',
  'desk-chair': 'office chair',
  car: 'vehicle parking garage ute',
  'outdoor-table': 'patio table deck alfresco',
  bbq: 'barbecue barbeque grill',
  'sofa-corner': 'couch lounge modular chaise l-shaped',
  'bench-l': 'kitchen bench counter corner l-shaped return',
  pantry: 'larder cupboard storage shelves',
  'desk-l': 'study table office corner l-shaped workstation',
  tank: 'water tank rainwater rain',
  'tank-slimline': 'water tank rainwater rain slim',
  alfresco: 'patio roof verandah covered outdoor entertaining',
  pergola: 'patio verandah shade outdoor',
  'hwu-storage': 'hws hot water system heater cylinder',
  'hwu-heat-pump': 'hws hot water system heater cylinder',
  'ac-outdoor': 'aircon air con conditioning split system condenser cooling heating reverse cycle',
  pool: 'swimming pool plunge',
  box: 'custom anything other linen cupboard storage shelf shelves clothesline spa shed piano',
}

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/** What a piece is found by: its name, its room's name and its other words. */
function haystack(c: CatalogItem): string[] {
  const group = FURNITURE_GROUPS.find(g => g.id === c.group)?.label ?? ''
  return words(`${c.name} ${group} ${ALSO[c.key] ?? ''}`)
}

/**
 * The catalogue's pieces that match what was typed: every word typed has to start a word of the
 * piece's name, room or other words ("que bed", "couch", "bath"). Pieces whose own name matches
 * come first; the rest stay in catalogue order. Everything, for nothing typed.
 */
export function searchCatalog(query: string): CatalogItem[] {
  const q = words(query)
  if (!q.length) return [...CATALOG]
  const hits = CATALOG.filter(c => {
    const hay = haystack(c)
    return q.every(w => hay.some(h => h.startsWith(w)))
  })
  const inName = (c: CatalogItem) => q.every(w => words(c.name).some(h => h.startsWith(w)))
  return [...hits.filter(inName), ...hits.filter(c => !inName(c))]
}
