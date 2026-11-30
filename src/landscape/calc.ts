// What each piece of landscaping does on the ground: a path's levels along it and how steep it is,
// outdoor steps' risers and goings, a garden bed's soil, a fence's posts and panels, and the cut and
// fill each moves. All in survey coordinates (eastings and northings), against the finished ground
// (after the house's own cut and fill), read through `Ground`. Pure, so the tests read it without a
// plan view.

import { NCC_STAIR } from '../plan/stairs'
import { signedArea, type Vec2 } from '../lib/geom'
import type { BedEdge, FenceType, LandBed, LandFence, LandPath, LandPiece, LandSteps, Paving, StepMaterial } from './model'

/** The finished ground's RL at a point in survey coordinates. */
export type Ground = (p: Vec2) => number

/** A heightfield in the survey's local frame, read at survey coordinates. */
export const groundOf =
  (grid: { sample: (x: number, y: number) => number }, origin: Vec2): Ground =>
  p =>
    grid.sample(p[0] - origin[0], p[1] - origin[1])

// ---------------------------------------------------------------------------
// The limits, and where they come from (docs/research/compliance-and-swept-path-sources.md)

/**
 * A path steeper than 1 in 14 is steep: the steepest an accessible ramp may be (AS 1428.1, which
 * the NCC calls up for access). Past 1 in 8, the steepest ramp the NCC's Housing Provisions allow
 * (Part 11.2), it should be steps.
 */
export const PATH_STEEP = 1 / 14
export const PATH_STEPS = 1 / 8

/**
 * Comfortable outdoor steps: risers 150 to 180 mm and goings of 280 mm or more, inside the NCC's
 * limits for a house stair that src/plan/stairs.ts checks (Housing Provisions 11.2.2, Table
 * 11.2.2a: risers 115–190 mm, goings 240–355 mm, 2R + G 550–700 mm). Outside a longer going is
 * kinder, as people step out further on a slope and in the wet.
 */
export const STEP_RISE = { comfort: [0.15, 0.18] as const, aim: 0.165 }
export const STEP_GOING = { min: 0.28, max: NCC_STAIR.going[1] }

/**
 * A landing at least every 12 risers outside, and 900 mm long: the NCC allows up to 18 risers in a
 * flight and a landing of 750 mm (Housing Provisions 11.2.2), but a long outdoor run is easier with
 * a rest sooner, and a landing as long as the steps are wide.
 */
export const FLIGHT_MAX = 12
export const LANDING = 0.9

/**
 * Side and rear boundary fences up to 1.8 m high are usually exempt development in NSW (Codes
 * SEPP, Part 2, the fences subdivisions); higher needs approval. A front fence's limit is lower and
 * differs by zone. Read as typical, not checked clause by clause: see the research notes.
 */
export const BOUNDARY_FENCE_MAX = 1.8

/**
 * A pool barrier is at least 1.2 m high, with no more than 100 mm under it and nothing to climb
 * within 900 mm of its outside (AS 1926.1, called up by the Swimming Pools Act 1992 (NSW) and its
 * Regulation).
 */
export const POOL_BARRIER = { height: 1.2, gapUnder: 0.1, clearZone: 0.9 }

/** A fence this close to the boundary (m) is on it. */
export const ON_BOUNDARY = 0.5

/** How deep a path's base is dug, under its paving (m): the paving, its bedding and a compacted base. */
export const PATH_BASE: Record<Paving, number> = { concrete: 0.15, pavers: 0.15, gravel: 0.1, stepping: 0.1 }

/** How deep the ground under steps is dug for their footing or base (m). */
export const STEP_BASE: Record<StepMaterial, number> = { concrete: 0.1, sleeper: 0.05, stone: 0.1 }

/** Fence posts this far apart at most (m): a Colorbond or paling panel, or a pool fence panel. */
export const POST_SPACING = 2.4

/** Each post's hole (m³): about 300 mm across and 600 mm deep, filled with concrete. */
export const POST_HOLE = 0.3 * 0.3 * 0.6

// ---------------------------------------------------------------------------
// Along a line

const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1])
const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

/** A line's length (m). */
export const lineLength = (pts: Vec2[]) => pts.slice(1).reduce((t, p, i) => t + dist(pts[i], p), 0)

/** Short pieces along a line, each with its middle, how far along that is, and its length: for adding up along it. */
export function along(pts: Vec2[], step = 0.25): { p: Vec2; s: number; ds: number }[] {
  const out: { p: Vec2; s: number; ds: number }[] = []
  let s0 = 0
  for (let i = 1; i < pts.length; i++) {
    const len = dist(pts[i - 1], pts[i])
    if (len < 1e-9) continue
    const n = Math.max(1, Math.ceil(len / step))
    for (let k = 0; k < n; k++) out.push({ p: lerp(pts[i - 1], pts[i], (k + 0.5) / n), s: s0 + ((k + 0.5) * len) / n, ds: len / n })
    s0 += len
  }
  return out
}

/** The point `s` along a line. */
export function pointAlong(pts: Vec2[], s: number): Vec2 {
  let left = s
  for (let i = 1; i < pts.length; i++) {
    const len = dist(pts[i - 1], pts[i])
    if (left <= len || i === pts.length - 1) return lerp(pts[i - 1], pts[i], len ? Math.min(1, Math.max(0, left / len)) : 0)
    left -= len
  }
  return pts[0]
}

export interface Volumes {
  /** Earth dug out (m³), in the ground. */
  cut: number
  /** Earth placed and compacted (m³). */
  fill: number
  /** Garden soil brought in for a raised bed (m³): bought, not the site's fill. */
  soil: number
}

const NONE: Volumes = { cut: 0, fill: 0, soil: 0 }

// ---------------------------------------------------------------------------
// Paths

export interface PathFacts {
  length: number
  area: number
  /** Its level at each end. */
  start: number
  end: number
  /** Its steepest grade along it (rise over run), over any metre or more. */
  steepest: number
  /** steep: over 1 in 14; steps: over 1 in 8, where steps belong. */
  verdict: 'ok' | 'steep' | 'steps'
  volumes: Volumes
}

/** A path's own level at `s` along it: the ground, or its set fall from its first point. */
function pathLevel(path: LandPath, ground: Ground): (s: number, p: Vec2) => number {
  if (!path.fall) return (_s, p) => ground(p)
  const z0 = path.from ?? ground(path.pts[0])
  const g = (path.rises ? 1 : -1) / path.fall
  return s => z0 + g * s
}

export function pathFacts(path: LandPath, ground: Ground): PathFacts {
  const length = lineLength(path.pts)
  const level = pathLevel(path, ground)
  const base = PATH_BASE[path.paving]
  let cut = 0
  let fill = 0
  for (const { p, s, ds } of along(path.pts)) {
    const dz = level(s, p) - ground(p)
    const a = path.width * ds
    cut += a * (base + Math.max(0, -dz))
    fill += a * Math.max(0, dz)
  }
  let steepest = path.fall ? 1 / path.fall : 0
  if (!path.fall && length > 0) {
    // Over a metre at a time, so a bump in the ground model isn't read as a cliff.
    const n = Math.max(1, Math.floor(length))
    const step = length / n
    let prev = ground(path.pts[0])
    for (let i = 1; i <= n; i++) {
      const z = ground(pointAlong(path.pts, i * step))
      steepest = Math.max(steepest, Math.abs(z - prev) / step)
      prev = z
    }
  }
  const last = path.pts[path.pts.length - 1]
  return {
    length,
    area: length * path.width,
    start: level(0, path.pts[0]),
    end: level(length, last),
    steepest,
    verdict: steepest > PATH_STEPS + 1e-9 ? 'steps' : steepest > PATH_STEEP + 1e-9 ? 'steep' : 'ok',
    volumes: { cut, fill, soil: 0 },
  }
}

/** A grade as people say it: "1 in 12". */
export const gradeWords = (g: number) => (g < 1e-4 ? 'level' : `1 in ${g >= 0.01 ? Math.round(1 / g) : Math.round(1 / g / 10) * 10}`)

// ---------------------------------------------------------------------------
// Steps

export interface StepsFacts {
  /** Which end is the bottom. */
  bottom: 'a' | 'b'
  zBottom: number
  zTop: number
  rise: number
  /** The drawn length, end to end (m). */
  length: number
  /** None when the two ends are within a riser's height of level. */
  risers: number
  riser: number
  /** Treads, not counting landings: one fewer than the risers, as the top step is the ground. */
  treads: number
  going: number
  landings: number
  /** The run the steps take, risers to the top (m). */
  run: number
  /** The least run they need at the shortest comfortable going (m). */
  needs: number
  /** Drawn too short for comfortable goings. */
  short: boolean
  /** 2R + G (m). */
  twoRG: number
  /** The NCC's limits for a stair: risers, going and 2R + G, each in or out. */
  rules: { id: 'riser' | 'going' | 'twoRG'; label: string; value: number; range: readonly [number, number]; ok: boolean }[]
  volumes: Volumes
  /** Where each riser is, from the bottom end (m), for drawing and the volumes. */
  nosings: number[]
}

const stepLevels = (st: LandSteps, ground: Ground) => [st.at?.a ?? ground(st.pts[0]), st.at?.b ?? ground(st.pts[1])] as const

/** The steps' risers and goings, for the rise between its two ends and the length drawn. */
export function stepsFacts(st: LandSteps, ground: Ground): StepsFacts {
  const [za, zb] = stepLevels(st, ground)
  const bottom = za <= zb ? 'a' : 'b'
  const zBottom = Math.min(za, zb)
  const zTop = Math.max(za, zb)
  const rise = zTop - zBottom
  const length = dist(st.pts[0], st.pts[1])
  // As close to 165 mm as the rise allows, never over 180 mm.
  let risers = rise < 0.05 ? 0 : Math.max(1, Math.round(rise / STEP_RISE.aim))
  while (risers && rise / risers > STEP_RISE.comfort[1] + 1e-9) risers++
  const riser = risers ? rise / risers : 0
  const treads = Math.max(0, risers - 1)
  const landings = risers ? Math.ceil(risers / FLIGHT_MAX) - 1 : 0
  // Goings as long as the drawn run allows, but kept so 2R + G stays inside the NCC's range.
  const [twoMin, twoMax] = NCC_STAIR.twoRG
  const goMin = Math.max(STEP_GOING.min, twoMin - 2 * riser)
  const goMax = Math.max(goMin, Math.min(STEP_GOING.max, twoMax - 2 * riser))
  const needs = treads * goMin + landings * LANDING
  const fit = treads ? (length - landings * LANDING) / treads : goMax
  const going = Math.min(goMax, Math.max(goMin, fit))
  const run = treads * going + landings * LANDING
  const nosings: number[] = []
  // Any length past what the steps take is level ground at their foot.
  let s = Math.max(0, length - run)
  for (let i = 0; i < risers; i++) {
    nosings.push(s)
    if (i < risers - 1) s += (i + 1) % FLIGHT_MAX === 0 ? LANDING : going
  }
  const twoRG = 2 * riser + going
  const rule = (id: 'riser' | 'going' | 'twoRG', label: string, value: number) => {
    const range = NCC_STAIR[id]
    const v = Math.round(value * 10000) / 10000
    return { id, label, value, range, ok: v >= range[0] - 1e-9 && v <= range[1] + 1e-9 }
  }
  // Down the line from the bottom: its level at each point, a riser up at each nosing.
  const from = bottom === 'a' ? st.pts[0] : st.pts[1]
  const to = bottom === 'a' ? st.pts[1] : st.pts[0]
  const base = STEP_BASE[st.material]
  let cut = 0
  let fill = 0
  if (risers)
    for (const { p, s: at, ds } of along([from, to], 0.1)) {
      const up = nosings.filter(n => n <= at).length
      const z = zBottom + up * riser
      const dz = z - ground(p)
      const a = st.width * ds
      cut += a * (base + Math.max(0, -dz))
      fill += a * Math.max(0, dz)
    }
  return {
    bottom,
    zBottom,
    zTop,
    rise,
    length,
    risers,
    riser,
    treads,
    going,
    landings,
    run,
    needs,
    short: risers > 1 && length + 1e-6 < needs,
    twoRG,
    rules: risers ? [rule('riser', 'Risers', riser), rule('going', 'Going', going), rule('twoRG', '2R + G', twoRG)] : [],
    volumes: risers ? { cut, fill, soil: 0 } : NONE,
    nosings,
  }
}

/** The rectangle steps cover, from one end to the other, `w` wide. */
export function stepsOutline(a: Vec2, b: Vec2, w: number): Vec2[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  const n: Vec2 = [(-(b[1] - a[1]) / len) * (w / 2), ((b[0] - a[0]) / len) * (w / 2)]
  return [
    [a[0] + n[0], a[1] + n[1]],
    [b[0] + n[0], b[1] + n[1]],
    [b[0] - n[0], b[1] - n[1]],
    [a[0] - n[0], a[1] - n[1]],
  ]
}

/** "6 risers of 167 mm, goings of 300 mm" */
export function stepsWords(f: Pick<StepsFacts, 'risers' | 'riser' | 'going' | 'landings'>): string {
  if (!f.risers) return 'Level: no steps needed'
  const r = `${f.risers} ${f.risers === 1 ? 'riser' : 'risers'} of ${Math.round(f.riser * 1000)} mm`
  const g = f.risers > 1 ? `, goings of ${Math.round(f.going * 1000)} mm` : ''
  const l = f.landings ? `, ${f.landings === 1 ? 'a landing' : `${f.landings} landings`} of ${Math.round(LANDING * 1000)} mm` : ''
  return `${r}${g}${l}`
}

// ---------------------------------------------------------------------------
// Garden beds

export interface BedFacts {
  area: number
  perimeter: number
  /** Its edge's face (m²): perimeter by height, none with no edge. */
  face: number
  volumes: Volumes
}

export function bedFacts(bed: LandBed): BedFacts {
  const area = Math.abs(signedArea(bed.pts))
  const perimeter = lineLength([...bed.pts, bed.pts[0]])
  const face = bed.edge === 'none' ? 0 : perimeter * bed.height
  return { area, perimeter, face, volumes: bed.sunk ? { cut: area * bed.height, fill: 0, soil: 0 } : { cut: 0, fill: 0, soil: area * bed.height } }
}

// ---------------------------------------------------------------------------
// Fences

export interface FencePanel {
  a: Vec2
  b: Vec2
  /** The ground at each end. */
  ga: number
  gb: number
  /** Its top at each end: level for a stepped panel, following the ground when raked. */
  ta: number
  tb: number
}

export interface FenceFacts {
  length: number
  posts: number
  panels: FencePanel[]
  /** The most it stands above the ground anywhere: more than its height where a stepped panel crosses a slope. */
  tallest: number
  /** The biggest gap under a stepped panel's low end (m), which a pool barrier keeps to 100 mm. */
  gapUnder: number
  /** Along the boundary for most of its length. */
  onBoundary: boolean
  volumes: Volumes
}

const segDist = (p: Vec2, a: Vec2, b: Vec2) => {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

/** How far a point is from a closed ring's edge. */
export const ringDist = (p: Vec2, ring: Vec2[]) => ring.reduce((m, a, i) => Math.min(m, segDist(p, a, ring[(i + 1) % ring.length])), Infinity)

/** The fence's panels, posts and heights. `boundary` is the block's, in survey coordinates. */
export function fenceFacts(f: LandFence, ground: Ground, boundary: Vec2[] = []): FenceFacts {
  const panels: FencePanel[] = []
  let posts = 1
  for (let i = 1; i < f.pts.length; i++) {
    const a = f.pts[i - 1]
    const b = f.pts[i]
    const len = dist(a, b)
    if (len < 1e-6) continue
    const n = Math.max(1, Math.ceil(len / POST_SPACING - 1e-9))
    posts += n
    for (let k = 0; k < n; k++) {
      const p = lerp(a, b, k / n)
      const q = lerp(a, b, (k + 1) / n)
      const ga = ground(p)
      const gb = ground(q)
      // A stepped panel is level, its top the height above its higher end.
      const top = Math.max(ga, gb) + f.height
      panels.push({ a: p, b: q, ga, gb, ta: f.raked ? ga + f.height : top, tb: f.raked ? gb + f.height : top })
    }
  }
  const length = lineLength(f.pts)
  const tallest = panels.reduce((m, p) => Math.max(m, p.ta - p.ga, p.tb - p.gb), 0)
  const gapUnder = f.raked ? 0 : panels.reduce((m, p) => Math.max(m, Math.abs(p.ga - p.gb)), 0)
  // On the boundary when most of it (by length) is within ON_BOUNDARY of the boundary's line.
  let near = 0
  if (boundary.length > 2) for (const { p, ds } of along(f.pts, 0.5)) if (ringDist(p, boundary) <= ON_BOUNDARY) near += ds
  return { length, posts, panels, tallest, gapUnder, onBoundary: length > 0 && near / length > 0.5, volumes: { cut: posts * POST_HOLE, fill: 0, soil: 0 } }
}

/** What to know about a fence: its height against the usual boundary limit, and a pool barrier's rules. */
export function fenceNotes(f: LandFence, facts: FenceFacts): { text: string; warn: boolean }[] {
  const out: { text: string; warn: boolean }[] = []
  const mm = (m: number) => `${Math.round(m * 1000)} mm`
  if (facts.onBoundary && facts.tallest > BOUNDARY_FENCE_MAX + 0.005)
    out.push({
      warn: true,
      text: `It stands up to ${mm(facts.tallest)} on the boundary: over the ${BOUNDARY_FENCE_MAX} m a side or rear boundary fence is usually kept to as exempt development (Codes SEPP Part 2, fences). Higher needs approval; check with the council or a certifier.`,
    })
  else if (facts.onBoundary)
    out.push({ warn: false, text: `A boundary fence up to ${BOUNDARY_FENCE_MAX} m on a side or rear boundary is usually exempt development (Codes SEPP Part 2, fences); a front fence’s limit is lower. Check with the council.` })
  if (f.type === 'pool') {
    if (f.height < POOL_BARRIER.height - 1e-6) out.push({ warn: true, text: `A pool barrier must be at least ${POOL_BARRIER.height} m high: this one is ${mm(f.height)}.` })
    if (facts.gapUnder > POOL_BARRIER.gapUnder + 0.005)
      out.push({ warn: true, text: `Stepped, the gap under a panel’s low end is up to ${mm(facts.gapUnder)}: a pool barrier’s must be ${mm(POOL_BARRIER.gapUnder)} or less. Rake it to follow the ground, or fill under it.` })
    out.push({
      warn: false,
      text: `Pool barrier: at least ${POOL_BARRIER.height} m high, no more than ${mm(POOL_BARRIER.gapUnder)} under it, nothing to climb within ${mm(POOL_BARRIER.clearZone)} of its outside, and a self-closing, self-latching gate that opens away from the pool (AS 1926.1, as the Swimming Pools Act 1992 (NSW) calls it up). The pool is registered and its barrier certified.`,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// Every piece

export type LandFacts =
  | { kind: 'path'; piece: LandPath; facts: PathFacts }
  | { kind: 'steps'; piece: LandSteps; facts: StepsFacts }
  | { kind: 'bed'; piece: LandBed; facts: BedFacts }
  | { kind: 'fence'; piece: LandFence; facts: FenceFacts }

export function landFacts(p: LandPiece, ground: Ground, boundary: Vec2[] = []): LandFacts {
  switch (p.kind) {
    case 'path':
      return { kind: 'path', piece: p, facts: pathFacts(p, ground) }
    case 'steps':
      return { kind: 'steps', piece: p, facts: stepsFacts(p, ground) }
    case 'bed':
      return { kind: 'bed', piece: p, facts: bedFacts(p) }
    case 'fence':
      return { kind: 'fence', piece: p, facts: fenceFacts(p, ground, boundary) }
  }
}

/** A piece's cut, fill and soil. */
export const volumesOf = (f: LandFacts): Volumes => f.facts.volumes

// ---------------------------------------------------------------------------
// What the estimate counts

export interface LandQuantities {
  /** Paths' area by paving (m²), with how many and their ids. */
  paths: Partial<Record<Paving, { area: number; count: number; ids: string[] }>>
  /** Steps by material: metres of step (each step's width, added up), and how many flights. */
  steps: Partial<Record<StepMaterial, { metres: number; risers: number; count: number; ids: string[] }>>
  /** Garden bed edges' face by edge (m²). */
  beds: Partial<Record<Exclude<BedEdge, 'none'>, { face: number; count: number; ids: string[] }>>
  /** Garden soil for raised beds (m³). */
  soil: number
  /** Fences' length by type (m). */
  fences: Partial<Record<FenceType, { length: number; count: number; ids: string[] }>>
  /** The landscaping's own cut and fill (m³), raised beds' soil not counted. */
  cut: number
  fill: number
  ids: string[]
}

export function landQuantities(facts: LandFacts[]): LandQuantities | null {
  if (!facts.length) return null
  const q: LandQuantities = { paths: {}, steps: {}, beds: {}, soil: 0, fences: {}, cut: 0, fill: 0, ids: [] }
  for (const f of facts) {
    q.cut += f.facts.volumes.cut
    q.fill += f.facts.volumes.fill
    q.soil += f.facts.volumes.soil
    q.ids.push(f.piece.id)
    if (f.kind === 'path') {
      const c = (q.paths[f.piece.paving] ??= { area: 0, count: 0, ids: [] })
      c.area += f.facts.area
      c.count++
      c.ids.push(f.piece.id)
    } else if (f.kind === 'steps') {
      if (!f.facts.risers) continue
      const c = (q.steps[f.piece.material] ??= { metres: 0, risers: 0, count: 0, ids: [] })
      c.metres += f.facts.risers * f.piece.width
      c.risers += f.facts.risers
      c.count++
      c.ids.push(f.piece.id)
    } else if (f.kind === 'bed') {
      if (f.piece.edge === 'none' || !f.facts.face) continue
      const c = (q.beds[f.piece.edge] ??= { face: 0, count: 0, ids: [] })
      c.face += f.facts.face
      c.count++
      c.ids.push(f.piece.id)
    } else {
      const c = (q.fences[f.piece.type] ??= { length: 0, count: 0, ids: [] })
      c.length += f.facts.length
      c.count++
      c.ids.push(f.piece.id)
    }
  }
  return q
}
