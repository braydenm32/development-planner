// The words people bring to search from other planners and from everyday speech, which the
// menu's own names and keywords (./menu.ts) don't cover: "staircase", "blueprint", "basement",
// "balcony" (HO-33, LD-21, CB-38, CB-27). Kept apart from the menu so its entries stay about what
// the app has. Three lists:
//   MORE_WORDS  extra words an entry is found by, by the entry's id
//   LEADS       for an everyday word, the one result that comes first ("print" means the PDF plans)
//   NOT_HERE    things other planners do that this one doesn't, each with a plain line that says so

/** Extra search words, by menu entry id. */
export const MORE_WORDS: Record<string, string[]> = {
  // Tracing over a picture or a PDF of a floor plan lives with the block's other drawings (CB-27).
  features: ['background', 'background image', 'image', 'blueprint', 'floor plan picture', 'underlay', 'trace a plan', 'tracing', 'scan', 'photo of a plan', 'import image', 'reference drawing'],
  floors: ['level', 'second floor', 'second storey', 'two storey', 'double storey', 'ground floor', 'basement', 'cellar', 'downstairs', 'lower floor', 'undercroft', 'attic', 'loft', 'mezzanine', 'margin', 'apron', 'working space', 'level area past the slab', 'slab bed', 'slab thickness', 'depth dug under a slab', 'subfloor', 'gap under floors', 'under the floor'],
  rooms: ['bedroom', 'bathroom', 'kitchen', 'living room', 'lounge', 'rooms list', 'room names'],
  place: ['rotate', 'rotate the house', 'turn', 'spin', 'swing the house', 'move the house', 'shift the house', 'reposition', 'raise the floor', 'lower the floor', 'raise floor', 'lower floor', 'floor height', 'how high', 'how high the house sits', 'raise the house', 'lower the house', 'sit higher', 'sit lower', 'house height on the block'],
  plans: ['print the plans', 'printout', 'paper plans', 'hard copy', 'plan set'],
  'tool-room': ['living room', 'lounge', 'toilet', 'study', 'name rooms'],
  'tool-stair': ['staircase', 'stairway', 'stairwell', 'flight of stairs'],
  'tool-area': ['balcony', 'verandah', 'veranda', 'porch', 'terrace', 'paving', 'path', 'lawn', 'courtyard', 'alfresco', 'pergola', 'carport'],
  'tool-sketch': ['curved', 'curved wall', 'round', 'rectangle', 'square', 'box', 'shape', 'grid', 'guides'],
  'tool-wall': ['rectangle', 'box', 'partition', 'outside face', 'inside face', 'wall face', 'justification', 'wall alignment', 'set out', 'clear size', 'overall size'],
  'tool-roof': ['roofing', 'ridge', 'skillion roof'],
  'tool-furniture': ['couch', 'lounge', 'bath', 'shower', 'toilet', 'vanity', 'basin', 'sink', 'fridge', 'oven', 'wardrobe', 'desk', 'chair', 'decorate', 'furnish'],
  furniture: ['couch', 'furnish', 'decorate', 'plunge pool', 'swimming pool', 'water tank', 'rainwater tank'],
  'open-example': ['sample house'],
  'save-state': ['saving', 'where is my work', 'is it saved', 'how do I save'],
  'kbd-copy': ['copy and paste'],
  'kbd-turn': ['rotate furniture', 'flip furniture'],
  'kbd-fields': ['metric', 'mm', 'metres or millimetres'],
  // Walk-through is here now (CB-20, HO-31, PH-35).
  'cmd-walk-through': ['walk', 'vr', 'virtual tour', 'fly through', 'look inside', 'inside the house'],
  'camera-street': ['walk around', 'look around', 'eye level'],
  // View from a photo (src/photoview): the words a homeowner or a planner would use.
  'cmd-photo-view': ['view from the street', 'view from next door', 'neighbours view', 'from the neighbours', 'streetscape', 'montage', 'superimpose', 'overlay a photo', 'my photo', 'window view', 'deck view', 'view from the deck'],
  'cmd-picture': ['jpg', 'jpeg', 'photo', 'snapshot', 'save image'],
  'cmd-model': ['gltf', 'glb', 'obj', 'sketchup', 'skp', 'blender', 'render', 'rendering', 'model export', 'export model', '3d file', 'fbx', 'dae', 'collada', 'twinmotion', 'lumion', 'enscape', 'architect model'],
  'cmd-model-obj': ['obj', 'wavefront', 'mtl', 'sweet home 3d', 'model export'],
  'plan-overlays': ['grid', 'snapping'],
  sun: ['daylight'],
  // Earthworks in everyday and trade words (NU-16, FL-10): how high the house sits, the digging and
  // the dirt are Design › Ground's Place and Cut and fill (was Earthworks), what it costs is Review › Costs.
  // Ground's parts are searched by their own ids (src/nav/search.ts).
  levelling: ['soil', 'spoil', 'dirt', 'earth', 'slope', 'slopes', 'angle of slope', 'excavate', 'excavator', 'digging', 'dig out', 'earthmoving', 'earth moving', 'embankment', 'flatten', 'platform', 'cubic metres', 'cubic meters', 'cart away', 'take away', 'truck', 'trucks', 'tip', 'compaction', 'compacted fill', 'bulking', 'swell', 'mound', 'import fill', 'build up', 'level the block', 'level the site', 'levelled ground', 'house pad', 'site scrape', 'cut and fill', 'cut & fill', 'waffle pod', 'strip topsoil', 'stumps', 'suspended slab', 'pool', 'swimming pool', 'add a pool', 'water tank', 'tank', 'pool surround', 'pool paving', 'pool dig', 'tank dig', 'pools and tanks'],
  estimate: ['earthworks cost', 'cost of earthworks', 'site works', 'site costs', 'excavation cost', 'wall cost', 'retaining wall cost', 'cost of walls', 'tip fees', 'cart away cost'],
  // From Earthworks › More, which went (FL-21): its settings' words find where they are now.
  retaining: ['retaining wall offer', 'when to suggest', 'suggest', 'threshold', 'deep cut', 'high fill', 'stop asking', 'don’t ask', 'retaining walls', 'wall list'],
  'paint-grade': ['level the yard', 'level yard', 'flat lawn', 'flatten the yard', 'make it flat'],
  // Signing in is a row of the project menu.
  cloud: ['login', 'log in', 'password', 'passkey', 'account'],
  driveway: ['parking', 'parking space', 'car space', 'car parking'],
  block: ['hill', 'hillside', 'steep block', 'sloping block', 'on a hill'],
}

/** An everyday word that means one thing above all here: that result leads (by its search key). */
export const LEADS: Record<string, string> = {
  // Earthworks is a Design tab now (R1): its old name leads there.
  earthworks: 'tab:design/ground',
  // Easements are traced in Site › Existing features (a longer name than Stormwater's, which also knows the word).
  easement: 'tab:site/features',
  features: 'tab:site/features',
  bedroom: 'command:tool-room',
  bathroom: 'command:tool-room',
  kitchen: 'command:tool-room',
  laundry: 'command:tool-room',
  stairs: 'command:tool-stair',
  stair: 'command:tool-stair',
  staircase: 'command:tool-stair',
  steps: 'command:tool-stair',
  // The app-wide settings live under Help (SHELL-13): Speed first, Keyboard shortcuts beside it.
  settings: 'command:speed',
  print: 'tab:share/plans',
  printing: 'tab:share/plans',
  rotate: 'tab:design/ground/place',
  turn: 'tab:design/ground/place',
  template: 'more:starter-houses',
  save: 'command:save-state',
  level: 'tab:design/floors',
  levels: 'tab:design/floors',
  basement: 'tab:design/floors',
  upstairs: 'tab:design/floors',
  'second floor': 'tab:design/floors',
  background: 'tab:site/features',
  'background image': 'tab:site/features',
  blueprint: 'tab:site/features',
  trace: 'tab:site/features',
  balcony: 'command:tool-area',
  curved: 'command:tool-sketch',
  rectangle: 'command:rect-room',
  // How the house looks in 3D (CB-21); a price for a material is Review › Costs › Materials.
  colour: 'tab:design/interior/finishes',
  color: 'tab:design/interior/finishes',
  texture: 'tab:design/interior/finishes',
  // The ground (NU-16, FL-10): the floor's height is Place, the digging is Cut and fill, its price is Review's.
  'raise the floor': 'tab:design/ground/place',
  'lower the floor': 'tab:design/ground/place',
  'raise floor': 'tab:design/ground/place',
  'floor height': 'tab:design/ground/place',
  'how high': 'tab:design/ground/place',
  'raise the house': 'tab:design/ground/place',
  'lower the house': 'tab:design/ground/place',
  'earthworks cost': 'tab:review/costs/estimate',
  'cost of earthworks': 'tab:review/costs/estimate',
  'site costs': 'tab:review/costs/estimate',
  'wall cost': 'tab:review/costs/estimate',
  'retaining wall cost': 'tab:review/costs/estimate',
  soil: 'tab:design/ground/levelling',
  spoil: 'tab:design/ground/levelling',
  dirt: 'tab:design/ground/levelling',
  slope: 'tab:design/ground/levelling',
  excavation: 'tab:design/ground/levelling',
  excavate: 'tab:design/ground/levelling',
  pad: 'tab:design/ground/levelling',
  'house pad': 'tab:design/ground/levelling',
  'import fill': 'tab:design/ground/levelling',
  'build up': 'tab:design/ground/levelling',
  'level the block': 'tab:design/ground/levelling',
  'cut and fill': 'tab:design/ground/levelling',
  'retaining walls': 'tab:design/ground/retaining',
  'retaining wall': 'tab:design/ground/retaining',
  // Pools and tanks are listed, with their dig, and added from Ground (FL-14).
  pool: 'tab:design/ground/levelling',
  'swimming pool': 'tab:design/ground/levelling',
  'pool dig': 'tab:design/ground/levelling',
  'water tank': 'tab:design/ground/levelling',
  'tank dig': 'tab:design/ground/levelling',
}

export interface NotHere {
  id: string
  /** Any of these words in the search brings the row up. */
  words: string[]
  /** What it is: "Feet and inches". */
  label: string
  /** The plain line that says it isn't here, and what is. */
  says: string
}

/** What other planners do that this one doesn't: search says so, instead of "Nothing matches". */
export const NOT_HERE: NotHere[] = [
  { id: 'imperial', words: ['feet', 'foot', 'inches', 'inch', 'imperial', 'ft', 'yards'], label: 'Feet and inches', says: 'Not in this planner: it works in metres and millimetres only.' },
  { id: 'render', words: ['rendering', 'photorealistic', 'realistic', 'photo-real', 'wallpaper'], label: 'Photo-real pictures', says: 'Not in this planner: no photo-real pictures. Design › Interior › Finishes sets the cladding, roof, colours and floors in the 3D view.' },
  { id: 'skylight', words: ['skylight', 'roof window'], label: 'Skylights', says: 'Not in this planner: roofs can be hip, gable, Dutch gable, skillion or flat, and can have dormers, but no skylights.' },
  { id: 'dark-mode', words: ['dark mode', 'dark theme', 'night mode'], label: 'Dark mode', says: 'Not in this planner: it has light colours only.' },
  { id: 'beam', words: ['beam', 'beams', 'column', 'columns', 'post', 'structure', 'structural', 'truss', 'rafters'], label: 'Beams, posts and framing', says: 'Not in this planner: it draws walls, floors and roofs, and leaves the structure to your engineer.' },
  { id: 'below-ground', words: ['rock', 'rocky', 'geotech', 'geotechnical', 'soil test', 'soil report', 'soil type', 'clay', 'reactive soil', 'groundwater', 'ground water', 'drainage behind walls', 'ag line', 'agricultural drain', 'subsoil drain'], label: 'Rock, soil type and drainage behind walls', says: 'Not worked out here: the cut and fill assume ordinary soil, with no rock, ground water or drains behind walls. A geotechnical (soil) report tells you what is there; How accurate is this?, in the project menu, lists what the results leave out.' },
  { id: 'electrical', words: ['electrical', 'power point', 'powerpoint', 'lighting plan', 'plumbing', 'wiring'], label: 'Electrical and plumbing plans', says: 'Not in this planner: it stops at walls, rooms, roofs and the ground.' },
]

/**
 * Features that live in a fold of their tab's panel: chosen in ⌘K, the fold opens and flashes
 * (FL-11). Each fold is one the tab lists in TAB_FOLDS (./menu.ts).
 */
export const FEATURE_FOLDS: Record<string, string> = {
  'grade-brush': 'brush',
  'grade-level-pick': 'brush',
  'grade-areas': 'brush',
  'earthworks-margin': 'under-floor',
  'earthworks-slab-bed': 'under-floor',
  'earthworks-subfloor-gap': 'under-floor',
  'earthworks-under-floor': 'under-floor',
}

/** Features that show only once something is so: chosen in ⌘K, this says what to do first (FL-11). */
export const SHOWS_WHEN: Record<string, string> = {
  'survey-warnings': 'Survey import warnings show on Site › More only when reading the survey gave some.',
  'implied-retaining-walls': 'Implied walls show on Design › Ground › Cut and fill once an edge of the levelled ground is set to walls, or where two of the house’s levels step on the ground.',
  'grade-areas': 'Painted ground is listed under Grading brush once some is painted: press B and drag on the plan.',
  'grade-wall-suggestions': 'Suggested walls show on Design › Ground › Retaining walls once a batter needs one: too steep, too wide for the room there, or over the boundary.',
  'furniture-sits-in-ground': 'Place a swimming pool or rainwater tank from Design › Interior › Furniture and select it: In the ground or Above ground is in its settings.',
  'retaining-height-tags': 'Every retaining wall carries its height tag on the plan while Design › Ground › Retaining walls is open. Draw one with T first.',
}
