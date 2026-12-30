// The one menu for the app. The area rail, the top-bar tabs, the phone's bottom bar,
// each area's More, the project menu and ⌘K search all render from this file, and the
// route test checks that every feature in features.json has exactly one home here.
//
// Order follows the usage audit (CALM 9): the plan and the numbers first, then earthworks,
// then sharing. Rare things live under each area's More. Nothing is removed.

import { TOOLS } from '../components/tools'
import { SHORTCUTS } from '../shell/shortcuts'
import { TERMS } from '../guide/glossary'
import type { Tool } from '../plan/store'
import type { IconName } from './icons'

export type AreaId = 'site' | 'design' | 'review' | 'share'
export type CanvasView = 'plan' | '3d'

/** Numbers the summary strip shows; a tab that shows one in its panel makes the strip's chip step back. */
export type NumberId = 'floor-area' | 'ffl' | 'cut-fill' | 'retaining' | 'roof-height' | 'warnings' | 'checks' | 'site-checks' | 'cost'

export type ActionId =
  | 'undo'
  | 'redo'
  | 'view-plan'
  | 'view-3d'
  | 'overview'
  | 'balance'
  | 'download-pdf'
  | 'download-da-pack'
  | 'download-3mf'
  | 'download-dxf'
  | 'download-schedule'
  | 'save-picture'
  | 'download-stls'
  | 'download-glb'
  | 'download-obj'
  | 'download-dae'
  | 'download-ifc'
  | 'download-model-stl'
  | 'save-project'
  | 'open-file'
  | 'open-project'
  | 'import-plan'
  | 'export-plan'
  | 'new-plan'
  | 'replace-survey'
  | 'projects'
  | 'new-project'
  | 'cloud'
  | 'fit-house'
  | 'fit-block'
  | 'zoom-in'
  | 'zoom-out'
  | 'north-up'
  | 'dock-panels'
  | 'reset-camera'
  | 'walk-through'
  | 'photo-view'
  | 'camera-street'
  | 'camera-above'
  | 'camera-rear'
  | 'pick-contour'
  | 'draw-section'
  | 'rect-room'
  | 'section-strip'
  | 'grade-brush'
  | 'keyboard-help'
  | 'speed'
  | 'moved'
  | 'check-everything'
  | 'open-example'
  | 'guide'
  | 'first-house'
  | 'glossary'
  | 'plan-tips'
  | 'about'
  | 'privacy'
  | 'terms'
  | 'accuracy'
  | `tool:${Tool}`
  /** What a planning word means: the guide, open at the word. */
  | `term:${string}`

export interface Entry {
  /** Unique across the whole menu; used in links, anchors and tests. */
  id: string
  label: string
  icon?: IconName
  /** Plain words ⌘K also finds it by. */
  keywords?: string[]
  /** Feature ids (features.json) whose home this is. Each feature has exactly one home. */
  features: string[]
  /** Something ⌘K can do for it. */
  action?: ActionId
  /**
   * How ⌘K runs the action: `now` runs it as soon as it is chosen; `offer` goes to its home
   * and offers a Run button; `menu` opens the project menu at it (for actions that replace
   * work, which keep their own confirmations).
   */
  run?: 'now' | 'offer' | 'menu'
  /** Keyboard shortcut, as `mod+Z` (⌘ on a Mac, Ctrl elsewhere) or a single key. */
  shortcut?: string
  /** Where ⌘K takes you (before it offers to run the action, if there is one): `area/tab` or `area/more/item`. */
  at?: string
  /** In an area's More: a small heading over this item and the ones after it, up to the next heading. */
  heading?: string
  /** What ⌘K says about it when choosing it can't show it by itself: where to look, or how to use it. */
  hint?: string
  /** In an area's More: the small heading it sits under (Site's "Survey file" and "View settings"). */
  group?: string
  /**
   * It lives on the 3D view, in every area: ⌘K says "In the 3D view" and shows 3D where you are,
   * rather than taking you to a tab. `show` opens the 3D view's Show menu too.
   */
  in3d?: true | 'show'
}

export interface Tab extends Entry {
  /** The canvas this tab opens on, when you arrive from another area. */
  view?: CanvasView
  /** A canvas of its own instead of the plan or 3D view. */
  canvas?: 'print'
  /** This tab reports rather than draws (Review's cost tabs): see Area.report. */
  report?: boolean
  /** Numbers its panel already shows, so the strip doesn't print them twice. */
  shows?: NumberId[]
  /** Short line under the panel's title. */
  subtitle?: string
  /** The line instead where the app has no cloud (GitHub Pages, a copy run at home), for a tab whose subtitle promises a cloud part. */
  offlineSubtitle?: string
  /** The tab is the canvas alone, with no panel. */
  noPanel?: boolean
}

export interface Area extends Entry {
  id: AreaId
  tabs: Tab[]
  defaultTab: string
  /** The canvas the area opens on. */
  view: CanvasView
  /** The plan tools sit on a rail on the plan canvas. */
  rail: boolean
  /**
   * The area reports on the design rather than changing it (Costs): the plan is only for looking
   * at, with nothing to pick on it, and on a phone the panel fills the screen in place of the plan.
   */
  report?: boolean
  /** Rare things, in one themed group at the end of the tabs. */
  more: { label: string; icon: IconName; subtitle: string; items: Entry[] }
}

/** Places that are there in every area: the top bar, project menu, summary strip and so on. */
export interface Home extends Entry {
  items: Entry[]
}

/** The More tab's id, in every area. */
export const MORE = 'more'

/**
 * Folds in a tab's panel that a link or ⌘K can open, by `area/tab` (FL-11): an entry's `at` of
 * `area/tab/fold` lands on the tab with that fold open and flashing (src/nav/foldFocus.ts).
 */
export const TAB_FOLDS: Record<string, readonly string[]> = {
  // Ground's parts (Place, Cut and fill, Retaining walls) are named the same way, so a link opens one.
  'design/ground': ['place', 'levelling', 'retaining', 'brush', 'how', 'when-to-suggest'],
  // What is dug under each floor sits under its Floor type (was a fold of Design › Ground).
  'design/floors': ['under-floor'],
  'design/interior': ['furniture', 'finishes'],
  // Costs' parts (Estimate, Quotes), then the folds in Estimate: Materials, Rates and About the estimate.
  'review/costs': ['estimate', 'quotes', 'materials', 'cost-rates', 'cost-about'],
  // Not a fold of the panel: the 3D view's Show menu, which an old link to Site › 3D opens (src/phone/CanvasBits.tsx).
  'site/block': ['show'],
  // Were Share › More's two items (SHARE-9): folds at the foot of the 3D print tab, beside the preview.
  'share/3d-print': ['fine-tuning', 'print-instructions'],
  // The comments list, where the new-comments badge lands (SHARE-10).
  'share/send': ['comments'],
}

// What Review › Costs is home to, by where in the tab it is (the tab lists them all; its parts and folds each list their own).
const COSTS_ESTIMATE = ['cost-incomplete', 'cost-estimate', 'cost-line-source', 'cost-range', 'cost-finish-guide', 'cost-bridge', 'cost-who-builds', 'cost-owner-builder-split', 'cost-quote-add', 'cost-plan-highlight', 'cost-csv', 'cost-summary', 'cost-gov-fees', 'cost-masonry-walls', 'cost-rate-links', 'cost-implied-walls-said', 'cost-buildup', 'cost-own-rate']
const COSTS_MATERIALS = ['cost-materials-fold', 'cost-materials', 'cost-floor-linked']
const COSTS_QUOTES = ['cost-quotes-list', 'cost-quote-group']
const COSTS_RATES = ['cost-rates', 'cost-reset-rate', 'cost-allowances', 'cost-rates-changed', 'cost-prices']
const COSTS_ABOUT = ['cost-sources', 'cost-owner-builder-rules']

/**
 * The parts of Design's combined tabs (R1), each with its own words and features, so search lands on
 * the part ("retaining walls" opens Ground at Retaining walls). Their features are the tab's features.
 */
export const TAB_PARTS: Record<string, readonly Entry[]> = {
  'design/ground': [
    { id: 'place', label: 'Place', icon: 'pin', at: 'design/ground/place', keywords: ['best spot', 'best position', 'heat map', 'setback', 'setbacks', 'boundary', 'distance', 'FFL', 'floor level', 'position', 'RL', 'over the boundary', 'outside the lot', 'rotation', 'turn the house', 'angle', 'orientation', 'centre on block', 'square to boundary', 'floor at ground level', 'align', 'drag the house', 'move house', 'pick a contour', 'split level', 'each level', 'floor at mid-ground', 'turn handle', 'rotate the house', 'how deep the floor digs', 'build up', 'balance the floor', 'place'], features: ['best-spot-search', 'best-spot-use', 'best-spot-heat-map', 'ground-floor-level', 'ground-under-house', 'boundary-distance-fields', 'boundary-over', 'placement-rotation', 'centre-on-block', 'square-to-boundary', 'floor-at-ground-level', 'tool-move', 'move-house-drag', 'move-house-takes-outdoor', 'move-clearances', 'place-levels-ground', 'place-pick-contour', 'first-floor-at-ground', 'place-floor-result', 'house-turn-handle', 'balance-cut-fill'] },
    { id: 'levelling', label: 'Cut and fill', icon: 'shovel', at: 'design/ground/levelling', keywords: ['earthworks', 'cut', 'fill', 'balance', 'batter', 'volume', 'slab', 'pad', 'excavation', 'm3', 'brush', 'grade', 'grading', 'level', 'cut to', 'fill to', 'bench', 'terrace', 'suggested retaining wall', 'retain the edges', 'retain the rest', 'remove these walls', 'no batters', 'pool dig', 'pool excavation', 'levelling', 'cut and fill', 'cut & fill'], features: ['earthworks-cut-batter', 'earthworks-fill-batter', 'earthworks-volumes', 'earthworks-boundary-warning', 'dem-results-flag', 'grade-brush', 'grade-level-pick', 'grade-areas', 'grade-wall-suggestions', 'balance-keep-net', 'implied-retaining-walls', 'edge-choice', 'cut-fill-works-tint', 'cut-fill-folds', 'earthworks-things', 'earthworks-verdict-cost', 'earthworks-pools-tanks', 'slab-dish-warning', 'landscape-volumes'] },
    { id: 'retaining', label: 'Retaining walls', icon: 'retain', at: 'design/ground/retaining', keywords: ['retaining', 'wall height', 'engineer', 'sleepers', 'block wall', 'hold back', 'uphill', 'downhill', 'levels', 'bench', 'section', 'earth side', 'earth behind', 'wall list', 'which wall', 'height tag', 'what it changes', 'retaining walls'], features: ['retaining-walls-total', 'walls-one-list', 'walls-add-by-typing', 'retaining-add-all', 'retaining-join', 'retaining-copy', 'retaining-wall-stats', 'retaining-new-wall', 'retaining-pick-side', 'retaining-side', 'retaining-height', 'retaining-exact-details', 'retaining-levels', 'retaining-bench', 'retaining-section', 'retaining-engineer-flag', 'retaining-list-named', 'retaining-height-tags', 'retaining-wall-consequence', 'retaining-offer-settings'] },
  ],
  'design/interior': [
    { id: 'furniture', label: 'Furniture', icon: 'furniture', at: 'design/interior/furniture', keywords: ['bed', 'sofa', 'table', 'kitchen', 'catalogue', 'fitout', 'find furniture', 'search furniture', 'drag and drop', 'custom box', 'pantry', 'linen cupboard', 'water tank', 'rainwater tank', 'swimming pool', 'corner sofa', 'in-ground pool', 'above-ground pool', 'pool excavation', 'tank pad', 'bury tank', 'furniture', 'kitchen run', 'island bench', 'breakfast bar', 'vanity', 'double vanity', 'shower screen', 'freestanding bath', 'laundry tub', 'slimline tank', 'hot water', 'heat pump', 'hot water system', 'air conditioner', 'split system', 'aircon', 'outdoor unit', 'alfresco', 'pergola', 'patio roof', 'verandah'], features: ['furniture-catalog', 'place-furniture', 'drag-furniture', 'furniture-turn', 'furniture-wall-distances', 'furniture-search', 'furniture-drag-from-list', 'furniture-custom-box', 'furniture-list', 'add-furniture-room', 'furniture-outdoor-fixtures', 'furniture-sits-in-ground', 'furniture-library-kitchen', 'furniture-library-bathroom', 'furniture-library-services', 'furniture-library-outdoor'] },
    { id: 'finishes', label: 'Finishes', icon: 'swatch', at: 'design/interior/finishes', keywords: ['finish', 'finishes', 'material', 'materials', 'texture', 'colour', 'color', 'paint', 'cladding', 'brick', 'render', 'rendered', 'weatherboard', 'roof colour', 'metal roof', 'roof sheeting', 'roof tiles', 'wall colour', 'inside colour', 'floor finish', 'timber floor', 'tiles', 'carpet', 'concrete floor', 'look', 'appearance', 'lower part', 'base course', 'brick base', 'two finishes', 'per wall finish', 'finishes'], features: ['finishes-walls', 'finishes-roof', 'finishes-inside', 'finishes-floors', 'finishes-3d-button', 'finishes-lower-walls', 'finishes-own-walls'] },
  ],
  'review/costs': [
    { id: 'estimate', label: 'Estimate', icon: 'costs', at: 'review/costs/estimate', keywords: ['cost', 'estimate', 'budget', 'total', 'per m2', 'square metre', 'owner-builder', 'builder', 'labour', 'contingency', 'csv', 'spreadsheet', 'range', 'finish', 'guide', 'basic', 'high end', 'incomplete', 'margin', 'subtotal', 'DA fee', 'council fees', 'long service levy', 'section 7.12', 'contributions', 'preliminaries', 'all in', 'house only', 'cross-check', 'custom built', 'not in the quantities', 'floor not a budget', 'no bathroom', 'no kitchen', 'change rates', 'edit rate', 'what it’s made of', 'bill of materials', 'materials list', 'bricks', 'how many bricks'], features: COSTS_ESTIMATE },
    { id: 'quotes', label: 'Quotes', icon: 'pencil', at: 'review/costs/quotes', keywords: ['quote', 'quotes', 'tradie', 'trades', 'price', 'compare', 'tender', 'add a quote', 'group quote'], features: COSTS_QUOTES },
  ],
  // The folds at the foot of Share › 3D print, by the names they had under Share › More.
  'share/3d-print': [
    { id: 'fine-tuning', label: '3D print fine tuning', icon: 'gear', at: 'share/3d-print/fine-tuning', keywords: ['fine tuning', 'thinnest wall', 'clearance', 'gap', 'key depth', 'base', 'nozzle', 'line width', 'settings'], features: ['print-fine-tuning', 'print-min-feature', 'print-clearance', 'print-key-depth', 'print-base'] },
    { id: 'print-instructions', label: 'How to print the parts', icon: 'print3d', at: 'share/3d-print/print-instructions', keywords: ['instructions', 'supports', 'assemble', 'slicer'], features: ['print-instructions'] },
  ],
}

/**
 * Folds in a tab's panel that ⌘K names for themselves, by `area/tab`: each is found by its own words
 * and opens its fold (its id is in TAB_FOLDS). Their features are the tab's features, as a part's are.
 */
export const TAB_FOLD_ENTRIES: Record<string, readonly Entry[]> = {
  'review/costs': [
    { id: 'materials', label: 'Materials', icon: 'layers', at: 'review/costs/materials', keywords: ['frame', 'timber', 'steel', 'cladding', 'brick veneer', 'weatherboard', 'fibre cement', 'double brick', 'masonry', 'Colorbond', 'tile', 'terracotta', 'double glazed', 'finish', 'specification', 'materials'], features: COSTS_MATERIALS },
    { id: 'cost-rates', label: 'Rates', icon: 'sliders', at: 'review/costs/cost-rates', keywords: ['rate', 'rates', 'price per m2', 'starting rate', 'reset', 'contingency', 'margin', 'allowance', 'fees', 'changed', 'show only changed', 'prices', 'starting price', 'brick price', 'labour price'], features: COSTS_RATES },
    { id: 'cost-about', label: 'About the estimate', icon: 'list', at: 'review/costs/cost-about', keywords: ['sources', 'how it works', 'GST', 'owner-builder permit', 'Fair Trading', 'not included'], features: COSTS_ABOUT },
  ],
}

/** The part of a combined tab a feature is in (or the fold, for one ⌘K names), as a fold id the tab opens at; undefined elsewhere. */
export function partOfFeature(featureId: string): string | undefined {
  // A fold is the closer place, so it is looked for first.
  for (const group of [TAB_FOLD_ENTRIES, TAB_PARTS]) for (const parts of Object.values(group)) for (const p of parts) if (p.features.includes(featureId)) return p.id
  return undefined
}

// ---------------------------------------------------------------------------
// The areas

export const AREAS: Area[] = [
  {
    id: 'site',
    label: 'Site',
    icon: 'site',
    keywords: ['block', 'survey', 'land', 'terrain', 'lot'],
    features: [],
    // Site opens on its plan: the 3D view is built only when it's asked for (the 2D/3D switch,
    // the Sun tab, a camera view), as it is the slowest thing the app draws.
    view: 'plan',
    rail: false,
    // Site opens on the block's facts (and the street side) rather than the 3D view's settings.
    defaultTab: 'block',
    tabs: [
      {
        id: 'block',
        label: 'Block',
        icon: 'block',
        // No canvas of its own: from another area it opens on Site's plan, and within Site it keeps the view you're on.
        subtitle: 'Its size, levels and fall.',
        keywords: ['site facts', 'area', 'perimeter', 'slope', 'fall', 'levels', 'RL range', 'aspect', 'size', 'sketch block', 'block size', 'street side', 'front', 'faces the street', 'low side'],
        features: ['site-area-perimeter', 'site-levels-fall', 'site-slope-aspect', 'sketch-block-notice', 'sketch-change-size', 'dem-block-notice', 'street-side-block', 'survey-layers-badge'],
      },
      {
        id: 'features',
        label: 'Existing features',
        icon: 'pin',
        // Drawings are lined up and features traced on the plan.
        view: 'plan',
        subtitle: 'What is already on the block.',
        shows: ['site-checks'],
        keywords: [
          'easement',
          'trees',
          'tree protection zone',
          'TPZ',
          'SRZ',
          'root zone',
          'arborist',
          'fences',
          'services',
          'sewer',
          'existing',
          'overlay',
          'driveway',
          'buildings',
          'shed',
          'PDF',
          'picture',
          'drawing',
          'line up',
          'trace',
          'council',
          // Its name before it said existing.
          'features',
        ],
        features: [
          'site-to-check',
          'site-tree-zones',
          'site-feature-inspector',
          'site-feature-list',
          'site-drawing-add',
          'site-drawing-line-up',
          'site-drawing-settings',
          'site-drawing-include',
          'site-drawing-found',
          'site-trace',
          'site-plan-toolbar',
          'site-features-plan',
          'site-features-3d',
          'site-extra-dxf',
          'site-trace-easement',
          'site-trace-off-block',
          'site-features-view',
        ],
      },
      {
        id: 'map',
        label: 'Map',
        icon: 'map',
        // The aerial photo shows under the plan once the block is placed.
        view: 'plan',
        subtitle: 'Your block on the NSW map, and what the planning maps say.',
        keywords: [
          'map',
          'aerial',
          'satellite',
          'photo',
          'address',
          'lot',
          'DP',
          'Lot and DP',
          'cadastre',
          'place',
          'locate',
          'zone',
          'zoning',
          'heritage',
          'bushfire',
          'bush fire',
          'BAL',
          'flood',
          'landslide',
          'planning certificate',
          'LEP map',
          'height of buildings',
          'floor space ratio',
          'MGA',
          'ground levels',
          'elevation',
          'LiDAR',
          'DEM',
          'no survey',
        ],
        features: ['map-find-lot', 'map-pick-lot', 'map-fit-survey', 'map-state-ground', 'map-nudge', 'map-aerial-plan', 'map-planning-layers', 'map-checks', 'map-include-file', 'map-remove', 'map-on-canvas', 'map-trouble', 'map-move-keys'],
      },
      {
        id: 'sun',
        label: 'Sun',
        icon: 'sun',
        view: '3d',
        subtitle: 'The sun and shadows, by place, day and time.',
        keywords: [
          'sun',
          'shadow',
          'shadows',
          'overshadowing',
          'solar',
          'sun study',
          'sunlight',
          'shade',
          'winter sun',
          '21 June',
          'solstice',
          'equinox',
          'shadow diagram',
          'location',
          'town',
          'latitude',
          'longitude',
          'true north',
          'MGA',
          'daylight saving',
          'AEST',
        ],
        features: ['sun-location', 'sun-true-north', 'sun-study-3d', 'sun-day-time', 'sun-play-day', 'sun-living-hours'],
      },
    ],
    more: {
      label: 'More',
      icon: 'sliders',
      // Mostly the survey file; the two view settings after it (SITE-5).
      subtitle: 'The survey file: its layers, any warnings, replacing it. Then two view settings.',
      items: [
        {
          id: 'survey-layers',
          label: 'Survey layers',
          icon: 'layers',
          group: 'Survey file',
          keywords: ['DXF', 'layer', 'roles', 'contours', 'boundary', 'mapping', 'trees', 'easements', 'fences', 'check the layers', 'what was found', 'read back', 'import summary', 'spot levels'],
          features: ['survey-layer-summary', 'survey-layer-role', 'site-feature-layer-roles', 'survey-read-back', 'contours-from-levels'],
        },
        // Listed only when the import gave warnings (MorePanel).
        {
          id: 'survey-warnings',
          label: 'Survey import warnings',
          icon: 'warn',
          group: 'Survey file',
          keywords: ['problems', 'import', 'DXF'],
          features: ['survey-warnings'],
        },
        {
          id: 'site-replace',
          label: 'Replace survey',
          icon: 'file',
          group: 'Survey file',
          keywords: ['new survey', 'DXF', 'import', 'add survey', 'survey arrived', 'put back', 'earlier survey', 'line up'],
          features: ['replace-survey', 'replace-survey-keep', 'review-replace-survey', 'add-survey-later', 'previous-survey-kept', 'replace-survey-top-undo'],
          action: 'replace-survey',
          run: 'offer',
        },
        // Survey coordinates are the site's, not the earthworks' (NU-23, FL-21): moved from Earthworks › More.
        {
          id: 'origin',
          label: 'Easting and northing of plan origin',
          icon: 'target',
          group: 'Survey file',
          keywords: ['coordinates', 'position', 'E', 'N', 'MGA', 'survey coordinates', 'plan origin'],
          features: ['placement-easting', 'placement-northing'],
        },
        {
          id: 'exaggeration',
          label: 'Vertical exaggeration',
          icon: 'sliders',
          group: 'View settings',
          keywords: ['stretch', 'height', 'scale', 'steeper', 'heights'],
          features: ['vertical-exaggeration'],
        },
        // Was "Top of view bearing" (SITE-6): the old words still find it.
        {
          id: 'bearing',
          label: 'Which way is up',
          icon: 'north',
          group: 'View settings',
          keywords: ['north', 'orientation', 'rotate view', 'compass', 'bearing', 'top of view', 'top of view bearing'],
          features: ['top-of-view-bearing'],
        },
      ],
    },
  },
  {
    id: 'design',
    label: 'Design',
    icon: 'design',
    keywords: ['house', 'plan', 'draw', 'floor plan'],
    features: [],
    view: 'plan',
    rail: true,
    defaultTab: 'plan',
    tabs: [
      {
        id: 'plan',
        label: 'Plan',
        icon: 'plan',
        view: 'plan',
        noPanel: true,
        keywords: ['draw', 'floor plan', 'walls', 'canvas', 'edit', 'select', 'drag', 'snap', 'zoom', 'pan', 'where I left off', 'remember view'],
        features: [
          'landscape-card',
          'plan-pan',
          'plan-look-only-drag',
          'plan-wheel-zoom',
          'plan-view-remembered',
          'click-select',
          'drag-wall',
          'drag-wall-end-handles',
          'walls-on-one-another', 'earth-side-from-house',
          'drag-opening',
          'drag-room-label',
          'drag-stair',
          'drag-area-corners',
          'drag-roof-corners',
          'roof-gable-hip-markers',
          'roof-skillion-low-marker',
          'draw-walls',
          'place-opening',
          'place-room',
          'rooms-from-walls',
          'click-room-floor',
          'plan-holds-still',
          'draw-area',
          'draw-roof',
          'place-stair',
          'double-click-finish',
          'snapping',
          'draw-drag-hint',
          'wall-draw-by-face',
          'drag-to-draw',
          'opening-gaps',
          'room-inside-size',
          'measure-face-snap',
          'plan-dimension-labels',
          'plan-room-area-labels',
          'plan-symbols',
          'site-underlay',
          'ghost-level-below',
          'site-layer-other-levels',
          'corner-offsets',
          'drag-esc-cancel',
        ],
      },
      {
        id: 'floors',
        label: 'Levels',
        icon: 'floors',
        subtitle: 'The levels of the house, their floor heights and how each is built.',
        shows: ['ffl'],
        keywords: [
          'level',
          'levels',
          'floors',
          'storey',
          'floor level',
          'FFL',
          'first floor',
          'upstairs',
          'ceiling',
          'add level',
          'height',
          'floor type',
          'slab on ground',
          'bearers and joists',
          'piers',
          'waffle pod',
          'suspended slab',
          'foundation',
          'framed floor',
          'split level',
          'add level below',
          'level beside',
          'floor RL',
          'step',
          'ceiling lines up',
          'under the floor',
          'depth dug under a slab',
          'slab depth',
          'gap under the floor',
          'level area past slab edges',
        ],
        features: ['level-switch', 'level-name', 'level-elevation', 'level-ceiling-height', 'add-level-above', 'add-level-below', 'add-level-beside', 'delete-level', 'floor-type-level', 'level-ceiling-lines-up', 'level-height-warnings', 'piers-cut-warning', 'floor-framing-show', 'earthworks-under-floor', 'earthworks-slab-bed', 'earthworks-subfloor-gap', 'earthworks-margin'],
      },
      {
        // Earthworks folded into Design (R1): Place, the levelling (was Earthworks' Ground tab) and the
        // retaining walls (was Earthworks' Walls tab) are one tab, a part at a time (src/shell/tabs/GroundTab.tsx).
        id: 'ground',
        label: 'Ground',
        icon: 'shovel',
        view: 'plan',
        subtitle: 'Where the house sits, the cut and fill, and the walls that hold the ground.',
        shows: ['ffl', 'cut-fill', 'warnings', 'retaining'],
        keywords: ['earthworks', 'ground', 'site works', 'cut and fill', 'dig', 'excavation', 'retaining', 'where the house sits', 'best spot'],
        features: ['best-spot-search', 'best-spot-use', 'best-spot-heat-map', 'earthworks-tool-rail', 'ground-floor-level', 'ground-under-house', 'boundary-distance-fields', 'boundary-over', 'placement-rotation', 'centre-on-block', 'square-to-boundary', 'floor-at-ground-level', 'tool-move', 'move-house-drag', 'move-clearances', 'place-levels-ground', 'place-pick-contour', 'first-floor-at-ground', 'place-floor-result', 'house-turn-handle', 'balance-cut-fill', 'earthworks-cut-batter', 'earthworks-fill-batter', 'earthworks-volumes', 'earthworks-boundary-warning', 'dem-results-flag', 'grade-brush', 'grade-level-pick', 'grade-areas', 'grade-wall-suggestions', 'balance-keep-net', 'implied-retaining-walls', 'edge-choice', 'cut-fill-works-tint', 'cut-fill-folds', 'earthworks-things', 'earthworks-verdict-cost', 'earthworks-pools-tanks', 'slab-dish-warning', 'landscape-volumes', 'retaining-walls-total', 'walls-one-list', 'walls-add-by-typing', 'retaining-add-all', 'retaining-join', 'retaining-copy', 'retaining-wall-stats', 'retaining-new-wall', 'retaining-pick-side', 'retaining-side', 'retaining-height', 'retaining-exact-details', 'retaining-levels', 'retaining-bench', 'retaining-section', 'retaining-engineer-flag', 'retaining-list-named', 'retaining-height-tags', 'retaining-wall-consequence', 'retaining-offer-settings', 'move-house-takes-outdoor'],
      },
      {
        id: 'driveway',
        label: 'Driveway',
        icon: 'drive',
        view: 'plan',
        subtitle: 'Its levels, how steep it is, and whether a car gets in from the street.',
        keywords: [
          'grade',
          'slope',
          'car',
          'garage',
          'gradient',
          'cross-fall',
          'levels',
          'kerb',
          'street',
          'RL',
          'slab',
          '1 in 4',
          'driveway grade',
          'crossing',
          'crossover',
          'vehicle crossing',
          'footpath',
          'verge',
          'gutter',
          'kerb level',
          'layback',
          'scrape',
          'scraping',
          'ground clearance',
          'bottom out',
          'transition',
          'change of grade',
          'long section',
          'profile',
          'turning',
          'turn in',
          'swept path',
          'B85',
          'B99',
          'AS 2890',
          'AS/NZS 2890.1',
          'concrete slab',
          'make it a driveway',
          'direction',
          'arrow',
          'swap ends',
          'turn it',
          'garage end',
          'street end',
          'tilt',
          'hump',
          'dip',
          'summit',
          'sag',
          'kerb ramp',
          'street side',
          'battle-axe',
          'access handle',
        ],
        features: [
          'driveway-grade',
          'driveway-average-grade',
          'driveway-cross-fall',
          'driveway-verdict',
          'driveway-levels',
          'driveway-design-grade',
          'driveway-kerb-level',
          'driveway-long-section',
          'driveway-crossing-checks',
          'driveway-swept-path',
          'driveway-swept-car',
          'driveway-from-slab',
          'driveway-spot-on-line',
          'driveway-direction',
          'driveway-cross-fall-check',
          'street-side-inline',
          'driveway-street-past',
        ],
      },
      {
        id: 'roofs',
        label: 'Roofs',
        icon: 'roof',
        subtitle: 'New roofs, and the roofs on the plan.',
        keywords: ['pitch', 'hip', 'gable', 'skillion', 'eaves', 'overhang', 'dutch gable', 'gablet', 'dormer', 'fall', 'lower roof', 'roof the house'],
        features: ['new-roof-type', 'new-roof-pitch', 'new-roof-overhang', 'roofs-on-plan', 'roofs-building-height', 'roof-follows-walls', 'roof-dutch-gable', 'roof-dormers', 'roof-under-upper-floor', 'roof-the-house-again', 'new-roof-fall'],
      },
      {
        // Furniture and Finishes, one tab (R1), a part at a time.
        id: 'interior',
        label: 'Interior',
        icon: 'furniture',
        subtitle: 'Furniture, and how the house looks: cladding, roof, colours and floors.',
        keywords: ['interior', 'inside', 'fitout', 'look', 'appearance'],
        features: ['furniture-catalog', 'place-furniture', 'drag-furniture', 'furniture-turn', 'furniture-wall-distances', 'furniture-search', 'furniture-drag-from-list', 'furniture-custom-box', 'furniture-list', 'add-furniture-room', 'furniture-outdoor-fixtures', 'furniture-sits-in-ground', 'furniture-library-kitchen', 'furniture-library-bathroom', 'furniture-library-services', 'furniture-library-outdoor', 'finishes-walls', 'finishes-roof', 'finishes-inside', 'finishes-floors', 'finishes-3d-button', 'finishes-lower-walls', 'finishes-own-walls'],
      },
      {
        id: 'sections',
        label: 'Sections',
        icon: 'section',
        view: 'plan',
        subtitle: 'Sections through the house and the slope, and the four elevations.',
        keywords: [
          'section',
          'sections',
          'cross section',
          'cut through',
          'A-A',
          'elevation',
          'elevations',
          'north elevation',
          'east elevation',
          'south elevation',
          'west elevation',
          'facade',
          'side view',
          'profile',
          'height',
          'building height',
          'natural ground',
          'finished ground',
          'ground line',
          'slope',
          'council drawings',
          'stairs in section',
        ],
        features: ['sections-tab', 'section-drawing', 'section-flip-delete', 'elevations', 'elevation-height', 'sections-large', 'section-marks-plan', 'section-stairs', 'opening-kinds-elevation'],
      },
      {
        id: 'options',
        label: 'Versions',
        icon: 'layers',
        subtitle: 'Named versions of the design on the same survey, side by side.',
        keywords: ['option', 'options', 'version', 'variant', 'compare', 'alternative', 'scenario', 'slab vs piers', 'copy', 'duplicate design', 'try something', 'split level', 'what if', 'side by side', 'differences only', 'building height', 'storeys', 'levels'],
        features: ['options-list', 'options-open', 'options-copy', 'options-rename', 'options-delete', 'options-compare', 'options-undo-separate'],
      },
    ],
    more: {
      label: 'More',
      icon: 'sliders',
      subtitle: 'The house plan’s own file and tools you rarely need.',
      items: [
        {
          // Made-up starter plans to put on the block (src/starters).
          heading: 'Start a plan',
          id: 'starter-houses',
          label: 'Start from a house',
          icon: 'plan',
          keywords: ['starter', 'starter house', 'starter plan', 'template', 'templates', 'sample plan', 'floor plan ideas', 'house designs', 'ready made', 'pick a plan', 'two bedroom', 'three bedroom', 'four bedroom', 'granny flat', 'studio', 'narrow block', 'two storey', 'split level'],
          features: ['starter-houses', 'starter-houses-replace-or-beside', 'starter-split-downslope'],
        },
        {
          // A builder's plan PDF read to its outline and put on the block (src/fitplan).
          id: 'fit-plan',
          label: 'Fit a builder’s plan',
          icon: 'plan',
          keywords: ['builder', 'builders plan', 'project home', 'display home', 'house design', 'floor plan pdf', 'brochure', 'will it fit', 'fit a plan', 'fit my block', 'siting report', 'site a house', 'pdf outline', 'trace outline', 'mirror plan', 'flip plan', 'best spot'],
          features: ['fit-builders-plan', 'fit-plan-outline', 'fit-plan-flip-turn', 'fit-plan-best-spot', 'fit-plan-siting-report'],
        },
        {
          // Tracing itself lives with Site › Existing features › Drawings (CB-27); this row points there.
          id: 'trace-plan',
          label: 'Trace a plan picture',
          icon: 'layers',
          keywords: ['trace', 'trace a plan', 'tracing', 'background', 'background image', 'blueprint', 'underlay', 'floor plan picture', 'photo of a plan', 'scan', 'pdf plan', 'existing plan'],
          features: ['design-trace-plan'],
        },
        {
          id: 'plan-file',
          label: 'House plan file',
          icon: 'file',
          keywords: ['export', 'import', 'import plan', 'replace plan', 'new plan', 'json', 'save', 'backup'],
          features: ['plan-autosave', 'plan-import', 'review-import-plan'],
        },
        {
          // Was its own tab (R1): the list view of the rooms; the plan and its inspector edit them.
          heading: 'Lists',
          id: 'rooms',
          label: 'Room sizes & floor area',
          icon: 'list',
          keywords: ['rooms & areas', 'room sizes', 'schedule', 'm2', 'square metres', 'floor area', 'size', 'outdoor', 'deck', 'patio', 'find a room', 'zoom to room'],
          features: ['room-area-schedule', 'gross-floor-area', 'outdoor-area-sizes'],
        },
        {
          id: 'walls',
          label: 'Walls, doors, windows & stairs',
          icon: 'wall',
          keywords: ['walls & doors', 'wall list', 'door list', 'window list', 'stairs list', 'schedule', 'keyboard', 'without a mouse', 'no mouse', 'type a length', 'add wall', 'add door', 'add window', 'accessible', 'screen reader', 'pick a wall', 'find a door'],
          features: ['wall-list', 'opening-list', 'stair-list', 'add-wall-typed', 'add-opening-typed'],
        },
          {
          heading: 'Tools',
          id: 'flip-plan',
          label: 'Flip the plan',
          icon: 'rotate',
          keywords: ['mirror', 'flip', 'mirror image', 'reverse plan', 'handed', 'left to right', 'swap sides', 'garage on the other side', 'flip house'],
          features: ['flip-plan'],
        },
      ],
    },
  },
  {
    // Is it allowed, and what will it cost (R1): Approvals' checks, BASIX and stormwater with the
    // Costs tabs, in one area. Old links redirect (src/nav/route.ts MOVED).
    id: 'review',
    label: 'Review',
    icon: 'check',
    keywords: ['approval', 'council', 'certifier', 'lodge', 'DA', 'CDC', 'compliance', 'permit', 'cost', 'estimate', 'budget', 'price', 'quote', 'owner-builder', 'materials', 'rates', 'how much', 'money', 'review'],
    features: ['cost-strip'],
    view: 'plan',
    rail: false,
    defaultTab: 'checks',
    tabs: [
      {
        id: 'checks',
        label: 'Checks',
        icon: 'check',
        subtitle: 'The design against the planning rules, as you draw.',
        shows: ['checks'],
        keywords: ['compliance', 'CDC', 'DA', 'Housing Code', 'LEP', 'DCP', 'setback', 'height limit', 'floor space ratio', 'landscaped', 'site coverage', 'council', 'rules', 'tree protection', 'TPZ', 'battle-axe', 'Wollongong', 'council switch', 'lga', 'local government area', 'NSW only', 'Shellharbour', 'Kiama', 'Blue Mountains', 'Central Coast', 'Lake Macquarie', 'my council', 'outside the lot', 'over the boundary', 'not drawn yet', 'zone', 'heritage', 'flood', 'bushfire', 'overshadowing', 'solar access', 'driveway crossing', 'kerb', 'scrape', 'B85', 'B99', 'to fix', 'to confirm', 'verdict', 'approval route', 'pins', 'show on plan', 'go to fix', 'remove tree', 'plan to remove', 'wall spacing', 'walls 2 m apart', 'CDC vs DA', 'minimum lot size', 'subdivision', 'dual occupancy', 'prohibited zone', 'warnings', 'problems', 'what’s wrong'],
        features: ['compliance-checks', 'checks-pathway', 'council-switches', 'checks-sources', 'lot-facts', 'tree-protection-checks', 'mark-tree-removal', 'checks-not-drawn-yet', 'checks-lot-inside', 'checks-cdc-land', 'sun-checks', 'checks-plan-pins', 'checks-go-to-fix', 'check-go-to-fix-picks', 'checks-route-differences', 'checks-wall-spacing', 'checks-lep-controls'],
      },
      {
        // Estimate, Quotes, Rates and About the estimate in one tab (TAB_PARTS and TAB_FOLDS above); the Materials tab went into Estimate's Materials fold.
        id: 'costs',
        label: 'Costs',
        icon: 'costs',
        report: true,
        subtitle: 'What the design would cost to build, and the prices people have given you.',
        shows: ['cost'],
        keywords: ['cost', 'estimate', 'budget', 'total', 'per m2', 'square metre', 'owner-builder', 'builder', 'labour', 'contingency', 'csv', 'spreadsheet', 'range', 'finish', 'guide', 'basic', 'high end', 'incomplete', 'margin', 'subtotal', 'DA fee', 'council fees', 'long service levy', 'section 7.12', 'contributions', 'preliminaries', 'all in', 'house only', 'cross-check', 'custom built', 'not in the quantities', 'floor not a budget', 'no bathroom', 'no kitchen', 'change rates', 'edit rate', 'what it’s made of', 'bill of materials', 'materials list', 'bricks', 'how many bricks', 'costs', 'how much', 'money', 'materials', 'quotes', 'quote', 'rates'],
        features: [...COSTS_ESTIMATE, ...COSTS_MATERIALS, ...COSTS_RATES, ...COSTS_ABOUT, ...COSTS_QUOTES],
      },
      {
        id: 'basix',
        label: 'BASIX',
        icon: 'leaf',
        subtitle: 'What the BASIX tool will ask for, gathered from the plan.',
        keywords: ['basix', 'energy', 'glazing', 'windows', 'window area', 'insulation', 'hot water', 'sustainability', 'thermal', 'orientation', 'north', 'heating', 'cooling', 'lighting', 'pool', 'water target', 'NatHERS', 'certificate', 'csv', 'glass door', 'glazed door', 'sliding door glazing'],
        features: ['basix-checklist', 'basix-from-plan', 'basix-answers', 'basix-csv', 'basix-links', 'glass-door-glazing'],
      },
      {
        id: 'stormwater',
        label: 'Stormwater',
        icon: 'drop',
        subtitle: 'Roof water: the tank, then the street or the low corner.',
        keywords: ['stormwater', 'drainage', 'downpipe', 'tank', 'rainwater', 'OSD', 'detention', 'runoff', 'catchment', 'roof area', 'gravity', 'easement', 'pump', 'low point', 'kerb', 'concept', 'council stormwater rules', 'pipe size', 'absorption trench', 'DCP'],
        features: ['stormwater-catchment', 'stormwater-tank', 'stormwater-fall', 'stormwater-plan-path', 'stormwater-sources', 'stormwater-council-rules', 'tank-volume-offer'],
      },
    ],
    more: {
      label: 'More',
      icon: 'sliders',
      subtitle: '',
      // Rates and About the estimate are folds at the foot of Costs › Estimate now.
      items: [
      ],
    },
  },
  {
    id: 'share',
    label: 'Share',
    icon: 'share',
    keywords: ['export', 'print', 'send', 'builder', 'council'],
    features: ['mode-print-share'],
    view: 'plan',
    rail: false,
    defaultTab: 'plans',
    tabs: [
      {
        id: 'plans',
        label: 'Plans (PDF)',
        icon: 'file',
        subtitle: 'Plans for your builder, with the pages you pick. For council, the DA pack is the next tab.',
        keywords: [
          'pdf',
          'print',
          'sheets',
          'drawings',
          'site plan',
          'floor plan',
          'roof plan',
          'paper',
          'A3',
          'A4',
          'pages',
          'shadow diagram',
          'sections',
          'elevations',
          '1:100',
          'scale',
          '1:50',
          '1:200',
          'DA',
          'cut and fill plan',
          'stormwater plan',
        ],
        features: [
          'download-pdf',
          'pdf-paper',
          'pdf-pages',
          'pdf-scale',
          'pdf-section-from-strip',
          'furniture-pdf',
          'sketch-pdf',
          'pdf-aerial',
          'finished-contours-pdf',
          'site-features-pdf',
          'share-from-phone',
          'setback-dimensions-pdf',
          'shadow-diagram-pdf',
          'sections-pdf',
        ],
      },
      {
        id: 'da-pack',
        label: 'DA pack',
        icon: 'file',
        subtitle: 'A pack for council, to start a development application with.',
        keywords: ['DA', 'DA pack', 'development application', 'lodgement', 'lodge', 'title block', 'revision', 'cover sheet', 'checklist', 'town planner', 'SEE', 'statement of environmental effects', 'planning controls'],
        features: ['da-pack-pdf', 'da-pack-title-block', 'da-pack-checklist', 'da-pack-revision', 'da-pack-details', 'da-pack-checks', 'da-pack-stormwater-rules'],
      },
      {
        id: 'export',
        label: 'Export',
        icon: 'download',
        subtitle: 'The door and window schedule, a DXF for your surveyor, the 3D model and pictures.',
        keywords: ['dxf', 'cad', 'autocad', 'export', 'png', 'image', 'screenshot', 'picture', 'schedule', 'doors', 'windows', 'door and window schedule', 'csv', 'spreadsheet', 'surveyor', 'engineer', '3d model', 'model export', 'obj', 'gltf', 'glb'],
        features: ['download-dxf', 'download-plan-png', 'download-3d-png', 'door-window-schedule', 'download-schedule-csv', 'download-3d-model-glb', 'download-3d-model-obj', 'model-export-ground', 'model-export-furniture'],
      },
      {
        id: 'send',
        // Was "Send" (SHARE-10): the comments people send back are listed here too.
        label: 'Send and comments',
        icon: 'send',
        subtitle: 'A view-only link, or one file with the survey and the plan.',
        offlineSubtitle: 'One file with the survey and the plan. View-only links need the online version.',
        keywords: ['send', 'share', 'project file', 'email', 'builder', 'architect', 'link', 'view-only link', 'share link', 'read only', 'show people', 'family', 'turn off link', 'revoke', 'expire', 'expiry', 'extend link', 'how long', 'comment', 'comments', 'feedback', 'notes from', 'review', 'markup', 'resolve'],
        features: [
          'share-link-make',
          'share-link-length',
          'share-link-list',
          'share-link-extend',
          'share-link-off',
          'share-link-trouble',
          'share-link-view',
          'share-link-comments-setting',
          'share-link-comment-add',
          'share-link-comment-whole-floor',
          'share-link-comments-list',
          'share-link-comments-badge',
          'download-project-file',
          'site-features-project-file',
          'cost-project-file',
        ],
      },
      {
        id: '3d-print',
        label: '3D print',
        icon: 'print3d',
        canvas: 'print',
        subtitle: 'A model of the house on the block.',
        keywords: ['3mf', 'stl', 'zip', 'printer', 'model', 'scale', 'slicer', 'bed', '1:50', '1:75', '1:100', 'terrain', 'hollow', 'plastic', 'around the house', 'margin', 'tiles'],
        features: [
          'download-stls',
          'print-terrain-crop',
          'print-hollow',
          'print-turned',
          'print-part-hover',
          'print-scale-hint',
          'print-scale',
          'print-scale-1-50',
          'print-bed-width',
          'print-bed-depth',
          'print-tiles',
          'furniture-3d-print',
          'site-features-3d-print',
          'print-status',
          'print-parts-list',
          'print-plastic-volume',
          'print-too-big-warning',
          'print-notes',
          'download-3mf',
          'print-preview-orbit',
          'print-assembled-apart',
          'print-colour-key',
          'print-readout',
          'print-fine-tuning',
          'print-min-feature',
          'print-clearance',
          'print-key-depth',
          'print-base',
          'print-instructions',
        ],
      },
    ],
    // Share has no More (SHARE-9): its two print items are folds at the foot of the 3D print tab.
    more: { label: 'More', icon: 'sliders', subtitle: '', items: [] },
  },
]

// ---------------------------------------------------------------------------
// Always there, in every area

/** Feature ids for each tool on the rail, with its options for new items. */
const TOOL_FEATURES: Partial<Record<Tool, string[]>> = {
  select: ['tool-select'],
  wall: ['tool-wall', 'new-wall-thickness', 'new-wall-kind', 'new-tool-settings-kept', 'new-wall-preset'],
  retaining: ['tool-retaining', 'new-retaining-type', 'tool-card-compact'],
  door: ['tool-door', 'new-opening-width', 'new-opening-height', 'new-opening-kind'],
  window: ['tool-window', 'new-window-sill'],
  opening: ['tool-opening'],
  garage: ['tool-garage', 'new-garage-door-size', 'garage-door-symbol', 'garage-door-3d'],
  room: ['tool-room', 'new-room-type'],
  area: ['tool-area', 'new-area-kind'],
  roof: ['tool-roof', 'new-roof-mode'],
  stair: ['tool-stair', 'new-stair-width', 'new-stair-shape', 'new-stair-turn'],
  furniture: ['tool-furniture', 'furniture-touch-drag'],
  measure: ['tool-measure', 'measure-keep', 'measure-chain', 'phone-view-measure'],
  note: ['tool-note', 'note-edit-delete'],
  sketch: ['tool-sketch', 'sketch-turn-into', 'sketch-snap', 'sketch-layer-key', 'sketch-clear', 'sketch-shared-hidden'],
  path: ['tool-path'],
  steps: ['tool-steps'],
  bed: ['tool-bed'],
  fence: ['tool-fence'],
}

const TOOL_WORDS: Partial<Record<Tool, string[]>> = {
  select: ['pointer', 'pick', 'choose'],
  wall: ['draw walls', 'thickness', 'external', 'internal', 'wall presets', 'wall preset', 'custom', 'brick', 'stud', 'veneer', 'masonry'],
  retaining: ['retaining wall', 'hold back', 'sleepers', 'block wall', 'earth', 'yard', 'landscaping'],
  door: ['entry', 'swing', 'sliding door', 'bifold', 'french doors', 'double door', 'glass door', 'glazed door', 'pocket door', 'pocket', 'cavity slider', 'cavity sliding door', 'stacker', 'hinged door'],
  window: ['glazing', 'sill', 'awning', 'sliding window', 'double-hung', 'fixed'],
  opening: ['opening', 'wall opening', 'gap', 'archway', 'no door', 'carport', 'doorway'],
  garage: ['garage door', 'roller door', 'panel lift', 'sectional door', 'tilt door', 'overhead door', 'car', 'garage'],
  room: ['name a room', 'label', 'room type', 'bedroom', 'bathroom', 'kitchen', 'laundry', 'ensuite'],
  area: ['slab', 'driveway', 'deck', 'garden', 'patio', 'outdoor', 'lawn', 'yard', 'landscaping'],
  roof: ['pitch', 'hip', 'gable', 'roof one building', 'draw a roof outline', 'roof this building', 'draw roof outline', 'roof the house', 'roof the whole house', 'outline'],
  stair: ['stairs', 'steps', 'risers', 'L- and U-shaped stairs', 'L-shaped stair', 'U-shaped stair', 'landing', 'turn', 'quarter', 'half', 'stair shape'],
  furniture: ['bed', 'sofa', 'table'],
  measure: ['measure', 'ruler', 'distance', 'slope', 'height', 'fall', 'how far', 'length'],
  note: ['note', 'label', 'text', 'comment', 'annotate'],
  sketch: ['sketch', 'construction line', 'guide', 'guide line', 'arc', 'curve', 'circle', 'setout', 'kept measurement', 'dimension', 'clear sketch'],
  path: ['path', 'paving', 'pavers', 'walkway', 'footpath', 'gravel', 'stepping stones', 'landscaping', 'yard'],
  steps: ['outdoor steps', 'garden steps', 'landscape steps', 'risers', 'going', 'landing', 'landscaping', 'yard'],
  bed: ['garden bed', 'raised bed', 'planter', 'sleepers', 'soil', 'landscaping', 'yard'],
  fence: ['fence', 'boundary fence', 'colorbond', 'paling', 'pool fence', 'pool barrier', 'dividing fence', 'landscaping', 'yard'],
}

/**
 * The single-letter tool keys, from the list the keyboard help shows, so the Tool keys hint
 * can't leave one out (LD-22): "V select", "X section line", "B grading brush".
 */
const TOOL_KEYS = SHORTCUTS.find(g => g.title === 'Tools')!
  .rows.filter(r => r.keys.length === 1 && /^[A-Z]$/.test(r.keys[0]))
  .map(r => ({ key: r.keys[0], what: r.what.split(':')[0].toLowerCase() }))

export const HOMES: Home[] = [
  {
    id: 'top-bar',
    label: 'Top bar',
    features: [],
    items: [
      { id: 'view-plan', label: 'Show in 2D (the plan)', icon: 'plan', keywords: ['floor plan', 'plan view', 'top view', 'show the plan', 'canvas'], features: ['mode-floor-plan'], action: 'view-plan', run: 'now' },
      { id: 'view-3d', label: 'Show in 3D', icon: 'cube', keywords: ['3D site', 'model', 'canvas'], features: ['mode-3d-site'], action: 'view-3d', run: 'now' },
      {
        id: 'undo',
        label: 'Undo',
        icon: 'undo',
        keywords: ['back', 'revert', 'history', 'take back', 'last change', 'undo example'],
        features: ['undo-button', 'undo-after-reload', 'cost-undo', 'undo-one-order', 'undo-names-step', 'open-top-undo'],
        action: 'undo',
        run: 'now',
        shortcut: 'mod+Z',
      },
      { id: 'redo', label: 'Redo', icon: 'redo', keywords: ['again'], features: ['redo-button'], action: 'redo', run: 'now', shortcut: 'mod+shift+Z' },
      {
        id: 'check-everything',
        label: 'Check everything',
        icon: 'steps',
        keywords: ['to do', 'todo', 'steps', 'step by step', 'what’s left', 'whats left', 'checklist', 'progress', 'next step', 'finished', 'done', 'missing', 'warnings', 'problems', 'what’s wrong'],
        features: ['check-everything'],
        action: 'check-everything',
        run: 'now',
      },
      { id: 'search', label: 'Search', icon: 'search', keywords: ['find', 'command'], features: ['command-search', 'search-project-names', 'search-not-here'], shortcut: 'mod+K', hint: 'Search is open now. ⌘K or Ctrl+K opens it from anywhere.' },
      {
        id: 'sync-chip',
        label: 'Cloud sync status',
        icon: 'cloud',
        keywords: ['saved', 'saving', 'offline', 'sync now', 'synced', 'not saved', 'two devices', 'conflict', 'from another device'],
        features: ['cloud-sync', 'cloud-sync-chip', 'cloud-conflict-copies'],
        hint: 'While you’re signed in, the chip at the top right says Saved, Saving… or Offline. Tap it for what happened, and Sync now.',
      },
      {
        // src/offline: the app opens and works with no connection once it has been opened here.
        id: 'offline-chip',
        label: 'Working offline',
        icon: 'cloudOff',
        keywords: ['offline', 'no internet', 'no connection', 'no signal', 'no wifi', 'without internet', 'on site', 'airplane mode', 'flight mode', 'app', 'new version', 'update', 'reload'],
        features: ['offline-app', 'offline-indicator', 'offline-update-notice', 'needs-connection'],
        hint: 'Once you’ve opened Contour & Gable here, it opens and works with no connection: drawing, checks, costs, 3D, the PDF and saving on this device. The top bar says Offline meanwhile; sign-in, cloud saves, share links, comments and the NSW map wait for the connection.',
      },
      {
        id: 'undo-toast',
        label: 'Undo a replaced survey or plan',
        icon: 'undo',
        keywords: ['put back', 'oops', 'review', 'undo import', 'undo new plan', 'undo delete'],
        features: ['undo-toast', 'review-sheet', 'file-error-stays'],
        hint: 'Replace survey, Import plan, Start the plan again, Open and deleting a project each show what will change first. Afterwards a note at the bottom offers Undo for a few seconds.',
      },
    ],
  },
  {
    id: 'project-menu',
    label: 'Project menu',
    icon: 'file',
    features: [],
    items: [
      // Projects
      { id: 'all-projects', label: 'All projects…', icon: 'list', keywords: ['projects', 'open', 'switch project', 'home'], features: ['projects-home'], action: 'projects', run: 'now' },
      { id: 'new-project', label: 'New project…', icon: 'plus', keywords: ['another house', 'another block', 'start another', 'new survey', 'name a project', 'project name'], features: ['project-new', 'project-name-start'], action: 'new-project', run: 'now' },
      {
        // Always a new project, beside the others (src/example).
        id: 'open-example',
        label: 'Open an example',
        icon: 'cube',
        keywords: ['example', 'sample', 'demo', 'try it out', 'finished house', 'show me', 'split level', 'tutorial'],
        features: ['example-project'],
        action: 'open-example',
        run: 'now',
      },
      // This project
      { id: 'project-name', label: 'Project name', icon: 'pencil', keywords: ['title', 'rename'], features: ['project-name'] },
      // The survey's file name, with Replace… beside it (the review keeps the plan).
      { id: 'survey-file', label: 'Survey file name', icon: 'file', keywords: ['DXF', 'survey', 'replace survey', 'new survey'], features: ['survey-file-name'] },
      {
        // "Saved in this browser · 2:14 pm", while not signed in (src/cloud/LocalSave.tsx); signed in, the cloud item says it.
        id: 'save-state',
        label: 'Where it’s saved',
        icon: 'check',
        keywords: ['saved', 'save', 'autosave', 'last saved', 'this browser', 'this device', 'lost work', 'backup', 'storage', 'two tabs', 'another tab', 'other window'],
        features: ['save-state', 'storage-persist', 'other-tab-notice'],
      },
      {
        // Shown as "Sign in to save to the cloud…" or "Cloud saves" with the account's name (src/cloud).
        id: 'cloud',
        label: 'Sign in and cloud saves',
        icon: 'cloud',
        keywords: ['sign in', 'log in', 'account', 'passkey', 'Face ID', 'Touch ID', 'Windows Hello', 'cloud', 'sync', 'other devices', 'backup', 'recovery code', 'sign out', 'log out', 'delete account', 'close account', 'storage', 'space', 'email', 'email code', 'sign-in code', 'one-time code', 'lost passkey', 'new device', 'change email', 'remove email'],
        features: ['cloud-sign-in', 'cloud-email-sign-in', 'cloud-create-account', 'cloud-recovery-code', 'cloud-add-passkey', 'cloud-email-address', 'cloud-sign-out', 'cloud-delete-account', 'cloud-space', 'create-account-terms-line'],
        action: 'cloud',
        run: 'now',
      },
      // Files
      // The one backup in the menu: the line above says where it's saved, and this keeps a copy.
      { id: 'save-project', label: 'Download a backup (project file)', icon: 'download', keywords: ['download', 'backup', 'keep a copy', 'save project file', 'export project'], features: [], action: 'save-project', run: 'offer', at: 'share/send' },
      {
        // One Open (SHARE-6): a project file, a survey or a house plan; Share › Send and comments has none of its own.
        id: 'open-file',
        label: 'Open a file…',
        icon: 'file',
        keywords: ['open project file', 'open a project file', 'open', 'load', 'import', 'shared', 'json', 'from builder', 'survey', 'DXF', 'LandXML', 'xml', 'CSV', 'spot levels', 'points', 'survey file', 'DWG', 'total station', 'plan', 'import plan', 'add survey'],
        features: ['project-file-as-new', 'open-any-file', 'review-open-project', 'plan-without-survey', 'open-project-file'],
        action: 'open-file',
        run: 'menu',
      },
      // About (the phone puts Help above it)
      // The pages about the app (src/legal): they open on their own, with or without a project.
      { id: 'about', label: 'About, privacy and terms', icon: 'file', keywords: ['about Contour & Gable', 'about us', 'who makes this', 'contact', 'email', 'hello', 'help', 'feedback', 'support', 'who is this for'], features: ['about-page'], action: 'about', run: 'now' },
      // Privacy and Terms fold into the About row (SHARE-5): the About page links both.
      { id: 'privacy', label: 'Privacy policy', icon: 'file', keywords: ['privacy', 'data', 'my data', 'cookies', 'tracking', 'analytics', 'what do you keep', 'delete my data', 'personal information', 'APP', 'privacy act'], features: ['privacy-page'], action: 'privacy', run: 'now' },
      { id: 'terms', label: 'Terms of use', icon: 'file', keywords: ['terms', 'terms and conditions', 'conditions', 'legal', 'liability', 'acceptable use', 'storage limit', 'agreement'], features: ['terms-page'], action: 'terms', run: 'now' },
      {
        id: 'accuracy',
        label: 'How accurate is this?',
        icon: 'check',
        keywords: ['accuracy', 'accurate', 'estimates', 'disclaimer', 'caveat', 'can I rely on this', 'limits', 'not advice', 'professional advice', 'reliable', 'trust', 'how good'],
        features: ['accuracy-page', 'caveat-everywhere', 'shared-view-footer'],
        action: 'accuracy',
        run: 'now',
        hint: 'The same short caveat, with a link here, is on the PDF plans, the costs CSV, the 3D print files, the earthworks panel, the checks and the shared view.',
      },
      {
        // Only where the browser offers it (src/offline/InstallItem.tsx).
        id: 'install-app',
        label: 'Install Contour & Gable',
        icon: 'download',
        keywords: ['install', 'app', 'install app', 'home screen', 'add to home screen', 'desktop app', 'phone app', 'shortcut', 'icon', 'offline', 'pwa'],
        features: ['install-app'],
        hint: 'Where your browser offers it (Chrome or Edge), the project menu has Install Contour & Gable. On an iPhone or iPad, tap Share, then Add to Home Screen. Once opened, it works offline too.',
      },
      {
        // Only in the desktop app (src/desktop/updates.ts): the newest published desktop release, downloaded and installed in the app.
        id: 'check-updates',
        label: 'Check for updates',
        icon: 'download',
        keywords: ['update', 'updates', 'new version', 'latest version', 'upgrade', 'version', 'download', 'install', 'installer', 'desktop app', 'what version'],
        features: ['desktop-check-updates'],
        hint: 'In the desktop app, the project menu and Share › Export have Check for updates. A newer version comes with Install and restart: the app downloads it, saves your work, installs it and opens again, and your projects and settings stay as they are. The website is always the latest.',
      },
    ],
  },
  {
    // #/projects: the Projects home (src/projects). Each project's card holds what it can do;
    // ⌘K goes to the home and says where on the card to look.
    id: 'projects-page',
    label: 'All projects',
    features: [],
    items: [
      {
        id: 'legal-links',
        label: 'About, Privacy, Terms and Contact',
        icon: 'file',
        keywords: ['footer', 'contact', 'email', 'hello', 'about', 'privacy', 'terms'],
        features: ['legal-footer'],
        action: 'about',
        run: 'now',
        hint: 'The links are at the foot of the start screen and this page, and in the project menu.',
      },
      {
        id: 'project-open',
        label: 'Open a project',
        icon: 'list',
        keywords: ['switch', 'other house', 'recent', 'cards', 'last edited'],
        features: ['project-open', 'project-card'],
        action: 'projects',
        run: 'now',
        hint: 'Each card opens its project where you left it.',
      },
      {
        id: 'project-duplicate',
        label: 'Duplicate a project',
        icon: 'copy',
        keywords: ['copy', 'clone', 'another version', 'option'],
        features: ['project-duplicate'],
        action: 'projects',
        run: 'now',
        hint: 'Duplicate is in each project’s ⋯ menu.',
      },
      {
        id: 'project-rename',
        label: 'Rename a project',
        icon: 'pencil',
        keywords: ['name', 'title', 'call it'],
        features: ['project-rename'],
        action: 'projects',
        run: 'now',
        hint: 'Double-click a project’s name, or use Rename in its ⋯ menu.',
      },
      {
        id: 'project-archive',
        label: 'Archive a project',
        icon: 'archive',
        keywords: ['hide', 'tuck away', 'put away', 'remove', 'archived'],
        features: ['project-archive'],
        action: 'projects',
        run: 'now',
        hint: 'Archive is in each project’s ⋯ menu. Archived projects wait under Archived, where you can restore them.',
      },
      {
        id: 'project-restore',
        label: 'Restore an archived project',
        icon: 'rotate',
        keywords: ['unarchive', 'bring back', 'archived'],
        features: ['project-restore'],
        action: 'projects',
        run: 'now',
        hint: 'Choose Archived at the top of All projects, then Restore on the project.',
      },
      {
        id: 'cloud-upload',
        label: 'Upload projects to the cloud',
        icon: 'cloud',
        keywords: ['this device only', 'local', 'upload', 'move to cloud', 'first sign in'],
        features: ['cloud-first-upload', 'cloud-device-only'],
        action: 'projects',
        run: 'now',
        hint: 'While you’re signed in, the line above your projects says how many are on this device only. Upload… lets you choose which go to the cloud.',
      },
      {
        id: 'project-delete',
        label: 'Delete a project for good',
        icon: 'x',
        keywords: ['remove', 'erase', 'bin', 'trash', 'permanently'],
        features: ['project-delete-review', 'project-delete-undo'],
        action: 'projects',
        run: 'now',
        hint: 'Delete… is in each project’s ⋯ menu (and under Archived). It shows what will go before it does, and Undo brings it back for a few seconds after.',
      },
      {
        id: 'project-find',
        label: 'Find or sort projects',
        icon: 'search',
        keywords: ['search projects', 'filter', 'sort', 'order', 'by name', 'alphabetical', 'recent', 'last edited'],
        features: ['project-find', 'project-sort', 'projects-search'],
        action: 'projects',
        run: 'now',
        hint: 'With seven or more projects, a search box and a Sort choice (last edited or name) show above the cards.',
      },
    ],
  },
  {
    id: 'summary-strip',
    label: 'Summary strip',
    features: [],
    items: [
      {
        id: 'strip',
        label: 'Summary strip',
        icon: 'list',
        keywords: ['key numbers', 'chips'],
        features: ['summary-strip', 'checks-chip', 'strip-more-numbers'],
        hint: 'The line of key numbers under the tabs. Each one opens the panel it comes from.',
      },
      {
        id: 'peek',
        label: 'Overview on a phone',
        icon: 'list',
        keywords: ['key numbers', 'showing people', 'peek', 'pull up', 'floor', 'FFL', 'roof height', 'phone', 'taller', 'ground level', 'pin', 'tap the ground', 'back button', 'android back', 'close the sheet', 'tapped', 'selection line'],
        features: ['peek-sheet', 'phone-sheet-taller', 'phone-plan-ground-pin', 'phone-empty-plan-card', 'phone-back-closes', 'phone-tab-opens-panel', 'phone-panel-key-numbers', 'phone-selection-peek'],
        hint: 'On a phone the key numbers sit in a sheet at the bottom of the plan and 3D. Pull it up, or tap it, for every number.',
      },
      { id: 'overview', label: 'Overview of every number', icon: 'list', keywords: ['numbers', 'summary', 'key numbers', 'facts'], features: ['overview-sheet', 'overview-sun'], action: 'overview', run: 'now' },
      {
        id: 'site-checks',
        label: 'Existing features to check',
        icon: 'warn',
        keywords: ['easement', 'tree protection zone', 'TPZ', 'warnings', 'council', 'arborist'],
        features: ['site-checks-chip', 'strip-waits-for-floor'],
        at: 'site/features',
      },
      { id: 'balance', label: 'Balance cut and fill', icon: 'scale', keywords: ['equal', 'earthworks', 'FFL', 'out of balance'], features: [], action: 'balance', run: 'offer', at: 'design/ground/levelling' },
    ],
  },
  {
    id: 'commands',
    label: 'Commands',
    features: [],
    items: [
      // Were in the project menu (SHARE-3): ⌘K takes them to Design › More › House plan file and offers them there.
      { id: 'export-plan', label: 'Download the house plan only', icon: 'download', keywords: ['export the house plan only', 'export', 'export plan', 'save plan', 'plan file', 'json', 'without the survey'], features: ['plan-export'], action: 'export-plan', run: 'offer', at: 'design/more/plan-file' },
      // Clears the plan in this project (reviewed, with Undo); New project… is the one that starts another.
      { id: 'new-plan', label: 'Start the plan again', icon: 'rotate', keywords: ['new plan', 'start over', 'empty', 'clear the plan', 'blank'], features: ['plan-new', 'review-new-plan'], action: 'new-plan', run: 'offer', at: 'design/more/plan-file' },
      { id: 'cmd-pdf', label: 'Download PDF plans', icon: 'download', keywords: ['print', 'plan set', 'drawings'], features: [], action: 'download-pdf', run: 'offer', at: 'share/plans' },
      {
        id: 'cmd-da-pack',
        label: 'Download DA pack (PDF)',
        icon: 'download',
        keywords: ['DA', 'development application', 'lodgement', 'title block', 'council', 'town planner', 'checklist'],
        features: [],
        action: 'download-da-pack',
        run: 'offer',
        // Where its Download button and the title block's details are (LF-14).
        at: 'share/da-pack',
      },
      { id: 'cmd-dxf', label: 'Download DXF for CAD', icon: 'download', keywords: ['dxf', 'cad', 'autocad', 'export', 'surveyor', 'engineer'], features: [], action: 'download-dxf', run: 'offer', at: 'share/export' },
      { id: 'cmd-schedule', label: 'Download door and window schedule', icon: 'download', keywords: ['schedule', 'doors', 'windows', 'csv', 'export'], features: [], action: 'download-schedule', run: 'offer', at: 'share/export' },
      { id: 'cmd-picture', label: 'Download a picture of the plan or 3D view', icon: 'download', keywords: ['save a picture', 'save', 'png', 'image', 'screenshot', 'export'], features: [], action: 'save-picture', run: 'now' },
      { id: 'cmd-model', label: 'Download the 3D model (.glb)', icon: 'download', keywords: ['save the 3d model', 'save', 'gltf', 'glb', 'model export', '3d model', 'sketchup', 'blender', 'render', 'renderer', 'export'], features: [], action: 'download-glb', run: 'offer', at: 'share/export' },
      { id: 'cmd-model-obj', label: 'Download the 3D model as OBJ', icon: 'download', keywords: ['save', 'obj', 'mtl', 'model export', '3d model', 'sketchup', 'blender', 'render', 'export'], features: [], action: 'download-obj', run: 'offer', at: 'share/export' },
      { id: 'cmd-model-dae', label: 'Download the 3D model for SketchUp (.dae)', icon: 'download', keywords: ['save', 'dae', 'collada', 'sketchup', 'model export', '3d model', '3ds max', 'cinema 4d', 'export'], features: [], action: 'download-dae', run: 'offer', at: 'share/export' },
      { id: 'cmd-model-ifc', label: 'Download the 3D model as IFC (BIM)', icon: 'download', keywords: ['save', 'ifc', 'bim', 'revit', 'archicad', 'sketchup', 'model export', '3d model', 'export'], features: [], action: 'download-ifc', run: 'offer', at: 'share/export' },
      { id: 'cmd-model-stl', label: 'Download the whole 3D model as one STL', icon: 'download', keywords: ['save', 'stl', 'not for printing', 'mesh', 'sketchup free', 'model export', '3d model', 'export'], features: [], action: 'download-model-stl', run: 'offer', at: 'share/export' },
      { id: 'cmd-3mf', label: 'Download 3MF for printing', icon: 'download', keywords: ['3D print', 'model'], features: [], action: 'download-3mf', run: 'offer', at: 'share/3d-print' },
      { id: 'cmd-stl', label: 'Download STL files for printing', icon: 'download', keywords: ['stl', 'zip', 'slicer', '3D print'], features: [], action: 'download-stls', run: 'offer', at: 'share/3d-print' },
      { id: 'cmd-walk-through', label: 'Walk through the house in 3D', icon: 'walk', keywords: ['walk-through', 'walkthrough', 'eye height', 'inside', 'first person', 'virtual visit', 'stand in a room', 'tour'], features: [], action: 'walk-through', run: 'now', in3d: true },
      {
        id: 'cmd-photo-view',
        label: 'View from a photo taken on the block',
        icon: 'photo',
        keywords: ['photo', 'view', 'photomontage', 'photo montage', 'outlook', 'what will it look like', 'from the street', 'from the neighbour', 'camera match', 'line up a photo'],
        features: [],
        action: 'photo-view',
        run: 'now',
        in3d: true,
      },
      { id: 'cmd-reset-camera', label: 'Reset the 3D camera', icon: 'rotate', keywords: ['view', 'orbit', 'home'], features: [], action: 'reset-camera', run: 'now', in3d: true },
    ],
  },
  {
    id: 'canvas',
    label: 'On the canvas',
    features: [],
    items: [
      {
        id: 'plan-overlays',
        label: 'On the plan',
        icon: 'plan',
        keywords: ['compass', 'scale bar', 'status', 'hint', 'level chip', 'level menu', 'change level', 'ghost', 'other levels', 'ground meets floor'],
        features: [
          'plan-compass',
          'plan-scale-bar',
          'plan-tool-hint',
          'plan-notice',
          'ground-vs-floor-key',
          'ground-meets-floor-line',
          'level-chip',
          'sketch-canvas-chip',
          'dem-canvas-chip',
          'ghost-walls-note',
          'ghost-level-toggle',
          'ground-pointer-readout',
          'retaining-holds-back-pill',
          'key-chip',
        ],
        at: 'design/plan',
      },
      {
        id: '3d-overlays',
        label: 'In the 3D view',
        icon: 'cube',
        // 'site 3d': the Site › 3D tab went (its ticks are in the 3D view's Show menu), and its old name still finds the view.
        keywords: ['compass', 'legend', 'key', 'colours', 'contour labels', 'point at the ground', 'orbit', 'site 3d', 'model', 'camera', 'present', 'full screen'],
        features: [
          'compass-3d',
          'elevation-legend-3d',
          'key-3d',
          'contour-labels-3d',
          'ground-hover-readout',
          'marker-hover-readout',
          'orbit-controls-hint',
          'survey-problem-message',
          'ground-tap-level',
          'reset-camera-3d',
          'orbit-3d',
          'house-model-3d',
          'furniture-3d',
          'opening-kinds-3d',
          'terrain-elevation-colours',
          'survey-markers-3d',
          'walk-through-3d',
          'photo-view-3d',
          'photo-view-line-up',
          'photo-view-point-pairs',
          'photo-view-show-over',
          'photo-view-sun',
          'photo-view-picture',
          'photo-view-in-file',
          'present-3d',
          'look-sky-shadows-3d',
        ],
        in3d: true,
      },
      {
        id: '3d-show',
        label: 'What the 3D view shows',
        icon: 'layers',
        keywords: ['show', 'hide', 'view', 'house', 'roof', 'furniture', 'trees', 'contours', 'spot levels', 'reference points', 'solid', 'solid block', 'cut and fill', 'quality', 'picture quality', 'site 3d', 'show menu'],
        features: ['show-house-3d', 'show-roof-3d', 'show-furniture-3d', 'show-cut-fill-3d', 'show-contours-3d', 'show-spot-levels-3d', 'show-reference-points-3d', 'show-solid-block-3d', 'street-side-3d', 'look-quality-3d'],
        in3d: 'show',
      },
      {
        id: 'plan-tooltips',
        label: 'Tooltips on the plan',
        icon: 'plan',
        keywords: ['hover', 'tooltip', 'what is this', 'point at', 'mouse over', 'name', 'identify'],
        features: ['plan-hover-tooltips'],
        at: 'design/plan',
        hint: 'With the Select tool, rest the mouse on anything on the plan: a tooltip says what it is, with a number or two. On a phone, tap in View instead.',
      },
      {
        id: 'plan-questions',
        label: 'Floor type and retaining wall questions',
        icon: 'floors',
        keywords: ['popup', 'card', 'ask', 'floor type', 'slab or piers', 'suggest retaining wall', 'retaining wall offer', 'gap from house', 'house wall retaining'],
        features: ['floor-type-ask', 'retaining-offer', 'retaining-offer-placement'],
        at: 'design/plan',
        hint: 'When a new room appears on the ground floor, a card at the foot of the plan asks how that floor is built, once (after you finish drawing the walls). On a slab that cuts deep or fills high, another card offers a retaining wall: out from the house, or the house wall itself.',
      },
      {
        id: 'floor-from-contour',
        label: 'Floor level from a contour',
        icon: 'floors',
        keywords: ['pick a contour', 'contour line', 'RL', 'set floor level', 'FFL', 'ground floor =', 'floor height', 'floor RL'],
        features: ['floor-level-from-contour'],
        action: 'pick-contour',
        run: 'now',
        hint: 'Click a contour line on the plan to put the active floor at its RL. Esc cancels.',
      },
      { id: 'fit-house', label: 'Fit house', icon: 'fitHouse', keywords: ['fit to view', 'zoom', 'frame', 'centre'], features: ['plan-fit-to-view'], action: 'fit-house', run: 'now' },
      { id: 'fit-block', label: 'Fit block', icon: 'fitBlock', keywords: ['whole block', 'zoom out', 'frame'], features: ['fit-block'], action: 'fit-block', run: 'now' },
      { id: 'zoom-in', label: 'Zoom in', icon: 'plus', keywords: ['zoom', 'closer', 'magnify', 'enlarge', 'bigger', 'plus'], features: ['plan-zoom-buttons'], action: 'zoom-in', run: 'now', shortcut: '+' },
      { id: 'zoom-out', label: 'Zoom out', icon: 'minus', keywords: ['zoom', 'further away', 'smaller', 'shrink', 'minus', 'see more'], features: [], action: 'zoom-out', run: 'now', shortcut: '−' },
      {
        id: 'save-notice',
        label: 'Not saved notice',
        icon: 'warn',
        keywords: ['save failed', 'not saving', 'storage', 'private window', 'browser storage'],
        features: ['save-failed-notice'],
        at: 'design/plan',
        hint: 'If the browser won’t save a change, a notice shows at the top of the canvas and on All projects. The change is kept and tried again.',
      },
      {
        id: 'camera-street',
        label: 'Street view',
        icon: 'people',
        keywords: ['3D', 'camera', 'from the street', 'front', 'show people', 'present'],
        features: ['camera-presets-3d', 'camera-remembered', 'show-people-3d', 'camera-clear-of-panels'],
        action: 'camera-street',
        run: 'now',
      },
      {
        id: 'show-3d',
        label: 'Show or hide in 3D',
        icon: 'layers',
        keywords: ['3D', 'hide roof', 'hide level', 'levels', 'upstairs', 'trees', 'furniture', 'see inside', 'show'],
        features: ['show-menu-3d', 'map-aerial-3d'],
        action: 'view-3d',
        run: 'now',
        hint: 'The Show button on the 3D view’s bar turns the roof, each level, the trees and the furniture on and off.',
      },
      { id: 'camera-above', label: 'From above', icon: 'cube', keywords: ['3D', 'camera', 'top down', 'bird’s eye', 'north up'], features: [], action: 'camera-above', run: 'now' },
      { id: 'camera-rear', label: 'From the rear', icon: 'cube', keywords: ['3D', 'camera', 'back', 'backyard'], features: [], action: 'camera-rear', run: 'now' },
      {
        id: 'view-or-edit',
        label: 'View or Edit (phone)',
        icon: 'eye',
        keywords: ['phone', 'touch', 'read only', 'look', 'pinch', 'zoom', 'pan', 'fingers', 'double tap'],
        features: ['phone-view-edit', 'plan-touch-gestures'],
        at: 'design/plan',
        hint: 'On a phone the plan opens in View: one finger pans, two pinch, a double tap zooms and a tap shows numbers. Tap Edit at the top to change things.',
      },
      { id: 'north-up', label: 'North up', icon: 'north', keywords: ['top of view', 'orientation', 'compass', 'square to the house'], features: ['top-of-view'], action: 'north-up', run: 'now' },
      {
        id: 'dock-panels',
        label: 'Dock panels beside the plan',
        icon: 'dock',
        keywords: ['dock', 'docked panels', 'undock', 'float panels', 'floating panels', 'side panel', 'fixed panel', 'sidebar', 'layout', 'panel layout', 'panels cover the plan', 'panel in the way', 'more room for the drawing', 'panel width', 'wider panel', 'resize panel'],
        features: ['dock-panels', 'dock-panel-width'],
        action: 'dock-panels',
        run: 'now',
        hint: 'On a computer, the panels sit fixed beside the plan or the 3D view and the drawing takes the space left. The button at the top of a tab’s panel does the same. Drag the docked panel’s edge to make it wider.',
      },
      {
        id: 'rect-room',
        label: 'Rectangle room',
        icon: 'room',
        keywords: ['rectangle', 'rectangular', 'box', 'square room', 'draw a room', 'room shape', 'four walls', 'width x depth', 'drag a room', 'room in one go'],
        features: ['rectangle-room'],
        action: 'rect-room',
        run: 'now',
        shortcut: 'shift+W',
        at: 'design/plan',
        hint: 'Drag from one corner of the room to the opposite one, or click each: four walls and their room in one go. It’s the Wall tool’s second way of drawing.',
      },
      {
        id: 'draw-section',
        label: 'Draw a section line',
        icon: 'section',
        keywords: ['section', 'cross section', 'cut through', 'section line', 'A-A', 'profile', 'slope'],
        features: ['section-line-draw'],
        action: 'draw-section',
        run: 'now',
        shortcut: 'X',
        at: 'design/sections',
      },
      {
        id: 'section-strip',
        label: 'Show or fold the live section under the plan',
        icon: 'section',
        keywords: ['section', 'live section', 'add to drawings', 'section strip', 'cross section', 'split level', 'levels', 'floor RL', 'drag level', 'move floor', 'eaves', 'roofline', 'match roofline', 'stairs', 'cut line', 'fold away', 'slope'],
        features: ['section-strip', 'section-strip-levels', 'section-strip-eaves', 'section-strip-cut', 'section-strip-phone', 'section-strip-keep'],
        action: 'section-strip',
        run: 'now',
        at: 'design/plan',
        hint: 'Under the plan in Design: click a level to draw on it, drag it to move its floor, drag a roof’s eaves to snap it to another roofline. Drag the ends of its line on the plan to move it.',
      },
      {
        id: 'paint-grade',
        label: 'Grading brush: cut or fill to a level',
        icon: 'shovel',
        keywords: ['brush', 'paint', 'grade', 'grading', 'level', 'levelling', 'cut to', 'fill to', 'cut down', 'fill up', 'bench', 'terrace', 'flat yard', 'eraser', 'RL'],
        features: [],
        action: 'grade-brush',
        run: 'now',
        shortcut: 'B',
        at: 'design/ground/levelling',
      },
      {
        id: 'suggested-walls',
        label: 'Suggested retaining walls',
        icon: 'retain',
        keywords: ['suggested retaining wall', 'where do walls go', 'wall needed', 'batter', 'boundary', 'engineer', 'add wall', 'dismiss'],
        features: [],
        at: 'design/ground/retaining',
        hint: 'Design › Ground › Retaining walls lists every retaining wall, the suggested ones dashed with why, Add and Dismiss.',
      },
      {
        id: 'finished-contours',
        label: 'Finished contours',
        icon: 'layers',
        keywords: ['proposed contours', 'finished ground', 'design levels', 'existing contours', 'after cut and fill'],
        features: ['finished-contours-toggle', 'finished-contours-key', 'finished-contours-plan'],
        at: 'design/ground/levelling',
        hint: 'Finished contours is the switch in the plan’s Key, at the bottom left, under Cut and fill (in Design, under Ground vs this floor). It shows once there is any cut or fill.',
      },
      {
        id: 'setbacks',
        label: 'Setback dimensions',
        icon: 'setback',
        keywords: ['setback', 'setbacks', 'boundary', 'distance to boundary', 'side boundary', 'dimension', 'clearance'],
        features: ['setback-dimensions-plan', 'setback-dimensions-toggle'],
        at: 'design/ground/place',
        hint: 'Design › Ground › Place draws the distance from the house to each side of the block. In Design, tick Setbacks in the key at the bottom left of the plan.',
      },
      {
        id: 'share-link-comments',
        label: 'Comments from share links',
        icon: 'comment',
        keywords: ['comment', 'comments', 'feedback', 'notes from', 'pin', 'review', 'markup', 'resolve'],
        features: ['share-link-comments-plan'],
        at: 'share/send',
        hint: 'People with a link that takes comments pin them on the plan. Tick Comments from share links in the key at the bottom left of the plan to see them; Share › Send and comments lists them.',
      },
      {
        id: 'plan-shadows',
        label: 'Shadows on the plan',
        icon: 'sun',
        keywords: ['shadow', 'shadows', 'shadow diagram', 'overshadowing', 'sun', 'solar', '21 June', 'winter', '9 am', '3 pm', 'neighbours', 'over the boundary'],
        features: ['plan-shadow-diagram', 'shadow-over-boundary'],
        at: 'design/plan',
        hint: 'Tick Shadows, 21 June in the key at the bottom left of the plan, or in Site › Sun. The house’s shadows at 9 am, 12 pm and 3 pm are hatched, with red where they reach over the boundary.',
      },
      {
        id: 'ground-vs-floor',
        label: 'Ground vs this floor',
        icon: 'layers',
        keywords: ['tint', 'cut', 'fill', 'above ground', 'below ground'],
        features: ['ground-vs-floor-toggle'],
        at: 'design/plan',
        hint: 'Ground vs this floor is the key at the bottom left of the plan. Tick it to tint the plan.',
      },
      // SITE-10: the plan picture being traced over is faded, hidden or lined up again from the Key.
      {
        id: 'plan-picture-key',
        label: 'Plan picture under the plan',
        icon: 'layers',
        keywords: ['trace', 'tracing', 'plan picture', 'drawing', 'underlay', 'fade', 'hide', 'line up', 'builder’s plan', 'overlay'],
        features: ['plan-key-drawings'],
        at: 'design/plan',
        hint: 'Plan picture is in the key at the bottom left of the plan, once a drawing has been added: untick it to hide it, slide it to fade it, or Line up to line it up again.',
      },
    ],
  },
  {
    id: 'tool-rail',
    label: 'Tool rail',
    features: [],
    items: TOOLS.filter(t => !t.more).map(t => ({
      id: `tool-${t.id}`,
      label: `${t.label} tool`,
      icon: t.icon as IconName | undefined,
      keywords: TOOL_WORDS[t.id] ?? [],
      features: TOOL_FEATURES[t.id] ?? [],
      action: `tool:${t.id}` as const,
      run: 'now' as const,
      shortcut: t.key,
    })),
  },
  {
    id: 'inspector',
    label: 'Selection inspector',
    features: [],
    items: [
      { id: 'inspect-wall', at: 'design/plan', hint: 'Click a wall on the plan: its settings open on the right.', label: 'Selected wall', icon: 'wall', keywords: ['length', 'thickness', 'kind', 'wall height', 'earth against wall', 'end that moves', 'keep square', 'wall finish', 'wall cladding', 'two finishes', 'brick base'], features: ['wall-length', 'wall-length-end', 'wall-thickness', 'wall-kind', 'wall-facts', 'wall-own-finish'] },
      {
        id: 'inspect-opening', at: 'design/plan', hint: 'Click a door or window on the plan: its settings open on the right.',
        label: 'Selected door or window',
        icon: 'door',
        keywords: ['width', 'height', 'sill', 'hinge', 'swing', 'garage door', 'sliding door', 'stacker', 'stacker door', 'three panel', 'four panel', 'bifold', 'french doors', 'double door', 'awning window', 'sliding window', 'double-hung', 'fixed window', 'kind of door', 'kind of window'],
        features: ['opening-type', 'opening-width', 'opening-height', 'opening-sill', 'opening-offset', 'door-flip-hinge', 'door-flip-swing', 'opening-kind', 'opening-kind-drawn', 'opening-last-size', 'door-stacker'],
      },
      {
        id: 'inspect-transform', at: 'design/plan', hint: 'Pick something on the plan (or several things), then open Move, turn or flip at the foot of its card. Design › More › Flip the plan mirrors the whole house.',
        label: 'Move, turn, flip or line up a selection',
        icon: 'rotate',
        keywords: ['mirror', 'flip', 'rotate', 'turn', 'rotate walls', 'rotate room', 'move by', 'typed distance', 'offset', 'align', 'line up', 'left', 'right', 'centre', 'transform'],
        features: ['selection-move-by', 'selection-turn', 'selection-flip', 'selection-align'],
      },
      { id: 'inspect-room', at: 'design/plan', hint: 'Click a room’s name on the plan: its settings open on the right.', label: 'Selected room', icon: 'room', keywords: ['rename', 'slab', 'piers', 'ground under', 'living area', 'winter sun', 'sunlight', 'room type', 'bedroom', 'bathroom', 'kitchen', 'ensuite', 'laundry', 'walk-in robe', 'pantry', 'rumpus', 'stair hall'], features: ['room-name', 'room-type', 'room-floor-type', 'room-ground-range', 'room-living-area'] },
      { id: 'inspect-roof', at: 'design/plan', hint: 'Click anywhere inside a roof on the plan: its settings open on the right.', label: 'Selected roof', icon: 'roof', keywords: ['pitch', 'height above ground', 'fit to walls', 'eaves', 'roofline', 'match roofline', 'split level'], features: ['roof-type', 'roof-pitch', 'roof-overhang', 'roof-stats', 'roof-fit-to-walls', 'roof-click-inside', 'roof-eaves-rl', 'roof-match-roofline', 'roof-under-storey', 'roof-lower-onto-walls', 'roof-over-lined-up-levels', 'walls-rise-to-roof', 'roof-flat-fall'] },
      {
        id: 'inspect-stair', at: 'design/plan', hint: 'Click a stair on the plan: its settings open on the right.',
        label: 'Selected stair',
        icon: 'stair',
        keywords: ['risers', 'going', 'treads', 'rotate', 'ncc', 'joins', 'goes up to'],
        features: ['stair-shape', 'stair-turn', 'stair-width', 'stair-going', 'stair-bottom-rl', 'stair-top-rl', 'stair-direction', 'stair-stats', 'stair-rotate-90', 'stair-start-on-ground', 'stair-joins', 'stair-ncc-limits', 'stair-landing-checks'],
      },
      { id: 'inspect-area', at: 'design/plan', hint: 'Click an outdoor area on the plan: its settings open on the right.', label: 'Selected outdoor area', icon: 'area', keywords: ['area', 'slab', 'deck', 'driveway', 'garden', 'top level', 'lawn', 'paving', 'level this area', 'belongs with'], features: ['area-name', 'area-type', 'area-top-level', 'area-belongs-with', 'area-level-this-area', 'area-cut-fill'] },
      { id: 'inspect-furniture', at: 'design/plan', hint: 'Click a piece of furniture on the plan: its settings open on the right.', label: 'Selected furniture', icon: 'furniture', keywords: ['size', 'turn', 'rename', 'type', 'screen', 'wall cupboards', 'seats', 'litres'], features: ['furniture-settings', 'furniture-type-options'] },
      { id: 'delete', label: 'Delete the selection', icon: 'x', keywords: ['remove'], features: ['delete-selected'], shortcut: 'Delete', hint: 'Select something on the plan, then press Delete or use Delete at the foot of its settings.' },
    ],
  },
  {
    id: 'panel',
    label: 'Tab panel',
    features: [],
    items: [
      {
        id: 'panel-hide',
        label: 'Hide or show the panel',
        icon: 'chevL',
        keywords: ['sidebar', 'fold', 'collapse', 'more room'],
        features: ['sidebar-hide', 'sidebar-show', 'sidebar-fold-section'],
        hint: 'The arrow at the top of each panel tucks it away; the tab’s name brings it back. Headings under More fold too.',
      },
      {
        id: 'more-tabs',
        label: 'Tabs that don’t fit',
        icon: 'chevD',
        keywords: ['more tabs', 'hidden tabs', 'overflow', 'tab bar'],
        features: ['tab-bar-more-tabs'],
        hint: 'When an area’s tabs don’t fit, the +N button at the end of the tab bar lists the rest.',
      },
    ],
  },
  {
    id: 'onboarding',
    label: 'Start screen',
    features: [],
    items: [
      {
        id: 'start-screen',
        label: 'Start screen',
        icon: 'file',
        keywords: ['import', 'DXF', 'LandXML', 'xml', 'CSV', 'spot levels', 'points', 'survey file', 'DWG', 'total station', 'drop', 'open survey', 'begin', 'onboarding', 'sketch', 'no survey', 'without a survey', 'block size', 'binary DXF', 'no contours', 'survey layers', 'ask the surveyor', 'ASCII DXF', 'address', 'start from an address', 'before buying', 'ground levels', 'elevation', 'LiDAR', 'DEM'],
        features: [
          'restore-saved-project',
          'start-screen',
          'import-dxf-drop',
          'import-dxf-choose',
          'import-landxml',
          'import-csv-points',
          'import-csv-columns',
          'import-dwg-tip',
          'import-project-start',
          'import-status-error',
          'import-help',
          'start-two-choices',
          'survey-layer-pick',
          'surveyor-request',
          'sketch-without-survey',
          'sketch-block-size',
          'sketch-block-fall-way',
          'start-from-address',
          'start-never-traps',
          'start-what-it-does',
          'street-side-ask',
          'street-side-ask-plan',
        ],
        action: 'new-project',
        run: 'now',
        hint: 'New project opens the start screen: import a survey, sketch the block without one, or start from an address on the state’s ground levels, and add the survey later.',
      },
    ],
  },
  {
    // The getting-started guide and the words it explains (src/guide). Each word is its own
    // command, labelled "What … means" so it never outranks the place a word names. The Help
    // button at the foot of the area rail (src/shell/HelpMenu.tsx) lists the first rows.
    id: 'help',
    label: 'Help',
    features: [],
    items: [
      {
        id: 'guide',
        label: 'Getting started guide',
        icon: 'list',
        keywords: ['help', 'how it works', 'how do I', 'how to', 'tutorial', 'learn', 'instructions', 'manual', 'first steps', 'what next'],
        features: ['getting-started-guide'],
        action: 'guide',
        run: 'now',
      },
      {
        id: 'glossary',
        label: 'Words explained (glossary)',
        icon: 'list',
        keywords: ['help', 'jargon', 'what does it mean', 'definitions', 'terms', 'meaning', 'acronyms'],
        features: ['glossary', 'term-tips'],
        action: 'glossary',
        run: 'now',
      },
      // The guided first house and the plan's tips had no button (SHELL-4): Help lists them.
      {
        id: 'cmd-first-house',
        label: 'Guide me through a first house',
        icon: 'steps',
        keywords: ['first house', 'guided', 'walkthrough', 'tutorial', 'getting started', 'how do I start', 'step by step', 'onboarding', 'help me', 'help'],
        features: ['first-house-guide', 'first-house-clips'],
        action: 'first-house',
        run: 'now',
      },
      {
        id: 'plan-hints',
        label: 'Show tips again',
        icon: 'plan',
        keywords: ['tips on the plan', 'tips', 'hints', 'what next', 'empty plan', 'how to draw walls', 'next step', 'show tips again', 'turn tips back on'],
        features: ['plan-hints'],
        action: 'plan-tips',
        run: 'now',
        hint: 'An empty floor shows how to draw its walls; after that, the next step. × hides one tip; Hide tips hides them all.',
      },
      // Both were under Design › More, though they work in every area (DRAW-7, SHELL-3): they open as sheets from Help.
      {
        id: 'keyboard-shortcuts',
        label: 'Keyboard shortcuts',
        icon: 'list',
        keywords: ['keys', 'shortcuts', 'hotkeys', 'cheat sheet', 'help', 'nudge', 'arrow keys', 'copy', 'paste', 'duplicate', 'select all', 'fit', 'single key', 'turn off shortcuts', 'speech input', 'settings'],
        features: ['keyboard-shortcuts-overlay', 'single-key-shortcuts'],
        action: 'keyboard-help',
        run: 'now',
        shortcut: '?',
      },
      {
        id: 'speed',
        label: 'Speed',
        icon: 'sliders',
        keywords: ['speed', 'slow', 'lag', 'laggy', 'performance', 'fast', 'faster', 'live', 'live numbers', 'live calculations', 'pause numbers', 'update numbers', 'numbers paused', 'calculations', 'stutter', 'jerky', 'frame rate', 'readout', 'speed report', 'settings'],
        features: ['live-calculations', 'speed-readout'],
        action: 'speed',
        run: 'now',
      },
      {
        // The tabs and menu items that changed place or name, each with the way there (src/nav/moved.ts).
        id: 'whats-moved',
        label: 'What has moved',
        icon: 'list',
        keywords: ['moved', 'where did it go', 'where is', 'missing', 'gone', 'changed', 'renamed', 'new layout', 'what is new', 'whats new', 'can’t find', 'cant find'],
        features: ['whats-moved'],
        action: 'moved',
        run: 'now',
      },
      ...TERMS.map(t => ({
        id: `term-${t.id}`,
        label: `What “${t.short}” means`,
        keywords: [t.short, ...(t.long ? [t.long] : [])],
        features: [],
        action: `term:${t.id}` as const,
        run: 'now' as const,
      })),
    ],
  },
  {
    id: 'keyboard',
    label: 'Keyboard',
    features: [],
    items: [
      {
        id: 'kbd-fields',
        label: 'Number fields',
        keywords: ['enter', 'escape', 'type a number', 'metres', 'millimetres', 'units', 'error', 'red', 'too small', 'too big'],
        features: ['number-field-keys', 'number-field-units', 'number-field-errors'],
        hint: 'In a number box, Enter keeps what you typed and stays in the box; Esc puts it back. A bare number is mm; type 0.9 or 9m for metres. A value that can’t be used stays, in red, with why.',
      },
      {
        id: 'kbd-nudge',
        label: 'Nudge with arrow keys',
        keywords: ['arrows', 'move a little', 'small move', 'shift arrow', 'precise'],
        features: ['kbd-nudge'],
        shortcut: 'arrows',
        hint: 'Arrow keys move what is selected 10 mm; Shift+arrow moves it 100 mm. A run of presses is one Undo.',
      },
      {
        id: 'kbd-pan-plan',
        label: 'Move the plan with arrow keys',
        keywords: ['pan', 'scroll the plan', 'arrows', 'keyboard pan', 'look around', 'without a mouse', 'no mouse'],
        features: ['plan-key-pan'],
        shortcut: 'arrows',
        hint: 'With nothing picked, the arrow keys move the plan (Shift: further); + and − zoom, 0 fits the house. Esc puts a selection down first.',
      },
      {
        id: 'kbd-3d',
        label: 'Turn and zoom the 3D view with keys',
        keywords: ['orbit', 'rotate', 'turn left', 'turn right', 'tilt', 'zoom 3D', 'arrows', 'keyboard', 'without a mouse', 'no mouse', 'pinch'],
        features: ['scene-keys', 'scene-zoom-buttons', 'scene-turn-buttons'],
        in3d: true,
        hint: 'In the 3D view the left and right arrows turn it, up and down tilt it, and + and − zoom. Zoom and Turn buttons at the bottom right do the same.',
      },
      {
        id: 'kbd-skip',
        label: 'Skip links and the tool rail',
        keywords: ['skip to content', 'skip to panel', 'skip link', 'bypass', 'tab key', 'tab order', 'toolbar', 'focus'],
        features: ['skip-links', 'tool-rail-one-stop'],
        hint: 'Press Tab at the top of the page for Skip to the panel, the plan tools, the plan and the selection. The tool rail is one Tab stop: the arrow keys move along it.',
      },
      {
        id: 'kbd-screen-reader',
        label: 'Screen readers',
        keywords: ['screen reader', 'NVDA', 'JAWS', 'VoiceOver', 'TalkBack', 'announce', 'live region', 'page title', 'tab title', 'accessibility', 'accessible', 'blind', 'low vision', 'describe the plan'],
        features: ['page-title', 'live-announcements', 'canvas-names'],
        hint: 'The browser tab says the tab, area and project. A change of place, tool, selection or result is announced. The plan and the 3D view are described, and Design’s lists name everything on the plan.',
      },
      {
        id: 'kbd-level',
        label: 'Change level',
        keywords: ['page up', 'page down', 'next level', 'level above', 'level below', 'switch floor', 'upstairs', 'downstairs'],
        features: ['kbd-level-step'],
        shortcut: 'PageUp',
        hint: 'Page Up draws on the level above, Page Down the level below. The level menu at the top of the plan lists them all.',
      },
      {
        id: 'kbd-copy',
        label: 'Copy, cut, paste and duplicate',
        keywords: ['copy', 'cut', 'paste', 'duplicate', 'clone', 'ctrl c', 'ctrl x', 'ctrl v', 'ctrl d', 'cmd c', 'cmd x', 'paste in place', 'same place', 'another floor'],
        features: ['kbd-copy-paste', 'kbd-cut', 'paste-in-place', 'opening-duplicate', 'paste-says-how-many'],
        shortcut: 'mod+C',
        hint: '⌘C or Ctrl+C copies furniture, rooms, outdoor areas and walls with their doors and windows; X cuts them (one Undo brings them back); V pastes them a little off to one side, or in the same place on another level; Shift+V pastes in place; D copies and pastes in one go. A door or window on its own gets its copy beside it in the wall, or in the wall you pick before pasting.',
      },
      {
        id: 'kbd-multi',
        label: 'Pick several things',
        keywords: ['multi select', 'select all', 'box select', 'marquee', 'group', 'ctrl click', 'several', 'rubber band'],
        features: ['multi-select', 'kbd-select-all', 'multi-select-panel'],
        shortcut: 'mod+A',
        hint: 'Ctrl or ⌘ and click adds to the selection; Ctrl or ⌘ and A picks everything on the floor; Shift and drag over empty ground picks what the box holds. Then drag, nudge, copy or delete them together.',
      },
      {
        id: 'kbd-fit',
        label: 'Fit the house or the block',
        keywords: ['zoom to fit', 'zoom all', 'frame', 'show everything'],
        features: ['kbd-fit'],
        shortcut: '0',
        hint: '0 fits the house in view; Shift+0 fits the whole block.',
      },
      { id: 'kbd-help', label: 'Show all the shortcuts', keywords: ['question mark', 'cheat sheet'], features: ['kbd-help'], shortcut: '?', hint: 'Press ? to list every shortcut.' },
      {
        id: 'kbd-tools',
        label: 'Tool keys',
        keywords: ['shortcuts', TOOL_KEYS.map(k => k.key).join(' ')],
        features: ['kbd-tool-shortcuts'],
        hint: `On the plan, press a tool’s letter: ${TOOL_KEYS.map(k => `${k.key} ${k.what}`).join(', ')}.`,
      },
      { id: 'kbd-undo', label: 'Undo key', keywords: ['shortcut', 'ctrl z', 'cmd z'], features: ['kbd-undo', 'undo-keeps-selection', 'undo-shows-level'], shortcut: 'mod+Z', hint: '⌘Z or Ctrl+Z undoes the last change, and what you had selected stays selected.' },
      { id: 'kbd-redo', label: 'Redo key', keywords: ['shortcut', 'ctrl y'], features: ['kbd-redo'], shortcut: 'mod+shift+Z', hint: '⌘⇧Z, Ctrl+Shift+Z or Ctrl+Y does it again.' },
      { id: 'kbd-save', label: 'Save key', keywords: ['shortcut', 'ctrl s', 'cmd s', 'save now'], features: ['kbd-save'], shortcut: 'mod+S', hint: '⌘S or Ctrl+S saves now and says where: in this browser, or to the cloud.' },
      { id: 'kbd-delete', label: 'Delete key', keywords: ['backspace', 'remove'], features: ['kbd-delete', 'delete-undo-toast'], shortcut: 'Delete', hint: 'Delete or Backspace removes what is selected on the plan; a toast says what went and has Undo.' },
      { id: 'kbd-escape', label: 'Escape key', keywords: ['finish', 'cancel', 'deselect'], features: ['kbd-escape'], shortcut: 'Esc', hint: 'Esc finishes a run of walls or drops a half-drawn outline; with nothing under way it goes back to Select from any tool, then clears the selection.' },
      { id: 'kbd-length', label: 'Type a length', keywords: ['exact', 'mm', 'dimension', 'angle', 'degrees', 'polar', 'metres'], features: ['kbd-typed-length', 'kbd-typed-angle'], shortcut: '0–9 ↵', hint: 'While drawing a wall or an outline, type a length in mm and press Enter. 3000<45 sets the angle too, 4.5m is metres, and @3000,-500 is across and up from the last corner.' },
      {
        id: 'kbd-square',
        // Both keys, each with its job, so Shift never reads as the one that turns snapping off.
        label: 'Keep a wall square (Shift), or turn snapping off (Alt or Option)',
        keywords: ['shift', 'ortho', 'straight', 'alt', 'option', 'snap', 'free', 'angle lock'],
        features: ['kbd-shift-square'],
        shortcut: 'shift / alt',
        hint: 'While drawing, hold Shift to keep the wall square to the house. Hold Alt (Option on a Mac) to turn snapping off for that move.',
      },
      {
        id: 'plan-snap-grid',
        label: 'Snapping and grid switches',
        keywords: ['snap', 'grid', 'snap to grid', 'graph paper', 'squares', 'snapping off'],
        features: ['snap-switch', 'plan-grid'],
        hint: 'Open the Key at the bottom left of the plan: Snapping turns snapping off and on, and Grid draws squares under the plan.',
      },
      {
        id: 'kbd-pan',
        label: 'Move the plan: Space and drag',
        keywords: ['pan', 'hand', 'scroll', 'trackpad', 'two fingers', 'space bar', 'move view'],
        features: ['kbd-space-pan'],
        shortcut: 'Space',
        hint: 'Hold Space and drag to move the plan, whatever is under the pointer. Two fingers on a trackpad move it too; pinch or the wheel zooms.',
      },
      {
        id: 'plan-right-click',
        label: 'Right-click menu on the plan',
        keywords: ['context menu', 'right click', 'secondary click', 'duplicate', 'flip', 'properties'],
        features: ['plan-context-menu'],
        hint: 'Right-click a wall, door, room, stair or piece of furniture on the plan for its actions; right-click bare ground for paste, snapping and the grid.',
      },
      {
        id: 'plan-type-length',
        label: 'Type a wall’s length on the plan',
        keywords: ['dimension', 'click the length', 'edit dimension', 'resize wall', 'exact length'],
        features: ['plan-dimension-type'],
        hint: 'With Select, click the length written beside a wall and type the new one. The ringed end is the one that moves.',
      },
      { id: 'kbd-close', label: 'Enter closes an outline', keywords: ['finish area', 'close roof'], features: ['kbd-enter-close'], shortcut: '↵', hint: 'Enter closes the area or roof outline you are drawing.' },
      { id: 'kbd-turn', label: 'Turn furniture', keywords: ['rotate', 'quarter turn'], features: ['kbd-furniture-turn'], shortcut: 'Q', hint: 'Q turns the piece you are placing, or the selected one, a quarter turn; Shift+Q turns it back.' },
      { id: 'kbd-mirror', label: 'Mirror furniture', keywords: ['flip furniture', 'mirror furniture', 'handed', 'left hand', 'right hand', 'corner sofa'], features: ['furniture-mirror'], shortcut: 'H', hint: 'H mirrors the selected corner sofa, L-shaped bench or desk, bath or pool left to right.' },
    ],
  },
]

// ---------------------------------------------------------------------------
// Lookups

export const areaById = (id: string): Area | undefined => AREAS.find(a => a.id === id)

/** A tab of an area, or its More. */
export function tabOf(area: Area, tab: string): Tab | undefined {
  if (tab === MORE) return { id: MORE, label: area.more.label, icon: area.more.icon, subtitle: area.more.subtitle, features: [] }
  return area.tabs.find(t => t.id === tab)
}

/** An area's tab ids, ending in More when it has anything in it. */
export const tabIds = (area: Area) => [...area.tabs.map(t => t.id), ...(area.more.items.length ? [MORE] : [])]

export type Place =
  | { kind: 'area'; area: Area }
  | { kind: 'tab'; area: Area; tab: Tab }
  | { kind: 'more'; area: Area; item: Entry }
  | { kind: 'home'; home: Home; item?: Entry }

/** Every entry in the menu with where it lives. */
export function allPlaces(): { entry: Entry; place: Place }[] {
  const out: { entry: Entry; place: Place }[] = []
  for (const area of AREAS) {
    out.push({ entry: area, place: { kind: 'area', area } })
    for (const tab of area.tabs) out.push({ entry: tab, place: { kind: 'tab', area, tab } })
    for (const item of area.more.items) out.push({ entry: item, place: { kind: 'more', area, item } })
  }
  for (const home of HOMES) {
    out.push({ entry: home, place: { kind: 'home', home } })
    for (const item of home.items) out.push({ entry: item, place: { kind: 'home', home, item } })
  }
  return out
}

/** Where a place is, in words: "Design › Ground › Cut and fill". */
export function placeName(place: Place): string {
  if (place.kind === 'area') return place.area.label
  if (place.kind === 'tab') return `${place.area.label} › ${place.tab.label}`
  if (place.kind === 'more') return `${place.area.label} › ${place.area.more.label}`
  return place.home.label
}

/** The entry whose home a feature is. */
export function homeOf(featureId: string): { entry: Entry; place: Place } | undefined {
  return allPlaces().find(p => p.entry.features.includes(featureId))
}
