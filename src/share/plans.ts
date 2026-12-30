import { pageKey } from './pages'
import { houseOnSite } from './siteHouse'
import { CAVEAT_LINE } from '../legal/caveat'
import { DRIVE_RUN, driveVerdict, gradeText } from '../lib/drape'
import { centroidOf, pointInPolygon, signedArea, type Vec2 } from '../lib/geom'
import { planTurn } from '../lib/orientation'
import { labelsContour } from '../lib/madeContours'
import type { Survey } from '../lib/survey'
import { furnitureCorners, furnitureSymbol } from '../plan/furniture'
import { levelSummaries } from '../plan/keyNumbers'
import { buildingFootprint, buildingOutline, planarFaces, roomShape, sliceAlong, wallPolygons } from '../plan/geometry'
import {
  areaKind,
  areaGoesWith,
  floorRL,
  fromSite,
  houseWalls,
  isRetaining,
  pointOnWall,
  sortedLevels,
  wallDir,
  wallLength,
  type AreaKind,
  type Furniture,
  type Level,
  type Opening,
  type Plan,
  type Wall,
} from '../plan/model'
import { CHANGED, contourText, labelPoint, type ContourRun, type FinishedContours } from '../plan/finishedContours'
import { superlevel } from '../plan/groundOverlay'
import { onNaturalGround, roomFloorNote } from '../plan/floorTypes'
import { driveDesign, driveEndPoints, driveGround, gradeOf, type DriveGround } from '../plan/driveway'
import { garageDoorSymbol } from '../plan/garageDoor'
import { styleSymbol } from '../plan/openingStyles'
import { setbackDims } from '../plan/setbacks'
import { retainingProfiles } from '../plan/retaining'
import { stepsOutline } from '../landscape/calc'
import { landName, landOf } from '../landscape/model'
import type { Heightfield, Terrain } from '../lib/terrain'
import { fallText, roofGeometry } from '../plan/roof'
import { stairArrivesAt, stairLayout } from '../plan/stairs'
import type { SiteFeature } from '../site/model'
import { drawFeatureAreas, drawFeatureLegend, drawFeatureMarks, sheetFeatures, type SheetArgs } from '../site/sheet'
import type { SiteWarning } from '../site/warnings'
import type { StormwaterSheet } from '../drainage/stormwater'
import type { ShadowDiagram } from '../sun/facts'
import { drawShadowKey, drawShadowLabels, drawShadows } from '../sun/sheet'
import { alongRun, LabelSheet, lineThroughBox, nameLayouts, overlaps, OVER_WORDS, type LabelLine, type Pt } from './labels'
import { fitText, PdfDocument, PdfPage, textBoxes, textWidth, wrapText, type Box, type PdfImage, type RGB } from './pdfWriter'
import { sectionsOf } from '../sections/lines'
import { drawingSheets, drawSectionMarks } from '../sections/sheets'
import { roofCoveredBy, roofEavesRL } from '../plan/roofline'
import { sketchPolyline } from '../sketch/geometry'
import { sketchOf } from '../sketch/ops'
import { colourOf, sketchLegend, SKETCH_PAINT } from '../sketch/colours'
import { FLOOR_AREA_SHORT } from '../plan/floorAreaWords'

import type { FloorScale, Paper } from './floorScale'
import { mm } from '../shell/format'

export { FLOOR_SCALES, floorScaleOf, type FloorScale, type Paper } from './floorScale'

export interface PlanSetInput {
  plan: Plan
  survey: Survey
  /** Site area (m²), for coverage. */
  siteArea: number
  /** Cut and fill volumes (m³), if worked out. */
  earthworks: { cut: number; fill: number; maxCut?: number; maxFill?: number } | null
  /** The finished ground, for the heights of retaining walls. */
  ground?: Heightfield
  /** The finished ground with the driveways graded in, for their grades (from the cut and fill). */
  drive?: DriveGround
  /** The finished ground's contours, drawn on the site plan when the ground is cut or filled. */
  contours?: FinishedContours | null
  up: 'house' | number
  paper: Paper
  /** Draw the furniture on the floor plans (on unless false). */
  furniture?: boolean
  /** Draw the sketch layer (sketch lines and kept measurements) on every floor plan; off unless true. */
  sketch?: boolean
  title: string
  date: string
  /** Site features to draw on the site plan (survey local frame), and the warnings about them. */
  site?: { features: SiteFeature[]; warnings: SiteWarning[] }
  /** The stormwater concept: a dashed path on the site plan and its key numbers (src/drainage). */
  stormwater?: StormwaterSheet | null
  /** The natural ground, for the sections and elevations; without it they're left out. */
  terrain?: Terrain
  /** The house's shadows on 21 June, for a shadow diagram sheet (src/sun); none without. */
  shadows?: ShadowDiagram | null
  /** Pages of the plan set left unticked in Share › Plans, by their keys (./pages.ts). The DA pack keeps every page. */
  leaveOut?: readonly string[]
  /** The scale of the floor and roof plans: Auto (or missing) fits them, a number prints 1:that. */
  floorScale?: FloorScale
  /** A faint aerial photo under the site plan (Share › Plans, off unless ticked; never in a shared view). */
  aerial?: SheetAerial | null
}

/** The aerial photo for under the site plan: a JPEG square to the survey grid over `box` (survey local frame). */
export interface SheetAerial extends PdfImage {
  box: { x0: number; y0: number; x1: number; y1: number }
}

/** The licence line printed with the photo (as the state's ground levels are credited: src/map/elevation.ts). */
export const AERIAL_CREDIT = 'Aerial photo © State of New South Wales (Spatial Services, Department of Customer Service), CC BY 4.0'


const PAPER: Record<Paper, [number, number]> = { A3: [420, 297], A4: [297, 210] }
const SCALES = [20, 50, 100, 200, 250, 500, 1000, 2000]

const INK: RGB = [0.13, 0.15, 0.18]
const GREY: RGB = [0.45, 0.48, 0.52]
const LIGHT: RGB = [0.75, 0.77, 0.8]
const ACCENT: RGB = [0.18, 0.44, 0.38]
const AREA_FILL: Record<AreaKind, RGB> = {
  slab: [0.86, 0.86, 0.84],
  driveway: [0.8, 0.8, 0.78],
  deck: [0.87, 0.78, 0.66],
  garden: [0.82, 0.9, 0.76],
}
const RW_FILL: RGB = [0.72, 0.66, 0.56]
const NATURAL_MAJOR: RGB = [0.62, 0.55, 0.45]
const NATURAL_MINOR: RGB = [0.8, 0.76, 0.7]
const STORM: RGB = [0.12, 0.44, 0.7]
/** Cut and fill on the DA pack's cut and fill plan: warm where the ground is lowered, blue where it's raised. */
const CUT_TINT: RGB = [0.96, 0.82, 0.66]
const FILL_TINT: RGB = [0.74, 0.85, 0.95]
const ROOF_FILL: RGB = [0.93, 0.93, 0.94]
/** The floor of a room on piers, on its plan. */
const PIERS_TINT: RGB = [0.95, 0.93, 0.88]
const FURNITURE: RGB = [0.42, 0.45, 0.5]
const AREA_LABEL: Record<AreaKind, string> = { slab: 'Concrete slab', driveway: 'Driveway', deck: 'Deck', garden: 'Garden' }

const upright = (deg: number) => {
  let a = deg
  while (a > 90) a -= 180
  while (a <= -90) a += 180
  return a
}

/** Plan coordinates (house frame, metres) to paper millimetres. */
export interface View {
  P: (p: Vec2) => [number, number]
  scale: number
  /** Paper angle (degrees) of a plan direction. */
  angle: (d: Vec2) => number
  /** Paper millimetres per metre. */
  k: number
}

interface FitOptions {
  /** At 1:`prefer` whether they fit or not. */
  exact?: boolean
  /** Boxes on the sheet the drawing keeps clear of, the key numbers and the keys, with `pad` mm between for the lengths written outside it. */
  clear?: readonly Box[]
  pad?: number
}

/**
 * Fits `points` in `area` at the first standard scale from `prefer` up that holds them: in the
 * middle of the sheet, or as little to the side as keeps it clear of the boxes there.
 */
function makeView(points: Vec2[], rho: number, area: { x: number; y: number; w: number; h: number }, prefer: number, { exact = false, clear = [], pad = 6 }: FitOptions = {}): View {
  const c = Math.cos(rho)
  const s = Math.sin(rho)
  const rot = (p: Vec2): Vec2 => [p[0] * c - p[1] * s, p[0] * s + p[1] * c]
  const r = points.map(rot)
  const minX = Math.min(...r.map(p => p[0]))
  const maxX = Math.max(...r.map(p => p[0]))
  const minY = Math.min(...r.map(p => p[1]))
  const maxY = Math.max(...r.map(p => p[1]))
  const w = Math.max(maxX - minX, 1)
  const h = Math.max(maxY - minY, 1)
  const centre: Pt = [area.x + area.w / 2, area.y + area.h / 2]
  const fits = (sc: number) => (w * 1000) / sc <= area.w * 0.9 && (h * 1000) / sc <= area.h * 0.9
  const placed = (sc: number) => clearCentre(centre, (w * 1000) / sc / 2 + pad, (h * 1000) / sc / 2 + pad, area, clear)
  const scales = SCALES.filter(sc => sc >= prefer && fits(sc))
  const scale = exact ? prefer : (scales.find(placed) ?? scales[0] ?? SCALES[SCALES.length - 1])
  const [ox, oy] = placed(scale) ?? centre
  const k = 1000 / scale
  const mx = (minX + maxX) / 2
  const my = (minY + maxY) / 2
  return {
    scale,
    k,
    P: p => {
      const q = rot(p)
      return [ox + (q[0] - mx) * k, oy + (q[1] - my) * k]
    },
    angle: d => (Math.atan2(d[0] * s + d[1] * c, d[0] * c - d[1] * s) * 180) / Math.PI,
  }
}

/** The place nearest `centre` for a drawing reaching `hw` by `hh` each way from its middle, inside `area` and clear of the boxes; null when there's none. */
function clearCentre(centre: Pt, hw: number, hh: number, area: { x: number; y: number; w: number; h: number }, clear: readonly Box[]): Pt | null {
  const meets = (x: number, y: number) => clear.some(b => x - hw < b[2] - 1e-6 && x + hw > b[0] + 1e-6 && y - hh < b[3] - 1e-6 && y + hh > b[1] + 1e-6)
  if (!meets(centre[0], centre[1])) return centre
  // The nearest clear place has the drawing up against the side of a box, or still in the middle that way.
  const xs = [centre[0], ...clear.flatMap(b => [b[0] - hw, b[2] + hw])].filter(x => x - hw >= area.x - 1e-6 && x + hw <= area.x + area.w + 1e-6)
  const ys = [centre[1], ...clear.flatMap(b => [b[1] - hh, b[3] + hh])].filter(y => y - hh >= area.y - 1e-6 && y + hh <= area.y + area.h + 1e-6)
  let best: Pt | null = null
  let far = Infinity
  for (const x of xs)
    for (const y of ys) {
      const d = Math.hypot(x - centre[0], y - centre[1])
      if (d < far && !meets(x, y)) [best, far] = [[x, y], d]
    }
  return best
}

/**
 * What a floor plan sheet has to fit: the level's walls, its stairs and the ones that come up to it. Outdoor areas, retaining
 * walls and sketch lines can reach across the block (they are on the site plan); on a floor plan
 * they are drawn as far as the sheet goes. A level with no house on it fits whatever it has.
 */
function floorExtent(plan: Plan, level: string, furniture: boolean): Vec2[] {
  const walls = houseWalls(plan.walls.filter(w => w.level === level))
  const house = [...walls.flatMap(w => [w.a, w.b]), ...buildingOutline(planarFaces(walls)).outlines.flat(), ...plan.stairs.filter(x => x.level === level || stairArrivesAt(plan, x, level)).flatMap(x => stairLayout(x).outline)]
  if (house.length) return house
  const rest = [
    ...plan.areas.filter(a => areaGoesWith(a, level)).flatMap(a => a.pts),
    ...plan.walls.filter(w => w.level === level).flatMap(w => [w.a, w.b]),
    ...(furniture ? plan.furniture.filter(f => f.level === level).flatMap(furnitureCorners) : []),
  ]
  return rest.length
    ? rest
    : [
        [0, 0],
        [5, 5],
      ]
}

/**
 * The one scale Auto prints every floor plan and the roof plan at, so the sheets lay over each
 * other: the largest of 1:50, 1:100, 1:200 … that fits the biggest of them in the drawing area.
 */
export function autoFloorScale(plan: Plan, up: 'house' | number, area: SheetFrame['area'], furniture = true): number {
  const rho = planTurn(up, plan.placement.rotation)
  const scales = sortedLevels(plan)
    .filter(l => [...plan.walls, ...plan.stairs].some(x => x.level === l.id) || plan.areas.some(a => areaGoesWith(a, l.id)))
    .map(l => makeView(floorExtent(plan, l.id, furniture), rho, area, 50).scale)
  const roofs = plan.roofs.map(r => roofGeometry(r)).filter(g => !g.error && g.outline.length >= 3)
  if (roofs.length) scales.push(makeView(roofs.flatMap(g => g.outline), rho, area, 50).scale)
  return Math.max(50, ...scales)
}

/** Room a floor plan keeps beside the house for its overall dimensions (mm on the paper, each side). */
const DIMENSION_ROOM = 12

/**
 * The floor and roof plan sheets that would really be cut off at a picked scale: what each one
 * draws (and, on a floor plan with a house, its overall dimensions) runs past the drawing area.
 * Auto keeps a tenth of the sheet spare around them, so a scale finer than Auto's can still fit:
 * this is the test for the warning, not Auto's. Names are the levels' and "roof".
 */
export function floorScaleCutOff(plan: Plan, up: 'house' | number, area: SheetFrame['area'], scale: number, furniture = true): string[] {
  const rho = planTurn(up, plan.placement.rotation)
  const c = Math.cos(rho)
  const s = Math.sin(rho)
  const runsPast = (points: Vec2[], room: number) => {
    const xs = points.map(p => p[0] * c - p[1] * s)
    const ys = points.map(p => p[0] * s + p[1] * c)
    const k = 1000 / scale
    return (Math.max(...xs) - Math.min(...xs)) * k + 2 * room > area.w + 1e-6 || (Math.max(...ys) - Math.min(...ys)) * k + 2 * room > area.h + 1e-6
  }
  const out: string[] = []
  for (const l of sortedLevels(plan)) {
    if (![...plan.walls, ...plan.stairs].some(x => x.level === l.id) && !plan.areas.some(a => areaGoesWith(a, l.id))) continue
    const hasHouse = houseWalls(plan.walls.filter(w => w.level === l.id)).length > 0
    if (runsPast(floorExtent(plan, l.id, furniture), hasHouse ? DIMENSION_ROOM : 0)) out.push(l.name)
  }
  const roofs = plan.roofs.map(r => roofGeometry(r)).filter(g => !g.error && g.outline.length >= 3)
  if (roofs.length && runsPast(roofs.flatMap(g => g.outline), 0)) out.push('roof')
  return out
}

/** Where the drawings go on a sheet: the paper, its frame, and the strip the title block takes at the bottom. */
export interface SheetFrame {
  paper: Paper
  W: number
  H: number
  margin: number
  /** Height of the title block strip along the bottom of the frame (mm). */
  strip: number
  small: boolean
  /** The drawing area, above the strip. */
  area: { x: number; y: number; w: number; h: number }
}

/** The plan set's frame on this paper; the DA pack asks for a taller strip for its title block. */
export function sheetFrame(paper: Paper, strip?: number): SheetFrame {
  const [W, H] = PAPER[paper]
  const small = paper === 'A4'
  const margin = 10
  const s = strip ?? (small ? 22 : 26)
  return { paper, W, H, margin, strip: s, small, area: { x: margin + 4, y: margin + s + 6, w: W - 2 * margin - 8, h: H - 2 * margin - s - 10 } }
}

/** What a sheet shows, so the DA pack can put them in its own order and say which it has. */
export type SheetKind = 'site' | 'floor' | 'roof' | 'section' | 'elevation' | 'shadow' | 'cutFill' | 'stormwater'

export interface PlanSheet {
  kind: SheetKind
  /** Which page of Share › Plans' list it is (./pages.ts): its kind, or each floor its own. */
  key: string
  name: string
  /** Sections and elevations have no north arrow. */
  north: boolean
  /** Nothing drawn on it yet (a floor with no walls): the DA pack leaves it out and lists it as not drawn. */
  empty?: boolean
  draw: (pg: PdfPage) => View
}

/**
 * A scale bar of five blocks, a round length at least 30 mm long (or the longest that fits in `max` mm),
 * centred on `cx` with its base at `y`. Returns its ends.
 */
export function drawScaleBar(pg: PdfPage, view: View, cx: number, y: number, t = 1, max?: number): { x0: number; x1: number } {
  const lengths = [0.5, 1, 2, 5, 10, 20, 50, 100]
  const L = max === undefined ? (lengths.find(l => l * view.k >= 30) ?? 100) : ([...lengths].reverse().find(l => l * view.k <= max) ?? lengths[0])
  const bw = L * view.k
  const bx = cx - bw / 2
  for (let i = 0; i < 5; i++) {
    pg.lineWidth(0.2).stroke(INK).fill(i % 2 ? [1, 1, 1] : INK)
    pg.rect(bx + (bw * i) / 5, y, bw / 5, 1.6, 'both')
  }
  pg.text(bx, y + 3.2, '0', { size: 2.4 * t, align: 'center' })
  pg.text(bx + bw, y + 3.2, `${L} m`, { size: 2.4 * t, align: 'center' })
  return { x0: bx, x1: bx + bw }
}

/** A north arrow in a circle of radius `r` at (ax, ay), pointing `north` radians anticlockwise from the paper's x axis. */
export function drawNorthArrow(pg: PdfPage, north: number, ax: number, ay: number, r: number, t = 1) {
  const tip: [number, number] = [ax + Math.cos(north) * r, ay + Math.sin(north) * r]
  const back = (a: number, d: number): [number, number] => [ax + Math.cos(north + a) * d, ay + Math.sin(north + a) * d]
  pg.lineWidth(0.25).stroke(INK).circle(ax, ay, r * 1.05, 'stroke')
  pg.fill(INK).shape([[tip, back(2.6, r * 0.7), [ax, ay], back(-2.6, r * 0.7)]], 'fill')
  pg.text(tip[0] + Math.cos(north) * 2.5, tip[1] + Math.sin(north) * 2.5, 'N', { size: 3 * t, font: 'bold', align: 'center', baseline: 'middle' })
}

/** Paper angle (radians) of north on a sheet of this plan drawn with `view`. */
export function northAngle(plan: Plan, view: View): number {
  const t = (plan.placement.rotation * Math.PI) / 180
  // Site north (0, 1) turned into the house frame.
  return view.angle([Math.sin(t), Math.cos(t)]) * (Math.PI / 180)
}

/** Every sheet of drawings for the house as one PDF. */
export function planSetPdf(input: PlanSetInput): Uint8Array {
  const frame = sheetFrame(input.paper)
  const { W, H, margin, strip, small } = frame
  const doc = new PdfDocument(input.title)
  // The cut and fill plan and the stormwater sheet are the DA pack's own (src/da); here both are on the site plan.
  // A floor with nothing on it has no page: Share › Plans lists it as not drawn yet.
  const leaveOut = input.leaveOut ?? []
  const sheets = planSheets(input, frame).filter(s => s.kind !== 'cutFill' && s.kind !== 'stormwater' && !s.empty && !leaveOut.includes(s.key))
  if (!sheets.length) throw new Error('Tick at least one page to put in the PDF.')
  sheets.forEach((sheet, i) => {
    const pg = doc.addPage(W, H)
    pg.round()
    const view = sheet.draw(pg)
    titleBlock(pg, sheet.name, view, i + 1, sheets.length, sheet.north)
  })
  return doc.output()

  function titleBlock(pg: PdfPage, name: string, view: View, n: number, of: number, northArrow: boolean) {
    const x0 = margin
    const y0 = margin
    const w = W - 2 * margin
    pg.lineWidth(0.5).stroke(INK).rect(margin, margin, W - 2 * margin, H - 2 * margin, 'stroke')
    pg.lineWidth(0.35).line([x0, y0 + strip], [x0 + w, y0 + strip])
    const t = small ? 0.85 : 1
    // A long name is set smaller, or cut with "…", before it reaches the scale bar in the middle.
    const room = w / 2 - 35
    const title = fitText(input.title, room, 5 * t, 'bold')
    const sheet = fitText(name, room, 4 * t)
    pg.text(x0 + 5, y0 + strip - 9 * t, title.lines[0] ?? '', { size: title.size, font: 'bold' })
    pg.text(x0 + 5, y0 + strip - 16 * t, sheet.lines[0] ?? '', { size: sheet.size })
    pg.text(x0 + 5, y0 + 4, 'Concept plan only. Check all dimensions and levels on site before building.', { size: 2.2 * t, color: GREY })
    // The one caveat every result carries out of the app, in the margin under the frame.
    pg.text(x0, y0 - 4.5, CAVEAT_LINE, { size: 2.2 * t, color: GREY })

    // Scale, north arrow and sheet number on the right.
    const right = x0 + w - 5
    pg.text(right, y0 + strip - 9 * t, `Sheet ${n} of ${of}`, { size: 3.2 * t, align: 'right', font: 'bold' })
    pg.text(right, y0 + strip - 15 * t, `Scale 1:${view.scale} at ${input.paper}`, { size: 3 * t, align: 'right' })
    pg.text(right, y0 + strip - 20.5 * t, input.date, { size: 2.6 * t, align: 'right', color: GREY })

    const bar = drawScaleBar(pg, view, x0 + w * 0.5, y0 + strip / 2 - 1, t)
    // North arrow (sections and elevations have none)
    if (northArrow) drawNorthArrow(pg, northAngle(input.plan, view), bar.x1 + 22, y0 + strip / 2, strip * 0.26, t)
  }
}

/**
 * Each sheet the house's drawings can make, in the plan set's order, ready to draw on a page of
 * `frame`: the plan set (above) and the DA pack (src/da/pack.ts) both draw from these, each with
 * its own title block.
 */
export function planSheets(input: PlanSetInput, frame: SheetFrame): PlanSheet[] {
  const { plan, survey } = input
  /** On the sheets that call the contours the natural ground's: whose lines they are, when the file had none. */
  const madeNote = survey.madeContours ? ['The natural contours are worked out from the spot levels, not surveyed.'] : []
  const { W, H, margin, strip, area } = frame
  const rho = planTurn(input.up, plan.placement.rotation)
  const levels = sortedLevels(plan)
  const outlineOf = (l: Level) => buildingOutline(planarFaces(plan.walls.filter(w => w.level === l.id))).outlines
  // The building on the block: every level on the ground, and the upper storeys (./siteHouse.ts).
  const house = houseOnSite(plan)
  // Every floor plan and the roof plan at one scale: the one picked, or the one that fits them all.
  const floorScale = input.floorScale && input.floorScale !== 'auto' ? input.floorScale : autoFloorScale(plan, input.up, area, input.furniture !== false)
  const areaBox: [number, number][] = [
    [area.x, area.y],
    [area.x + area.w, area.y],
    [area.x + area.w, area.y + area.h],
    [area.x, area.y + area.h],
  ]
  const roofs = plan.roofs.map(r => ({ roof: r, g: roofGeometry(r) })).filter(x => !x.g.error && x.g.outline.length >= 3)
  const retaining = plan.walls.filter(isRetaining)
  const retainingPolys = wallPolygons(retaining)
  const profiles = input.ground ? retainingProfiles(plan, survey.origin, input.ground) : []

  const sheets: PlanSheet[] = []
  sheets.push({ kind: 'site', key: 'site', name: 'Site plan', north: true, draw: pg => siteSheet(pg) })
  for (const l of levels) {
    const empty = ![...plan.walls, ...plan.stairs].some(x => x.level === l.id) && !plan.areas.some(a => areaGoesWith(a, l.id))
    sheets.push({ kind: 'floor', key: pageKey('floor', l.id), name: `${l.name} plan`, north: true, empty, draw: pg => floorSheet(pg, l) })
  }
  if (roofs.length) sheets.push({ kind: 'roof', key: 'roof', name: 'Roof plan', north: true, draw: pg => roofSheet(pg) })
  // Sections and elevations (src/sections), at their own scale, with no north arrow.
  if (input.terrain) {
    for (const s of drawingSheets({ plan, survey, terrain: input.terrain, finished: input.ground }, area)) {
      sheets.push({ kind: s.kind, key: s.kind, name: s.name, north: false, draw: pg => (s.draw(pg), { scale: s.scale, k: 1000 / s.scale, P: p => [p[0], p[1]], angle: () => 90 }) })
    }
  }
  const shadows = input.shadows
  if (shadows?.shadows.some(x => x.shadow)) sheets.push({ kind: 'shadow', key: 'shadow', name: 'Shadow diagram, 21 June', north: true, draw: pg => shadowSheet(pg, shadows) })
  // The DA pack's two: cut and fill once the ground is cut or filled, and the stormwater concept once there is one.
  const natural = input.terrain?.grid
  const finished = input.ground
  if (input.earthworks && natural && finished && natural !== finished && input.contours?.any) {
    sheets.push({ kind: 'cutFill', key: 'cutFill', name: 'Cut and fill plan', north: true, draw: pg => cutFillSheet(pg, natural, finished) })
  }
  const storm = input.stormwater
  if (storm) sheets.push({ kind: 'stormwater', key: 'stormwater', name: 'Stormwater concept', north: true, draw: pg => stormwaterPlanSheet(pg, storm) })
  return sheets

  // ---------------------------------------------------------------------------

  function ring(view: View, r: Vec2[]): [number, number][] {
    return r.map(view.P)
  }

  /**
   * Paths, outdoor steps, garden beds and fences (src/landscape), as the site plan shows outdoor
   * areas: beds and steps filled, paths and fences as their lines. Returns what names each one.
   */
  function landscaping(pg: PdfPage, view: View, tf: (p: Vec2) => Vec2, on: LabelSheet): (() => void)[] {
    const o = survey.origin
    const at = (p: Vec2) => tf([p[0] - o[0], p[1] - o[1]])
    return landOf(plan).map(piece => {
      const pts = piece.pts.map(at)
      const paper = ring(view, pts)
      if (piece.kind === 'bed') {
        pg.lineWidth(0.3).stroke(GREY).fill(AREA_FILL.garden).shape([paper], 'both')
        on.fill(paper, AREA_FILL.garden)
        on.path(paper, true)
      } else if (piece.kind === 'steps') {
        const outline = ring(view, stepsOutline(pts[0], pts[1], piece.width))
        pg.lineWidth(0.25).stroke(INK).fill(LIGHT).shape([outline], 'both')
        on.fill(outline, LIGHT)
        on.path(outline, true)
      } else {
        pg.lineWidth(piece.kind === 'fence' ? 0.45 : Math.max(0.3, piece.width * view.k * 0.9)).stroke(piece.kind === 'fence' ? INK : LIGHT)
        for (let i = 1; i < paper.length; i++) pg.line(paper[i - 1], paper[i])
        if (piece.kind === 'fence') on.path(paper)
      }
      const c = view.P(piece.kind === 'bed' ? centroidOf(pts) : pts[0])
      const line: LabelLine = { dy: 0.5, text: piece.kind === 'fence' ? `${landName(piece)} ${piece.height.toFixed(1)} m` : landName(piece), size: 2, color: GREY }
      return () => {
        // Beside the start of a path, steps or a fence; in the middle of a bed, or as near as is clear.
        const near: Pt[] = [[c[0] - 14, c[1] - 14], [c[0] + 14, c[1] - 14], [c[0] + 14, c[1] + 14], [c[0] - 14, c[1] + 14]]
        on.block(c, [{ lines: [line], cost: 0 }], piece.kind === 'bed' ? paper : near, { back: piece.kind === 'path' ? LIGHT : undefined })
      }
    })
  }

  // ---- Site plan ----
  function siteSheet(pg: PdfPage): View {
    const tf = (p: Vec2) => fromSite(p, plan.placement, survey.origin)
    const boundary = survey.boundary.map(tf)
    const features = input.site ? sheetFeatures(input.site.features, survey.boundary) : []

    // Key numbers
    const footprint = buildingFootprint(plan)
    // The app's one floor area (the strip, Overview, Costs): every level to the outside of its walls.
    const floorArea = levelSummaries(plan).reduce((t, s) => t + s.gross.area, 0)
    const rows: [string, string][] = [
      ['Site area', `${input.siteArea.toFixed(0)} m²`],
      ...(floorArea > 0 ? [[`Floor area, all levels (${FLOOR_AREA_SHORT})`, `${floorArea.toFixed(2)} m²`] as [string, string]] : []),
      ['Building footprint, seen from above (all levels)', `${footprint.toFixed(2)} m²`],
      ['Site coverage', `${((footprint / Math.max(input.siteArea, 1)) * 100).toFixed(1)}%`],
      ...fflRows(),
    ]
    if (input.earthworks) rows.push(['Cut / fill', `${input.earthworks.cut.toFixed(1)} / ${input.earthworks.fill.toFixed(1)} m³`])
    if (profiles.length) {
      rows.push(['Retaining walls', `${profiles.reduce((t, p) => t + p.length, 0).toFixed(1)} m`])
      rows.push(['Retaining wall face', `${profiles.reduce((t, p) => t + p.faceArea, 0).toFixed(1)} m²`])
    }
    // Grade along each driveway on the finished ground, as its panel shows it.
    const drives = plan.areas.filter(a => areaKind(a) === 'driveway')
    for (const a of drives) {
      const name = drives.length > 1 ? `${a.name}: ` : ''
      // Built to its own levels: the grade between them, as Design › Driveway shows it.
      const ends = input.ground ? driveEndPoints(plan, a, survey.origin, survey.boundary) : null
      const drive = input.drive ?? (input.ground ? driveGround(null, input.ground) : null)
      const design = ends && drive ? driveDesign(plan, a, ends, drive) : null
      if (design) {
        rows.push([`${name}Driveway, street to garage`, `RL ${design.street.toFixed(2)} to ${design.garage.toFixed(2)}`])
        rows.push([`${name}Driveway grade`, `${gradeText(design.grade.average)}${design.tooSteep ? `, ${driveVerdict(design.grade).toLowerCase()}` : ''}`])
        continue
      }
      // Along the drive's one direction, garage end to street end, as its panel measures it.
      const g = input.ground && ends ? gradeOf(input.ground, ends) : null
      if (!g) continue
      rows.push([`${name}Average grade along the drive`, gradeText(g.average)])
      rows.push([`${name}Steepest ${DRIVE_RUN} m along the drive`, gradeText(g.steepest)])
    }
    for (const row of input.stormwater?.rows ?? []) rows.push(row)
    const cut = input.contours?.any ? input.contours : null
    const every = cut ? (cut.minor < 1 ? `${Math.round(cut.minor * 1000)} mm` : `${cut.minor} m`) : ''
    const legend = cut ? [`Contours every ${every}, labelled every ${cut.major} m`, 'Finished ground, proposed', 'Natural ground, existing (dashed where cut or filled)'] : []
    // A file of spot levels only: its contours are worked out here from them, and the sheet says so.
    if (survey.madeContours) rows.push(['Contours, not surveyed', 'worked out from the spot levels'])
    // The numbers and the keys take their places first, on a page of their own to see how big they
    // come out, and the block is fitted to what is left: they are drawn last, over nothing.
    const keys = (on: PdfPage): Box[] => {
      const boxes = siteKeys(on, rows, legend)
      const place = (left: boolean) => drawFeatureLegend(new PdfPage(W, H), W - margin - 5, margin + strip + 5, features, input.site?.warnings ?? [], left ? area.x : undefined)
      const right = place(false)
      // Long lists meet the numbers above them: the site features' key goes to the other corner then.
      const left = !!right && boxes.some(b => overlaps(b, right))
      const box = drawFeatureLegend(on, W - margin - 5, margin + strip + 5 + (left && input.aerial ? 3 : 0), features, input.site?.warnings ?? [], left ? area.x : undefined)
      return box ? [...boxes, box] : boxes
    }
    const view = makeView([...boundary, ...house.rings.flat()], rho, area, 100, { clear: keys(new PdfPage(W, H)) })
    const marks: SheetArgs = {
      pg,
      toPaper: p => view.P(tf(p)),
      k: view.k,
      clip: area,
      warned: new Set((input.site?.warnings ?? []).filter(w => w.severity === 'attn').map(w => w.feature)),
    }
    // The drawing first, then its words: each label goes where the lines and the other labels leave it clear.
    const on = new LabelSheet(pg)

    // The photo first, under everything, held to the drawing area.
    if (input.aerial) aerialUnder(pg, view, tf, input.aerial)

    const fc = drawContours(pg, view, tf)

    drawFeatureAreas(marks, features)

    // Every outdoor area, whichever level it goes with: a level's own plan shows only those that go with it.
    for (const a of plan.areas) {
      const kind = areaKind(a)
      const paper = ring(view, a.pts)
      pg.lineWidth(0.2).stroke(GREY).fill(AREA_FILL[kind]).shape([paper], 'both')
      on.fill(paper, AREA_FILL[kind])
      on.path(paper, true)
    }
    const nameLand = landscaping(pg, view, tf, on)

    const nameHouse = houseOutline(pg, view, [0.8, 0.8, 0.8], on)
    // Over the house, so a wall between two split levels still shows with what it holds back.
    const nameWalls = retainingWalls(pg, view, retaining, true, on)

    drawFeatureMarks(marks, features)

    // Boundary, with the length of each side.
    pg.lineWidth(0.6).stroke(INK).shape([ring(view, boundary)], 'stroke')
    on.path(ring(view, boundary), true)

    // Setbacks: a dimension line from the house to each side, ticked at both ends. From every level's
    // outline, as Design › Ground › Place and the checks measure them (the plan draws the same ones).
    const setbacks = setbackDims(house.rings, plan.placement, survey).map(c => ({ a: view.P(tf(c.from)), b: view.P(tf(c.to)), text: c.text }))
    for (const { a: pa, b: pb } of setbacks) {
      pg.lineWidth(0.25).stroke(ACCENT).line(pa, pb)
      on.line(pa, pb)
      const ang = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]) + Math.PI / 4
      const t = 1.1
      for (const q of [pa, pb]) pg.lineWidth(0.35).line([q[0] - Math.cos(ang) * t, q[1] - Math.sin(ang) * t], [q[0] + Math.cos(ang) * t, q[1] + Math.sin(ang) * t])
    }

    // Stormwater concept: a dashed line from the house to where the water goes, named as a concept.
    const nameStorm = input.stormwater ? stormPath(pg, view, tf, input.stormwater, on) : null

    const ccw = signedArea(boundary) > 0
    boundary.forEach((p, i) => {
      const q = boundary[(i + 1) % boundary.length]
      const [a, b] = ccw ? [p, q] : [q, p]
      on.along(view.P(a), view.P(b), `${Math.hypot(q[0] - p[0], q[1] - p[1]).toFixed(2)} m`, 2.6, INK, [-3])
    })
    nameHouse()
    for (const s of setbacks) on.along(s.a, s.b, s.text, 2.4, ACCENT, [1.9, -1.9], { back: true })
    nameStorm?.()
    nameWalls()
    for (const a of plan.areas) {
      const paper = ring(view, a.pts)
      on.block(view.P(centroidOf(a.pts)), nameLayouts({ dy: -0.84, text: a.name, size: 2.4, color: GREY }, []), paper, { outside: 20 })
    }
    for (const name of nameLand) name()
    contourLabels(view, tf, fc, on)

    keys(pg)
    return view
  }

  /** The site plan's key numbers at the top right, and the contours' key under them. Returns where they are. */
  function siteKeys(pg: PdfPage, rows: [string, string][], legend: string[]): Box[] {
    // Wide enough for the longest label and value side by side.
    const keyW = Math.max(54, ...rows.map(([k, v]) => textWidth(k, 2.6) + textWidth(v, 2.6) + 4), ...legend.map((t, i) => textWidth(t, 2.6) + (i ? 10 : 0)))
    const bx = W - margin - keyW - 8
    let by = H - margin - 8
    pg.lineWidth(0.25).stroke(LIGHT).fill([1, 1, 1]).rect(bx - 3, by - rows.length * 4.6 - 1, keyW + 6, rows.length * 4.6 + 5, 'both')
    for (const [k, v] of rows) {
      pg.text(bx, by, k, { size: 2.6, color: GREY })
      pg.text(bx + keyW, by, v, { size: 2.6, align: 'right' })
      by -= 4.6
    }
    const boxes: Box[] = [[bx - 3, H - margin - 8 - rows.length * 4.6 - 1, bx + keyW + 3, H - margin - 4]]
    // The contours' key, under the numbers.
    if (legend.length) {
      const top = by - 4
      const h = 3 * 4.6 + 2.4
      pg.lineWidth(0.25).stroke(LIGHT).fill([1, 1, 1]).rect(bx - 3, top - h, keyW + 6, h, 'both')
      let ly = top - 4
      pg.text(bx, ly, legend[0], { size: 2.6, color: GREY })
      ly -= 4.6
      pg.lineWidth(0.3).stroke(INK).line([bx, ly + 0.9], [bx + 8, ly + 0.9])
      pg.text(bx + 10, ly, legend[1], { size: 2.6 })
      ly -= 4.6
      pg.lineWidth(0.25).stroke(NATURAL_MAJOR).dash([0.8, 0.8]).line([bx, ly + 0.9], [bx + 8, ly + 0.9])
      pg.dash()
      pg.text(bx + 10, ly, legend[2], { size: 2.6 })
      boxes.push([bx - 3, top - h, bx + keyW + 3, top])
    }
    return boxes
  }

  /** The aerial photo under the site plan, with its credit. */
  function aerialUnder(pg: PdfPage, view: View, tf: (p: Vec2) => Vec2, a: SheetAerial) {
    const at = view.P(tf([a.box.x0, a.box.y0]))
    const r = view.P(tf([a.box.x1, a.box.y0]))
    const u = view.P(tf([a.box.x0, a.box.y1]))
    pg.save().clip([areaBox])
    pg.image(a, at, [r[0] - at[0], r[1] - at[1]], [u[0] - at[0], u[1] - at[1]])
    pg.restore()
    // The credit along the bottom of the drawing, under the title block's line.
    pg.text(area.x + 1, area.y + 1.5, AERIAL_CREDIT, { size: 2, color: GREY })
  }

  /** Contours: once the ground is cut or filled, the finished ground's in ink there and the natural ones dashed. Returns the finished ones, if drawn. */
  function drawContours(pg: PdfPage, view: View, tf: (p: Vec2) => Vec2): FinishedContours | null {
    const fc = input.contours?.any ? input.contours : null
    const draw = (runs: ContourRun[], major: boolean) => {
      for (const r of runs) if (r.major === major) pg.polyline(r.pts.map(p => view.P(tf(p))))
    }
    if (fc) {
      pg.lineWidth(0.12).stroke(NATURAL_MINOR)
      draw(fc.natural, false)
      pg.lineWidth(0.25).stroke(NATURAL_MAJOR)
      draw(fc.natural, true)
      pg.dash([0.8, 0.8])
      pg.lineWidth(0.12).stroke(NATURAL_MINOR)
      draw(fc.existing, false)
      pg.lineWidth(0.2).stroke(NATURAL_MAJOR)
      draw(fc.existing, true)
      pg.dash()
      pg.lineWidth(0.12).stroke([0.45, 0.46, 0.48])
      draw(fc.finished, false)
      pg.lineWidth(0.3).stroke(INK)
      draw(fc.finished, true)
    }
    if (!fc)
      for (const c of survey.contours) {
        pg.lineWidth(c.major ? 0.25 : 0.12).stroke(c.major ? NATURAL_MAJOR : NATURAL_MINOR)
        for (const run of onBlock(c.pts)) pg.polyline(run.map(p => view.P(tf(p))))
      }
    return fc
  }

  /** The runs of a survey contour that are on the block, in the survey's local frame. */
  function onBlock(pts: readonly (readonly [number, number, ...number[]])[]): Vec2[][] {
    const runs: Vec2[][] = []
    let cur: Vec2[] = []
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      if (!pointInPolygon((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, survey.boundary)) {
        if (cur.length > 1) runs.push(cur)
        cur = []
        continue
      }
      if (!cur.length) cur.push([a[0], a[1]])
      cur.push([b[0], b[1]])
    }
    if (cur.length > 1) runs.push(cur)
    return runs
  }

  /**
   * The contours' levels, each on its own line with the line broken behind it: at the middle of its
   * run, or the nearest place along it that the drawing leaves in sight and clear. One whose line
   * is under the house or an area all the way has nothing to sit on, and isn't written.
   */
  function contourLabels(view: View, tf: (p: Vec2) => Vec2, fc: FinishedContours | null, on: LabelSheet) {
    const write = (z: number, middle: Vec2, runs: Vec2[][], line: Pick<LabelLine, 'font' | 'color'>, ok: (p: Vec2) => boolean = () => true) => {
      const text = contourText(z)
      const from = view.P(tf(middle))
      const spots = [middle, ...runs.flatMap(r => alongRun(r, 2 / view.k))]
        .filter(ok)
        .map(p => view.P(tf(p)))
        .filter(q => !on.hidden(q))
        .map(q => ({ q, far: Math.hypot(q[0] - from[0], q[1] - from[1]) }))
        .sort((a, b) => a.far - b.far)
      const best = on.best(spots, s => textBoxes(s.q[0], s.q[1], text, 2, { font: line.font, align: 'center', baseline: 'middle' }), s => Math.min(9, s.far * 0.05))
      if (best) on.pg.text(best.at.q[0], best.at.q[1], text, { size: 2, align: 'center', baseline: 'middle', back: [1, 1, 1], ...line })
    }
    for (const r of fc?.finished ?? []) {
      const p = r.major ? labelPoint(r, 12 / view.k) : null
      if (p) write(r.z, p, [r.pts], { font: 'bold', color: INK })
    }
    for (const c of survey.contours) {
      const runs = labelsContour(survey, c) ? onBlock(c.pts) : []
      if (!runs.length) continue
      const longest = runs.reduce((a, b) => (b.length > a.length ? b : a))
      const mid = longest[Math.floor(longest.length / 2)]
      // Not on ground that's been cut or filled: the finished contours are labelled there.
      if (fc?.changedAt(mid[0], mid[1])) continue
      write(c.z, mid, runs, { color: [0.55, 0.48, 0.38] }, p => !fc?.changedAt(p[0], p[1]))
    }
  }

  /** A white box of key numbers at the top right (label left, value right) with notes under them; returns where it ends. */
  function keyBox(pg: PdfPage, rows: [string, string][], notes: string[] = [], minW = 64): { x: number; w: number; bottom: number; box: Box } {
    const size = 2.6
    const w = Math.max(minW, ...rows.map(([k, v]) => textWidth(k, size) + textWidth(v, size) + 4))
    const lines = notes.map(t => wrapText(t, w, 2.3))
    const h = rows.length * 4.6 + lines.reduce((t, l) => t + l.length * 3.3 + 1.2, 0) + 5
    const x = W - margin - w - 8
    let y = H - margin - 8
    pg.lineWidth(0.25).stroke(LIGHT).fill([1, 1, 1]).rect(x - 3, y + 4 - h, w + 6, h, 'both')
    for (const [k, v] of rows) {
      pg.text(x, y, k, { size, color: GREY })
      pg.text(x + w, y, v, { size, align: 'right' })
      y -= 4.6
    }
    for (const l of lines) {
      for (const t of l) {
        pg.text(x, y + 0.6, t, { size: 2.3, color: GREY })
        y -= 3.3
      }
      y -= 1.2
    }
    return { x, w, bottom: y + 4 - 1, box: [x - 3, H - margin - 4 - h, x + w + 3, H - margin - 4] }
  }

  /** A key of swatches and lines under a key box: each row is a mark drawn 8 mm wide, then its words. */
  function legendBox(pg: PdfPage, x: number, w: number, top: number, rows: { text: string; mark: (on: PdfPage, x: number, y: number) => void }[]): Box {
    const h = rows.length * 4.6 + 2.4
    pg.lineWidth(0.25).stroke(LIGHT).fill([1, 1, 1]).rect(x - 3, top - h, w + 6, h, 'both')
    let y = top - 4
    for (const r of rows) {
      r.mark(pg, x, y)
      pg.text(x + 10, y, r.text, { size: 2.6 })
      y -= 4.6
    }
    return [x - 3, top - h, x + w + 3, top]
  }

  /** The floor level of each level on the ground: one row for a house on one level, a row each for split levels. */
  function fflRows(): [string, string][] {
    if (house.ground.length < 2) return [['Ground floor FFL', `RL ${floorRL(plan).toFixed(2)}`]]
    return house.ground.map(g => [`${g.level.name} FFL`, `RL ${g.rl.toFixed(2)}`])
  }

  /**
   * The house: every level on the ground filled, each named with its floor level (a split level
   * beside the lowest is part of the footprint), and only the storeys over them, and the roofs, dashed.
   * Returns what writes the names, for once everything else is drawn.
   */
  function houseOutline(pg: PdfPage, view: View, fill: RGB, on: LabelSheet): () => void {
    pg.lineWidth(0.5).stroke(INK).fill(fill)
    for (const g of house.ground) pg.shape(g.rings.map(r => ring(view, r)), 'both')
    pg.lineWidth(0.25).stroke(GREY).dash([1.5, 1])
    for (const r of house.upper) pg.shape([ring(view, r)], 'stroke')
    pg.dash([3, 1.2])
    for (const { g } of roofs) pg.shape([ring(view, g.outline)], 'stroke')
    pg.dash()
    for (const g of house.ground) {
      on.fill(ring(view, g.rings[0]), fill)
      on.path(ring(view, g.rings[0]), true)
    }
    for (const { g } of roofs) on.path(ring(view, g.outline), true)
    return () => {
      for (const g of house.ground) {
        const name: LabelLine = { dy: 1.5, text: house.ground.length > 1 ? g.level.name : 'House', size: 3, font: 'bold' }
        on.block(view.P(centroidOf(g.rings[0])), nameLayouts(name, [{ dy: -3, text: `FFL RL ${g.rl.toFixed(2)}`, size: 2.6 }]), ring(view, g.rings[0]))
      }
    }
  }

  /** The stormwater concept's dashed path from the house to where the water goes, with an arrow head. Returns what writes its label; null when there is no path. */
  function stormPath(pg: PdfPage, view: View, tf: (p: Vec2) => Vec2, storm: StormwaterSheet, on: LabelSheet): (() => void) | null {
    if (storm.path.length !== 2) return null
    const a = tf(storm.path[0])
    const b = tf(storm.path[1])
    const pa = view.P(a)
    const pb = view.P(b)
    pg.lineWidth(0.4).stroke(STORM).dash([1.6, 1]).line(pa, pb)
    pg.dash()
    // An arrow head at the discharge point.
    const ang = Math.atan2(pb[1] - pa[1], pb[0] - pa[0])
    const wing = (t: number): [number, number] => [pb[0] - Math.cos(ang) * 2 - Math.sin(ang) * t, pb[1] - Math.sin(ang) * 2 + Math.cos(ang) * t]
    pg.lineWidth(0.4).line(wing(1.1), pb).line(wing(-1.1), pb)
    pg.fill(STORM).stroke(STORM).circle(pa[0], pa[1], 0.8, 'both')
    on.line(pa, pb)
    return () => on.along(pa, pb, storm.label, 2.4, STORM, [2, -2], { back: true })
  }

  /** The block's boundary and survey frame, fitted clear of the sheet's keys, as the DA pack's two site sheets share them. */
  function blockView(clear: Box[]) {
    const tf = (p: Vec2) => fromSite(p, plan.placement, survey.origin)
    const boundary = survey.boundary.map(tf)
    const view = makeView([...boundary, ...house.rings.flat()], rho, area, 100, { clear })
    return { tf, boundary, view }
  }

  // ---- Cut and fill plan (DA pack) ----
  function cutFillSheet(pg: PdfPage, natural: Heightfield, finished: Heightfield): View {
    const e = input.earthworks!
    const net = e.cut - e.fill
    const rows: [string, string][] = [
      ['Cut', `${e.cut.toFixed(1)} m³`],
      ['Fill', `${e.fill.toFixed(1)} m³`],
      ['Cut less fill', Math.abs(net) < 0.5 ? 'about even' : `${Math.abs(net).toFixed(1)} m³ ${net > 0 ? 'to take away' : 'to bring in'}`],
    ]
    if (e.maxCut !== undefined) rows.push(['Deepest cut', `${e.maxCut.toFixed(2)} m`])
    if (e.maxFill !== undefined) rows.push(['Deepest fill', `${e.maxFill.toFixed(2)} m`])
    rows.push(...fflRows())
    if (profiles.length) {
      rows.push(['Retaining walls', `${profiles.reduce((t, p) => t + p.length, 0).toFixed(1)} m`])
      rows.push(['Tallest retaining wall', `holds back ${mm(Math.max(...profiles.map(p => p.maxHeight)))} mm`])
    }
    const swatch = (c: RGB) => (on: PdfPage, x: number, y: number) => {
      on.lineWidth(0.15).stroke(GREY).fill(c).rect(x, y - 0.4, 8, 2.8, 'both')
    }
    const line = (c: RGB, w: number, dash: number[]) => (on: PdfPage, x: number, y: number) => {
      on.lineWidth(w).stroke(c).dash(dash).line([x, y + 0.9], [x + 8, y + 0.9]).dash()
    }
    const legend: { text: string; mark: (on: PdfPage, x: number, y: number) => void }[] = [
      { text: 'Cut: ground lowered', mark: swatch(CUT_TINT) },
      { text: 'Fill: ground raised', mark: swatch(FILL_TINT) },
    ]
    if (retaining.length) legend.push({ text: 'Retaining wall', mark: swatch(RW_FILL) })
    const cut = input.contours?.any ? input.contours : null
    if (cut) {
      const every = cut.minor < 1 ? `${Math.round(cut.minor * 1000)} mm` : `${cut.minor} m`
      legend.push({ text: `Finished contours every ${every}, proposed`, mark: line(INK, 0.3, []) }, { text: 'Natural ground, existing', mark: line(NATURAL_MAJOR, 0.25, [0.8, 0.8]) })
    }
    const keys = (on: PdfPage): Box[] => {
      const key = keyBox(on, rows, ['Volumes are estimates from the survey’s ground model, as Design › Ground works them out. An engineer or builder confirms them.', ...madeNote])
      return [key.box, legendBox(on, key.x, key.w, key.bottom - 3, legend)]
    }
    const { tf, boundary, view } = blockView(keys(new PdfPage(W, H)))
    // Where the finished ground is lower than the natural ground (cut) and higher (fill), tinted, on the block only.
    if (natural.z.length === finished.z.length) {
      const cut = new Float64Array(finished.z.length)
      const fill = new Float64Array(finished.z.length)
      for (let k = 0; k < cut.length; k++) {
        cut[k] = natural.z[k] - finished.z[k]
        fill[k] = -cut[k]
      }
      const paper = (vals: Float64Array) =>
        superlevel(vals, finished.nx, finished.ny, CHANGED).rings.map(r => r.map(([u, v]) => view.P(tf([finished.x0 + u * finished.cell, finished.y0 + v * finished.cell]))))
      pg.save().clip([ring(view, boundary)])
      pg.fill(CUT_TINT).shape(paper(cut), 'fill')
      pg.fill(FILL_TINT).shape(paper(fill), 'fill')
      pg.restore()
    }
    const on = new LabelSheet(pg)
    const fc = drawContours(pg, view, tf)
    const nameHouse = houseOutline(pg, view, [0.93, 0.93, 0.93], on)
    const nameWalls = retainingWalls(pg, view, retaining, true, on)
    pg.lineWidth(0.6).stroke(INK).shape([ring(view, boundary)], 'stroke')
    on.path(ring(view, boundary), true)
    nameHouse()
    nameWalls()
    contourLabels(view, tf, fc, on)

    keys(pg)
    return view
  }

  // ---- Stormwater concept (DA pack) ----
  function stormwaterPlanSheet(pg: PdfPage, storm: StormwaterSheet): View {
    const notes = [storm.verdict, 'A concept only: a hydraulic engineer designs the pipes, pits, any on-site detention and the connection to the street or easement.'].filter(
      (t): t is string => !!t,
    )
    const legend: { text: string; mark: (on: PdfPage, x: number, y: number) => void }[] = [
      {
        text: 'Stormwater concept path',
        mark: (on, x, y) => {
          on.lineWidth(0.4).stroke(STORM).dash([1.6, 1]).line([x, y + 0.9], [x + 8, y + 0.9]).dash()
        },
      },
      { text: 'Likely downpipe (a roof corner)', mark: (on, x, y) => on.lineWidth(0.25).stroke(STORM).fill([1, 1, 1]).circle(x + 4, y + 0.9, 0.9, 'both') },
      { text: 'Natural contours, existing', mark: (on, x, y) => on.lineWidth(0.22).stroke(NATURAL_MAJOR).line([x, y + 0.9], [x + 8, y + 0.9]) },
    ]
    // Which way the block falls, as an arrow on the paper's own turn of the plan.
    const fall = storm.fall
    if (fall) {
      const b = (fall.bearing * Math.PI) / 180
      const flat = blockView([])
      const a = flat.view.P(flat.tf(fall.at))
      const q = flat.view.P(flat.tf([fall.at[0] + Math.sin(b), fall.at[1] + Math.cos(b)]))
      const len = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1
      const d: [number, number] = [(q[0] - a[0]) / len, (q[1] - a[1]) / len]
      legend.push({
        text: fall.text,
        mark: (on, x, y) => {
          const c: [number, number] = [x + 4, y + 0.9]
          const from: [number, number] = [c[0] - d[0] * 3.6, c[1] - d[1] * 3.6]
          const to: [number, number] = [c[0] + d[0] * 3.6, c[1] + d[1] * 3.6]
          const wing = (s: number): [number, number] => [to[0] - d[0] * 1.6 - d[1] * s, to[1] - d[1] * 1.6 + d[0] * s]
          on.lineWidth(0.4).stroke(INK).line(from, to).line(wing(0.9), to).line(wing(-0.9), to)
        },
      })
    }
    const keys = (on: PdfPage): Box[] => {
      const key = keyBox(on, storm.rows, [...notes, ...madeNote], 80)
      return [key.box, legendBox(on, key.x, key.w, key.bottom - 3, legend)]
    }
    const { tf, boundary, view } = blockView(keys(new PdfPage(W, H)))
    // The natural contours, faint, so the fall reads.
    pg.save().clip([ring(view, boundary)])
    for (const c of survey.contours) pg.lineWidth(c.major ? 0.22 : 0.1).stroke(c.major ? NATURAL_MAJOR : NATURAL_MINOR).polyline(c.pts.map(p => view.P(tf([p[0], p[1]]))))
    pg.restore()
    const on = new LabelSheet(pg)
    const nameHouse = houseOutline(pg, view, [0.9, 0.9, 0.9], on)
    // Downpipes, most often at the roof's outside corners.
    for (const p of storm.downpipes ?? []) {
      const q = view.P(p)
      pg.lineWidth(0.25).stroke(STORM).fill([1, 1, 1]).circle(q[0], q[1], 0.9, 'both')
    }
    const nameStorm = stormPath(pg, view, tf, storm, on)
    pg.lineWidth(0.6).stroke(INK).shape([ring(view, boundary)], 'stroke')
    on.path(ring(view, boundary), true)
    nameHouse()
    nameStorm?.()

    keys(pg)
    return view
  }

  // ---- Shadow diagram ----
  function shadowSheet(pg: PdfPage, d: ShadowDiagram): View {
    const tf = (p: Vec2) => fromSite(p, plan.placement, survey.origin)
    const boundary = survey.boundary.map(tf)
    const cast = d.shadows.flatMap(x => x.shadow?.rings.flat() ?? []).map(tf)
    const key = (on: PdfPage) => drawShadowKey(on, W - margin - 5, H - margin - 5, d)
    // Room too for each time, written past the end of its shadow.
    const view = makeView([...boundary, ...house.rings.flat(), ...cast], rho, area, 100, { clear: [key(new PdfPage(W, H))], pad: 8 })
    const args = { pg, toPaper: (p: Vec2) => view.P(tf(p)) }
    const box: [number, number][] = [
      [area.x, area.y],
      [area.x + area.w, area.y],
      [area.x + area.w, area.y + area.h],
      [area.x, area.y + area.h],
    ]
    pg.save().clip([box])
    drawShadows(args, d)
    // The house over its shadows: the levels on the ground solid, upper storeys and roofs dashed.
    houseOutline(pg, view, [0.8, 0.8, 0.8], new LabelSheet(pg))
    pg.lineWidth(0.6).stroke(INK).shape([ring(view, boundary)], 'stroke')
    drawShadowLabels(args, d)
    pg.restore()
    key(pg)
    return view
  }

  /** Retaining walls, hatched. Returns what labels each one with how much it holds back. */
  function retainingWalls(pg: PdfPage, view: View, walls: Wall[], heights: boolean, on: LabelSheet): () => void {
    const names: (() => void)[] = []
    for (const w of walls) {
      const poly = retainingPolys.get(w.id)
      if (!poly) continue
      pg.lineWidth(0.2).stroke(INK).fill(RW_FILL).shape([ring(view, poly)], 'both')
      on.thing(ring(view, poly))
      const len = wallLength(w)
      if (len * view.k < 10) continue
      const prof = heights ? profiles.find(p => p.wall.id === w.id) : undefined
      const label = prof && prof.maxHeight >= 0.05 ? `RW ${mm(len)}, holds back up to ${mm(prof.maxHeight)}` : `RW ${mm(len)}`
      // On the high side, which is usually away from the house, or further off or across the wall where that is taken.
      const high = prof?.high === 'right' ? -1 : 1
      const off = (w.thickness / 2) * view.k
      const offsets = [2, 3, 4, 5, 6.5].flatMap(d => [high * (off + d), -high * (off + d)])
      // A floor plan leaves it off rather than print it over a name; the site plan always says what the wall holds.
      names.push(() => on.along(view.P(w.a), view.P(w.b), label, 2.2, [0.42, 0.36, 0.28], offsets, { limit: heights ? undefined : OVER_WORDS }))
    }
    return () => names.forEach(name => name())
  }

  // ---- Floor plans ----
  function floorSheet(pg: PdfPage, level: Level): View {
    const levelRetaining = retaining.filter(w => w.level === level.id)
    const walls = houseWalls(plan.walls.filter(w => w.level === level.id))
    const faces = planarFaces(walls)
    const outlines = buildingOutline(faces).outlines
    // The outdoor areas that go with this level; those that go with the site are on the site plan.
    const areas = plan.areas.filter(a => areaGoesWith(a, level.id))
    const stairs = plan.stairs.flatMap(s => (s.level === level.id ? [{ s, down: false }] : stairArrivesAt(plan, s, level.id) ? [{ s, down: true }] : []))
    const furniture = input.furniture === false ? [] : plan.furniture.filter(f => f.level === level.id)
    const rooms = plan.rooms.filter(x => x.level === level.id)
    // Fitted to the house, at the set's one floor plan scale (see floorExtent, autoFloorScale).
    const view = makeView(floorExtent(plan, level.id, input.furniture !== false), rho, area, floorScale, { exact: true })

    // The app's one figure for the level (the strip, Overview, Rooms & areas, Costs): a wall shared with a split level beside it counts once.
    const gross = levelSummaries(plan).find(s => s.level.id === level.id)?.gross.area ?? 0
    const levelNote = `${level.name}: FFL RL ${floorRL(plan, level.id).toFixed(2)}, ceiling ${mm(level.height)} mm, ${gross.toFixed(2)} m² to the outside of the walls`
    const [nb] = textBoxes(area.x + 2, area.y + area.h - 2, levelNote, 2.8)
    // The drawing first, then its words, each kept off the ones before it and off the furniture,
    // stairs and door swings where it can be. The ones that always print take their places first:
    // the level note, the overall sizes and the room names. The rest (outdoor areas, retaining
    // walls, wall lengths) move, or are left off where they would print over one.
    const on = new LabelSheet(pg)
    on.kept.push(nb)
    // Overall dimensions along the house's own axes.
    const overall: [Vec2, Vec2, Vec2][] = []
    if (outlines.length) {
      const all = outlines.flat()
      const minX = Math.min(...all.map(p => p[0]))
      const maxX = Math.max(...all.map(p => p[0]))
      const minY = Math.min(...all.map(p => p[1]))
      const maxY = Math.max(...all.map(p => p[1]))
      const gap = 9 / view.k
      overall.push([[minX, minY - gap], [maxX, minY - gap], [0, 1]], [[maxX + gap, minY], [maxX + gap, maxY], [-1, 0]])
    }

    // Whatever runs past the sheet (a lawn, a long driveway) stops at the drawing area's edge.
    pg.save().clip([areaBox])

    for (const a of areas) {
      pg.lineWidth(0.18).stroke(GREY).fill(AREA_FILL[areaKind(a)]).shape([ring(view, a.pts)], 'both')
      on.fill(ring(view, a.pts), AREA_FILL[areaKind(a)])
    }
    for (const r of outlines) on.fill(ring(view, r), [1, 1, 1])

    // Rooms on piers (or another floor that leaves the ground natural) get a light tint so they read differently.
    for (const r of rooms.filter(x => onNaturalGround(plan, x))) {
      const shape = roomShape(r, faces)
      if (!shape) continue
      pg.fill(PIERS_TINT).shape([ring(view, shape.inner)], 'fill')
      on.fill(ring(view, shape.inner), PIERS_TINT)
    }

    // Stairs: the ones going up from here, and the openings the ones from below come up through,
    // each with its arrow the way you walk from this floor, as the plan on the screen has them.
    const steps: { text: string; start: Pt; away: Pt }[] = []
    for (const { s, down } of stairs) {
      const L = stairLayout(s)
      const outline = ring(view, L.outline)
      pg.lineWidth(0.18).stroke(INK).fill([1, 1, 1]).shape([outline], 'both')
      on.thing(outline)
      for (const [a, b] of L.treadLines) pg.line(view.P(a), view.P(b))
      if (L.walk.length < 2) continue
      const w = L.walk.map(view.P)
      if (down) w.reverse()
      pg.lineWidth(0.18).stroke(GREY).polyline(w)
      const end = w[w.length - 1]
      const prev = w[w.length - 2]
      const ang = Math.atan2(end[1] - prev[1], end[0] - prev[0])
      const head = (d: number): Pt => [end[0] - Math.cos(ang + d) * 2, end[1] - Math.sin(ang + d) * 2]
      pg.fill(GREY).shape([[end, head(0.45), head(-0.45)]], 'fill')
      const run = Math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]) || 1
      steps.push({ text: down ? 'DN' : 'UP', start: w[0], away: [(w[0][0] - w[1][0]) / run, (w[0][1] - w[1][1]) / run] })
    }

    for (const f of furniture) {
      furnitureOnPlan(pg, view, f)
      on.thing(ring(view, furnitureCorners(f)))
    }

    // The sketch layer, only when it's ticked: thin dashed lines, and kept measurements with their lengths.
    if (input.sketch) sketchOnPlan(pg, view, on)

    const nameRetaining = retainingWalls(pg, view, levelRetaining, false, on)

    // Walls, with openings left open.
    const polys = wallPolygons(walls)
    for (const w of walls) {
      const poly = polys.get(w.id)
      if (!poly) continue
      const len = wallLength(w)
      const d = wallDir(w)
      const ops = plan.openings
        .filter(o => o.wall === w.id)
        .map(o => [o.offset - o.width / 2, o.offset + o.width / 2] as [number, number])
        .sort((a, b) => a[0] - b[0])
      let s = -1e3
      const pieces: [number, number][] = []
      for (const [o0, o1] of ops) {
        if (o0 > s) pieces.push([s, o0])
        s = Math.max(s, o1)
      }
      pieces.push([s, 1e3])
      pg.fill(w.kind === 'external' ? INK : [0.3, 0.32, 0.35])
      for (const [s0, s1] of pieces) {
        const part = sliceAlong(poly, w.a, d, s0 <= 0 ? -1e3 : s0, s1 >= len ? 1e3 : s1)
        if (part.length >= 3) pg.shape([ring(view, part)], 'fill')
      }
      for (const o of plan.openings.filter(x => x.wall === w.id)) openingSymbol(pg, view, o, w, on)
    }
    // Where the sections cut, on every floor.
    drawSectionMarks(pg, view.P, sectionsOf(plan), area)
    for (const l of sectionsOf(plan)) on.line(view.P(l.a), view.P(l.b))

    for (const [a, b, out] of overall) dimension(pg, view, a, b, out, on)

    // UP or DN just off where you step on, or beside it where that is taken.
    for (const { text, start, away } of steps) {
      const spots = [2.6, 3.8, 5, 6.2, -2.6].flatMap(d => [0, 2.6, -2.6].map((side): Pt => [start[0] + away[0] * d - away[1] * side, start[1] + away[1] * d + away[0] * side]))
      const o = { align: 'center', baseline: 'middle' } as const
      const spot = on.best(spots, q => textBoxes(q[0], q[1], text, 2.2, o))
      if (spot) pg.text(spot.at[0], spot.at[1], text, { size: 2.2, color: GREY, ...o, back: spot.cost ? [1, 1, 1] : undefined })
    }

    // Room names and areas: where each was put, or the nearest part of its room that is clear.
    for (const r of rooms) {
      const shape = roomShape(r, faces)
      const note = roomFloorNote(plan, r)
      const under: LabelLine[] = [{ dy: -2.8, text: shape ? `${shape.area.toFixed(2)} m²` : 'not enclosed', size: 2.5, color: GREY }]
      if (note) under.push({ dy: -6, text: note === 'on piers' ? 'floor on piers' : note, size: 2.2, color: GREY })
      on.block(view.P(r.at), nameLayouts({ dy: 1, text: r.name, size: 3, font: 'bold' }, under), shape ? ring(view, shape.inner) : null)
    }

    // Outdoor areas: name and size in the middle, or the nearest clear spot of the part that shows.
    // One whose clear part is off the sheet isn't named.
    const offSheet = (bs: Box[]) => (bs.every(b => b[0] >= area.x && b[2] <= area.x + area.w && b[1] >= area.y && b[3] <= area.y + area.h) ? 0 : OVER_WORDS)
    for (const a of areas) {
      const paper = ring(view, a.pts)
      const lines = nameLayouts({ dy: 1, text: a.name || AREA_LABEL[areaKind(a)], size: 2.6, color: GREY }, [{ dy: -2.6, text: `${Math.abs(signedArea(a.pts)).toFixed(2)} m²`, size: 2.2, color: GREY }])
      on.block(centroidOf(paper), lines, paper, { outside: 20, extra: offSheet, limit: OVER_WORDS })
    }
    nameRetaining()

    // Wall lengths: outside for external walls, on the left for internal ones; on the other side, or
    // along the wall, where that is taken.
    for (const w of walls) {
      const len = wallLength(w)
      if (len * view.k < 8) continue
      const d = wallDir(w)
      const off = w.thickness / 2 + 2.2 / view.k
      const mid = pointOnWall(w, len / 2)
      const probe: Vec2 = [mid[0] - d[1] * off, mid[1] + d[0] * off]
      const inside = faces.some(f => f.area > 0 && pointInPolygon(probe[0], probe[1], f.pts))
      const first = (w.kind === 'external' && inside ? -1 : 1) * off * view.k
      // Not across another wall either (one that meets this wall part-way, a retaining wall beside it).
      const others = [...walls, ...levelRetaining].filter(x => x !== w)
      const blocked = (bs: Box[]) => (others.some(x => bs.some(b => lineThroughBox(view.P(x.a), view.P(x.b), (x.thickness / 2) * view.k, b))) ? OVER_WORDS : 0)
      on.along(view.P(w.a), view.P(w.b), mm(len), 2.2, GREY, [first, -first], { extra: blocked, limit: OVER_WORDS, middle: true })
    }

    pg.restore()
    // On white, so it reads over an outdoor area that runs under it.
    pg.fill([1, 1, 1]).rect(nb[0] - 1, nb[1] - 0.6, nb[2] - nb[0] + 2, nb[3] - nb[1] + 1.2, 'fill')
    pg.text(area.x + 2, area.y + area.h - 2, levelNote, { size: 2.8, color: GREY })
    return view
  }

  /** Sketch lines thin and dashed, and kept measurements as dimension lines with ticks and lengths. */
  function sketchOnPlan(pg: PdfPage, view: View, on: LabelSheet) {
    // A sketch line can run far past the house: kept inside the drawing, clear of the title strip.
    pg.save().clip([[[area.x, area.y], [area.x + area.w, area.y], [area.x + area.w, area.y + area.h], [area.x, area.y + area.h]]])
    for (const s of sketchOf(plan)) {
      if (s.kind === 'measure') {
        pg.lineWidth(0.15).stroke(GREY).dash([]).polyline(s.pts.map(view.P))
        for (const p of s.pts) {
          const q = view.P(p)
          pg.line([q[0] - 0.8, q[1] - 0.8], [q[0] + 0.8, q[1] + 0.8])
        }
        s.pts.slice(1).forEach((p, i) => on.along(view.P(s.pts[i]), view.P(p), mm(Math.hypot(p[0] - s.pts[i][0], p[1] - s.pts[i][1])), 2.2, GREY, [1.6, -1.6]))
        continue
      }
      // In its own colour, as on the screen.
      pg.lineWidth(0.18).stroke(SKETCH_PAINT[colourOf(s)].rgb).dash([1.5, 1]).polyline(sketchPolyline(s, 0.02).map(view.P))
    }
    // What each colour marks, under the level note, when the colours are named (or more than one is used).
    sketchLegend(plan).forEach((l, i) => {
      const y = area.y + area.h - 6.5 - i * 3.6
      pg.lineWidth(0.3).stroke(SKETCH_PAINT[l.colour].rgb).dash([1.5, 1]).line([area.x + 2, y + 0.8], [area.x + 8, y + 0.8])
      pg.dash([]).text(area.x + 10, y, l.text, { size: 2.5, color: GREY })
    })
    pg.dash([]).restore()
  }

  /** A piece of furniture in thin lines, white so it hides what is under it, with its note (REF, DW). */
  function furnitureOnPlan(pg: PdfPage, view: View, f: Furniture) {
    const { parts, code } = furnitureSymbol(f)
    pg.lineWidth(0.1).stroke(FURNITURE).fill([1, 1, 1])
    for (const part of parts) {
      if (part.closed) pg.shape([ring(view, part.pts)], 'both')
      else if (part.dashed) pg.dash([0.8, 0.5]).polyline(part.pts.map(view.P)).dash([])
      else pg.polyline(part.pts.map(view.P))
    }
    if (code && Math.min(f.width, f.depth) * view.k >= 5) {
      const t = (f.rotation * Math.PI) / 180
      const c = view.P(f.at)
      pg.text(c[0], c[1], code, { size: 1.6, align: 'center', baseline: 'middle', angle: upright(view.angle([Math.cos(t), Math.sin(t)])), color: FURNITURE })
    }
  }

  function openingSymbol(pg: PdfPage, view: View, o: Opening, w: Wall, labels: LabelSheet) {
    const d = wallDir(w)
    const n: Vec2 = [-d[1], d[0]]
    const c = pointOnWall(w, o.offset)
    const hw = o.width / 2
    const ht = w.thickness / 2
    const at = (p: Vec2, s: number): Vec2 => [p[0] + n[0] * s, p[1] + n[1] * s]
    const p0: Vec2 = [c[0] - d[0] * hw, c[1] - d[1] * hw]
    const p1: Vec2 = [c[0] + d[0] * hw, c[1] + d[1] * hw]
    pg.lineWidth(0.18).stroke(INK)
    // A sliding, double or bifold door, or a window of a named kind: the same symbol as on the screen.
    const styled = styleSymbol(o, p0, p1, n, ht)
    if (styled) {
      if (o.kind === 'door') pg.lineWidth(0.25)
      for (const l of [...styled.lines, ...styled.light]) labels.path(l.map(view.P))
      for (const l of styled.lines) pg.polyline(l.map(view.P))
      pg.lineWidth(0.12).stroke(GREY)
      for (const l of styled.light) pg.polyline(l.map(view.P))
    } else if (o.kind === 'window') {
      pg.line(view.P(at(p0, -ht)), view.P(at(p0, ht)))
      pg.line(view.P(at(p1, -ht)), view.P(at(p1, ht)))
      pg.line(view.P(at(p0, -ht / 3)), view.P(at(p1, -ht / 3)))
      pg.line(view.P(at(p0, ht / 3)), view.P(at(p1, ht / 3)))
    } else if (o.kind === 'door') {
      const hinge = o.flipHinge ? p1 : p0
      const other = o.flipHinge ? p0 : p1
      const side = o.flipSwing ? -1 : 1
      const hingeFace = at(hinge, side * ht)
      const leafEnd: Vec2 = [hingeFace[0] + n[0] * side * o.width, hingeFace[1] + n[1] * side * o.width]
      const closed = at(other, side * ht)
      const a0 = Math.atan2(leafEnd[1] - hingeFace[1], leafEnd[0] - hingeFace[0])
      let a1 = Math.atan2(closed[1] - hingeFace[1], closed[0] - hingeFace[0])
      while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI
      while (a0 - a1 > Math.PI) a1 += 2 * Math.PI
      const arc: [number, number][] = []
      for (let i = 0; i <= 16; i++) {
        const t = a0 + ((a1 - a0) * i) / 16
        arc.push(view.P([hingeFace[0] + Math.cos(t) * o.width, hingeFace[1] + Math.sin(t) * o.width]))
      }
      pg.lineWidth(0.25).line(view.P(hingeFace), view.P(leafEnd))
      pg.lineWidth(0.12).stroke(GREY).polyline(arc)
      labels.path(arc)
      labels.line(view.P(hingeFace), view.P(leafEnd))
    } else if (o.kind === 'garage') {
      // No swing: the jambs, and the door's panel dashed across the opening.
      const g = garageDoorSymbol(p0, p1, n, ht)
      for (const [a, b] of g.jambs) pg.line(view.P(a), view.P(b))
      pg.lineWidth(0.25).dash([1.6, 0.7])
      pg.line(view.P(g.panel[0]), view.P(g.panel[1]))
      pg.dash()
    } else {
      pg.lineWidth(0.15).stroke(GREY).dash([1, 0.8])
      pg.line(view.P(at(p0, -ht)), view.P(at(p1, -ht)))
      pg.line(view.P(at(p0, ht)), view.P(at(p1, ht)))
      for (const side of [-ht, ht]) labels.line(view.P(at(p0, side)), view.P(at(p1, side)))
      pg.dash()
    }
  }

  /** Where a dimension's figure goes: beside the middle of the line, on the side away from the building. */
  function dimensionLabel(view: View, a: Vec2, b: Vec2, out: Vec2): { x: number; y: number; text: string; angle: number } {
    const pa = view.P(a)
    const pb = view.P(b)
    const o = view.P([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    const od = view.angle([-out[0], -out[1]]) * (Math.PI / 180)
    return {
      x: o[0] + Math.cos(od) * 2,
      y: o[1] + Math.sin(od) * 2,
      text: mm(Math.hypot(b[0] - a[0], b[1] - a[1])),
      angle: upright((Math.atan2(pb[1] - pa[1], pb[0] - pa[0]) * 180) / Math.PI),
    }
  }

  /** A dimension line from a to b with ticks and its length, text on side `out`. */
  function dimension(pg: PdfPage, view: View, a: Vec2, b: Vec2, out: Vec2, on: LabelSheet) {
    const pa = view.P(a)
    const pb = view.P(b)
    pg.lineWidth(0.15).stroke(GREY).line(pa, pb)
    on.line(pa, pb)
    const ang = Math.atan2(pb[1] - pa[1], pb[0] - pa[0])
    for (const p of [pa, pb]) {
      const t = 1.2
      pg.line([p[0] - Math.cos(ang + Math.PI / 4) * t, p[1] - Math.sin(ang + Math.PI / 4) * t], [p[0] + Math.cos(ang + Math.PI / 4) * t, p[1] + Math.sin(ang + Math.PI / 4) * t])
    }
    // Beside the middle of the line, or along it where something is in the way there (a retaining wall, a stair).
    const t = dimensionLabel(view, a, b, out)
    const left = (t.y - pa[1]) * (pb[0] - pa[0]) - (t.x - pa[0]) * (pb[1] - pa[1]) > 0
    if (on.along(pa, pb, t.text, 2.6, INK, [left ? 2 : -2])) return
    pg.text(t.x, t.y, t.text, { size: 2.6, align: 'center', baseline: 'middle', angle: t.angle })
  }

  // ---- Roof plan ----
  function roofSheet(pg: PdfPage): View {
    const pts = roofs.flatMap(r => r.g.outline)
    // At the floor plans' scale, so it lays over them.
    const view = makeView(pts, rho, area, floorScale, { exact: true })
    pg.lineWidth(0.2).stroke(LIGHT).dash([1.5, 1])
    for (const l of levels) for (const r of outlineOf(l)) pg.shape([ring(view, r)], 'stroke')
    pg.dash()
    // Lowest first, so where two overlap the higher one covers the lower, as it does from above.
    const up = [...roofs].sort((a, b) => roofEavesRL(plan, a.roof) - roofEavesRL(plan, b.roof))
    for (const { g } of up) {
      pg.lineWidth(0.4).stroke(INK).fill(ROOF_FILL).shape([ring(view, g.outline)], 'both')
      pg.lineWidth(0.22)
      for (const [a, b] of g.lines) pg.line(view.P(a), view.P(b))
    }
    // Each roof's notes on the clear face nearest its middle: off its ridges and hips, and off the roofs over it.
    up.forEach(({ roof, g }, i) => {
      const on = new LabelSheet(pg)
      on.fill(ring(view, g.outline), ROOF_FILL)
      for (const [a, b] of g.lines) on.line(view.P(a), view.P(b))
      for (const higher of up.slice(i + 1)) on.thing(ring(view, higher.g.outline))
      const level = plan.levels.find(l => l.id === roof.level)
      const kind = { hip: 'Hip roof', gable: 'Gable roof', skillion: 'Skillion roof', flat: 'Flat roof', dutch: 'Dutch gable roof' }[roof.type]
      const rl = level ? roofEavesRL(plan, roof) + g.height : null
      const name = roof.type === 'flat' ? (roof.fall ? `${kind}, fall ${fallText(roof.fall)}` : kind) : `${kind}, ${roof.pitch.toFixed(1)}°`
      const facts = [`${g.area.toFixed(1)} m²`, ...(rl !== null ? [`top RL ${rl.toFixed(2)}`] : []), `eaves ${mm(roof.overhang)} mm`]
      // A roof with a storey built over all of it isn't a real roof: the sheet says so (Design › Roofs flags it too).
      const over = roofCoveredBy(plan, roof)
      const set = (lines: string[]): LabelLine[] => [
        { dy: 1.2, text: name, size: 2.8, font: 'bold' },
        ...lines.map((text, k): LabelLine => ({ dy: -2.6 - k * 3.4, text, size: 2.4, color: GREY })),
        ...(over ? [{ dy: -2.6 - lines.length * 3.4, text: `Under ${over.name}: inside that level, not built`, size: 2.4, font: 'bold' } as LabelLine] : []),
      ]
      on.block(view.P(centroidOf(g.outline)), [{ lines: set([facts.join(', ')]), cost: 0 }, { lines: set(facts), cost: 3 }], ring(view, g.outline))
    })
    return view
  }
}
