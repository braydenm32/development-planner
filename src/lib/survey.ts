import { CUT_SHORT, type DxfDocument, type Vec3 } from './dxf'
import { bounds, convexHull, normalizeRing, signedArea, type Vec2 } from './geom'

/** What a layer holds: the shape of the ground, or a kind of site feature (see src/site). */
export type SurveyRole = 'contour' | 'boundary' | 'levels' | 'reference' | 'ignore'
export type FeatureRole =
  | 'tree'
  | 'easement'
  | 'fence'
  | 'paving'
  | 'building'
  | 'service-sewer'
  | 'service-stormwater'
  | 'service-water'
  | 'service-gas'
  | 'service-power'
  | 'service-telecom'
  | 'kerb'
  | 'feature'
export type LayerRole = SurveyRole | FeatureRole

export const ROLE_LABELS: Record<LayerRole, string> = {
  contour: 'Contours',
  boundary: 'Site boundary',
  levels: 'Spot levels (shape terrain)',
  reference: 'Reference points (display only)',
  ignore: 'Ignore',
  tree: 'Trees',
  easement: 'Easements',
  fence: 'Fences',
  paving: 'Driveways and paving',
  building: 'Buildings and sheds',
  'service-sewer': 'Sewer',
  'service-stormwater': 'Stormwater',
  'service-water': 'Water',
  'service-gas': 'Gas',
  'service-power': 'Power',
  'service-telecom': 'Telecom',
  kerb: 'Kerb or road edge',
  feature: 'Other site features',
}

export const SURVEY_ROLES: SurveyRole[] = ['contour', 'boundary', 'levels', 'reference', 'ignore']
export const FEATURE_ROLES: FeatureRole[] = [
  'tree',
  'easement',
  'fence',
  'paving',
  'building',
  'service-sewer',
  'service-stormwater',
  'service-water',
  'service-gas',
  'service-power',
  'service-telecom',
  'kerb',
  'feature',
]
export const isFeatureRole = (r: LayerRole | undefined): r is FeatureRole => !!r && (FEATURE_ROLES as string[]).includes(r)

export interface LayerInfo {
  name: string
  polylines: number
  closedPolylines: number
  points: number
  texts: number
  faces: number
  circles: number
  /** Blocks placed on the layer (trees, pits, poles). */
  inserts: number
  /** Blocks placed at a height other than RL 0, as spot levels drawn as blocks are; symbols sit at 0. */
  raisedInserts: number
  /** Polylines whose vertices all share one non-zero elevation. */
  levelPolylines: number
}

export interface SurveyPoint {
  x: number
  y: number
  z: number
  layer: string
}

export interface Contour {
  layer: string
  /** Representative elevation (median of vertices). */
  z: number
  major: boolean
  pts: Vec3[]
}

/** Survey data in a local frame: x = easting - origin[0], y = northing - origin[1], z = RL. */
export interface Survey {
  origin: Vec2
  boundary: Vec2[]
  boundaryIsGuess: boolean
  contours: Contour[]
  levels: SurveyPoint[]
  reference: SurveyPoint[]
  warnings: string[]
  /**
   * The file had no contours, so they were worked out from its spot levels (src/lib/madeContours.ts):
   * the step (m) between them, and between the labelled ones. Missing when the contours are the file's own.
   */
  madeContours?: { minor: number; major: number }
}

function isClosedRing(pts: Vec3[], closedFlag: boolean): boolean {
  if (pts.length < 3) return false
  if (closedFlag) return true
  const a = pts[0]
  const b = pts[pts.length - 1]
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6
}

export function analyzeLayers(doc: DxfDocument): LayerInfo[] {
  const map = new Map<string, LayerInfo>()
  const get = (name: string) => {
    let info = map.get(name)
    if (!info) {
      info = { name, polylines: 0, closedPolylines: 0, points: 0, texts: 0, faces: 0, circles: 0, inserts: 0, raisedInserts: 0, levelPolylines: 0 }
      map.set(name, info)
    }
    return info
  }
  for (const e of doc.entities) {
    const info = get(e.layer)
    if (e.kind === 'polyline') {
      info.polylines++
      if (isClosedRing(e.points, e.closed)) info.closedPolylines++
      const z0 = e.points[0]?.[2] ?? 0
      if (z0 !== 0 && e.points.every(p => Math.abs(p[2] - z0) < 1e-6)) info.levelPolylines++
    } else if (e.kind === 'point') info.points++
    else if (e.kind === 'text') info.texts++
    else if (e.kind === 'circle') info.circles++
    else if (e.kind === 'insert') {
      info.inserts++
      if (e.p[2] !== 0) info.raisedInserts++
    } else info.faces++
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Layer names that say what site feature a layer holds, checked word by word so that
 * "SW" (stormwater) doesn't match inside "SWALE_LEVELS". Earlier entries win.
 */
const FEATURE_NAMES: [RegExp, FeatureRole][] = [
  [/\b(easements?|ease|esmt|eas|row)\b/, 'easement'],
  [/\b(trees?|veg|vegetation|canopy|shrubs?|tpz|palms?)\b/, 'tree'],
  [/\b(fences?|fencing|fnc|fen)\b/, 'fence'],
  [/\b(kerbs?|curbs?|k ?& ?g|kg|road|roads|footpath|fp|edge of road|bitumen|seal)\b/, 'kerb'],
  [/\b(drive|driveway|dw|dwy|conc|concrete|pave|paving|pavement|pavers|path|paths|hardstand|crossover)\b/, 'paving'],
  [/\b(bldg|bldgs|building|buildings|shed|sheds|struct|structure|structures|house|dwelling|garage|carport)\b/, 'building'],
  [/\b(sew|sewer|sewerage|smh|sm)\b/, 'service-sewer'],
  [/\b(storm|stormwater|sw|swp|drain|drainage|pits?|rcp)\b/, 'service-stormwater'],
  [/\b(water|wtr|wm|hyd|hydrant)\b/, 'service-water'],
  [/\b(gas)\b/, 'service-gas'],
  [/\b(elec|electric|electrical|electricity|power|pwr|poles?|oh|ohw|lv|hv)\b/, 'service-power'],
  [/\b(tel|telstra|telecom|telecoms|comms|nbn|optic|optus)\b/, 'service-telecom'],
]

/** The site feature a layer's name suggests, if any. */
export function featureRoleFromName(name: string): FeatureRole | null {
  // Words: split on anything that isn't a letter or digit, and between letters and digits.
  const words = ` ${name
    .toLowerCase()
    .replace(/&/g, ' & ')
    .replace(/([a-z])([0-9])/g, '$1 $2')
    .replace(/[^a-z0-9&]+/g, ' ')} `
  for (const [re, role] of FEATURE_NAMES) if (re.test(words)) return role
  return null
}

function guessRole(info: LayerInfo): LayerRole {
  const n = info.name.toLowerCase()
  if (info.closedPolylines > 0 && /bound|lot|title|cadast|property|parcel|site/.test(n)) return 'boundary'
  if (info.polylines > 0 && /contour|cont|topo|^c[-_ ]/.test(n)) return 'contour'
  const feature = featureRoleFromName(info.name)
  if (feature) return feature
  if (info.texts > 0 && info.points + info.polylines + info.faces + info.inserts === 0) return 'ignore'
  // Spot levels drawn as blocks: only where the name says so or most sit at a height, as plain symbols (pits, signs) sit at 0.
  const blockLevels = info.inserts > 0 && (/spot|level|(^|[^a-z])rls?([^a-z]|$)/.test(n) || info.raisedInserts * 2 > info.inserts)
  if (info.points + info.faces > 0 || blockLevels) {
    if (/sketch|check|ref|my|own|tape/.test(n)) return 'reference'
    return 'levels'
  }
  if (info.polylines > 0 && info.levelPolylines >= info.polylines * 0.8) return 'contour'
  return 'ignore'
}

export function guessRoles(layers: LayerInfo[]): Record<string, LayerRole> {
  const roles: Record<string, LayerRole> = {}
  for (const l of layers) roles[l.name] = guessRole(l)
  return roles
}

/**
 * The DXF reads, but no layer set as contours or spot levels has any: the layers have to be
 * picked by hand (the start screen opens the layer review for it).
 */
export class NoGroundError extends Error {
  constructor() {
    super('No contours or spot levels found on the layers set to hold them. Pick which layers hold them under Site › More › Survey layers.')
    this.name = 'NoGroundError'
  }
}

/** A block's level from its RL, LEVEL, ELEV or HEIGHT attribute (in metres, as written), or null if it has none. */
function levelAttribute(attribs: Record<string, string>): number | null {
  for (const tag of ['RL', 'LEVEL', 'ELEV', 'HEIGHT']) {
    const m = attribs[tag]?.match(/^\s*(?:RL\s*)?([-+]?\d+(?:\.\d+)?)\s*m?\s*$/i)
    if (m) return Number(m[1])
  }
  return null
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Closer than this (m) to the middle of the survey is never "a long way from the rest". */
const FAR_MIN = 200
/** Nor is anything within this many times the usual distance from the middle. */
const FAR_TIMES = 20

/** Points nowhere near the others: a row of zeros, or a coordinate with a digit wrong. */
function farPoints(pts: Vec2[]): Vec2[] {
  const mid: Vec2 = [median(pts.map(p => p[0])), median(pts.map(p => p[1]))]
  const from = pts.map(p => Math.hypot(p[0] - mid[0], p[1] - mid[1]))
  const far = Math.max(FAR_MIN, FAR_TIMES * median(from))
  return pts.filter((_, i) => from[i] > far)
}

/** A closed shape smaller than this (m²) on the boundary layer is a mark or a symbol, not a lot. */
const LOT_MIN = 20

/** The areas (m²) of the different lots among the closed boundaries, largest first: one drawn twice counts once. */
function lotAreas(rings: Vec2[][]): number[] {
  const lots: { area: number; at: Vec2 }[] = []
  for (const r of rings) {
    const area = Math.abs(signedArea(r))
    if (r.length < 3 || area < LOT_MIN) continue
    // The middle of its extent: steady even in full MGA coordinates.
    const b = bounds(r)
    const at: Vec2 = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]
    if (!lots.some(l => Math.abs(l.area - area) <= 0.01 * Math.max(l.area, area) && Math.hypot(l.at[0] - at[0], l.at[1] - at[1]) < 1)) lots.push({ area, at })
  }
  return lots.map(l => l.area).sort((a, b) => b - a)
}

export function buildSurvey(doc: DxfDocument, roles: Record<string, LayerRole>): Survey {
  const warnings: string[] = doc.cutShort ? [CUT_SHORT] : []
  const rawContours: { layer: string; pts: Vec3[] }[] = []
  const rings: Vec2[][] = []
  const levels: SurveyPoint[] = []
  const reference: SurveyPoint[] = []
  /** Blocks on a spot levels layer with no height: placed at RL 0 with no level attribute. */
  let levelessBlocks = 0

  for (const e of doc.entities) {
    const role = roles[e.layer] ?? 'ignore'
    if (role === 'ignore') continue
    if (e.kind === 'polyline') {
      if (role === 'contour' && e.points.length >= 2) rawContours.push({ layer: e.layer, pts: e.points })
      else if (role === 'boundary' && isClosedRing(e.points, e.closed)) {
        rings.push(e.points.map(p => [p[0], p[1]] as Vec2))
      }
    } else if (e.kind === 'point' || e.kind === 'face') {
      const pts = e.kind === 'point' ? [e.p] : e.points
      const target = role === 'levels' ? levels : role === 'reference' ? reference : null
      if (target) for (const p of pts) target.push({ x: p[0], y: p[1], z: p[2], layer: e.layer })
    } else if (e.kind === 'insert' && (role === 'levels' || role === 'reference')) {
      // A spot level drawn as a block: placed at its level, or at 0 with the level in an attribute.
      const z = e.p[2] !== 0 ? e.p[2] : levelAttribute(e.attribs)
      if (z !== null) (role === 'levels' ? levels : reference).push({ x: e.p[0], y: e.p[1], z, layer: e.layer })
      else if (role === 'levels') levelessBlocks++
    }
  }

  // Pick the largest closed ring as the site boundary.
  let boundaryWorld: Vec2[] | null = null
  let best = 0
  for (const r of rings) {
    const ring = normalizeRing(r)
    const a = Math.abs(signedArea(ring))
    if (ring.length >= 3 && a > best) {
      best = a
      boundaryWorld = ring
    }
  }
  const lots = lotAreas(rings.map(normalizeRing))
  if (lots.length > 1) warnings.push(`This survey shows ${lots.length} lots. The largest, ${Math.round(lots[0]).toLocaleString()} m², is used.`)

  const allXY: Vec2[] = [
    ...rawContours.flatMap(c => c.pts.map(p => [p[0], p[1]] as Vec2)),
    ...levels.map(p => [p.x, p.y] as Vec2),
  ]
  if (allXY.length < 3) {
    throw new NoGroundError()
  }

  let boundaryIsGuess = false
  if (!boundaryWorld) {
    boundaryWorld = normalizeRing(convexHull(allXY))
    boundaryIsGuess = true
    warnings.push('No site boundary found, so the extent of the survey data is used instead.')
    const far = farPoints(allXY)
    if (far.length) {
      const [x, y] = far[0]
      const at = `at easting ${x.toFixed(2)}, northing ${y.toFixed(2)}`
      warnings.push(
        `${far.length === 1 ? `1 point is a long way from the rest (${at})` : `${far.length} points are a long way from the rest (the first ${at})`}, so the block comes out far too big and its ground is only rough. Correct or remove ${far.length === 1 ? 'it' : 'them'} in the file, then replace the survey.`,
      )
    }
  }

  const b = bounds(boundaryWorld)
  const origin: Vec2 = [Math.floor(b.minX), Math.floor(b.minY)]
  const local = (x: number, y: number): Vec2 => [x - origin[0], y - origin[1]]

  let zeroContours = 0
  const contours: Contour[] = rawContours.map(c => {
    const z = median(c.pts.map(p => p[2]))
    if (z === 0) zeroContours++
    const layerMajor = /major|index/i.test(c.layer)
    return {
      layer: c.layer,
      z,
      major: layerMajor || Math.abs(z - Math.round(z)) < 1e-6,
      pts: c.pts.map(p => {
        const [x, y] = local(p[0], p[1])
        return [x, y, p[2]] as Vec3
      }),
    }
  })
  if (zeroContours > 0) {
    warnings.push(`${zeroContours} contour line(s) have an elevation of 0, so they may be missing their heights.`)
  }
  // A 2D survey may write each level only as text beside its point, leaving the point at 0.
  const zeroLevels = levels.filter(p => p.z === 0).length + levelessBlocks
  if (zeroLevels > 0) {
    warnings.push(`${zeroLevels} spot level(s) have an RL of 0, so they may be missing their heights.`)
  }

  const toLocal = (p: SurveyPoint): SurveyPoint => {
    const [x, y] = local(p.x, p.y)
    return { ...p, x, y }
  }

  return {
    origin,
    boundary: boundaryWorld.map(p => local(p[0], p[1])),
    boundaryIsGuess,
    contours,
    levels: levels.map(toLocal),
    reference: reference.map(toLocal),
    warnings,
  }
}
