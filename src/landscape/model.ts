// Landscaping on the ground (audit N7/L11): paths, outdoor steps, garden beds and fences. Each is
// drawn on the plan with its own tool (the rail's Site group) and kept in the plan's `landscape`
// list, in the survey's eastings and northings (as painted grading is), so a fence along the
// boundary stays on the boundary when the house moves. Each moves its own earth (src/landscape/
// calc.ts), which joins the Levelling totals and the estimate with lines of its own.
//
// Missing in plans saved before landscaping, which load exactly as they were.

import type { Vec2 } from '../lib/geom'

export type LandKind = 'path' | 'steps' | 'bed' | 'fence'

/** What a path is paved with: it picks the path's rate and how deep its base is dug. */
export type Paving = 'concrete' | 'pavers' | 'gravel' | 'stepping'

/** What outdoor steps are built of. */
export type StepMaterial = 'concrete' | 'sleeper' | 'stone'

/** A garden bed's edge: sleepers, blocks, steel edging, or none (a sunk bed cut into the lawn). */
export type BedEdge = 'sleeper' | 'block' | 'steel' | 'none'

/** Colorbond (steel sheet), timber paling, or a pool fence (a pool barrier). */
export type FenceType = 'colorbond' | 'paling' | 'pool'

interface Base {
  id: string
  /** Its own name, if it's been given one ("Side path"). */
  name?: string
}

/** A path: a run of straight pieces, `width` wide, laid on the finished ground or to a set fall. */
export interface LandPath extends Base {
  kind: 'path'
  /** Its centreline, in survey coordinates (easting, northing), 2 points or more. */
  pts: Vec2[]
  width: number
  paving: Paving
  /** A set fall of 1 in this many, from its first point to its last. Missing follows the finished ground. */
  fall?: number
  /** With a set fall, it rises from its first point instead of falling. */
  rises?: true
  /** With a set fall, its RL at its first point; missing is the ground there. */
  from?: number
}

/** Outdoor steps from one end to the other, between two levels. */
export interface LandSteps extends Base {
  kind: 'steps'
  /** Its two ends, in survey coordinates: the way the steps run. */
  pts: [Vec2, Vec2]
  width: number
  material: StepMaterial
  /** The RL at each end; missing follows the finished ground there. */
  at?: { a?: number; b?: number }
}

/** A garden bed: an outline raised on an edge (sleepers, blocks) and filled with soil, or sunk into the ground. */
export interface LandBed extends Base {
  kind: 'bed'
  /** Its outline, in survey coordinates, 3 points or more. */
  pts: Vec2[]
  /** Sunk into the ground instead of raised above it. */
  sunk?: true
  /** How high its edge stands (raised), or how deep it's dug (sunk), in m. */
  height: number
  edge: BedEdge
}

/** A fence along or inside the boundary, stepping with the ground in level panels or raked to follow it. */
export interface LandFence extends Base {
  kind: 'fence'
  /** Its line, in survey coordinates, 2 points or more. */
  pts: Vec2[]
  height: number
  type: FenceType
  /** Its top follows the slope of the ground instead of stepping in level panels. */
  raked?: true
}

export type LandPiece = LandPath | LandSteps | LandBed | LandFence

/** The tools that draw each kind (src/plan/store.ts Tool). */
export const LAND_TOOLS = ['path', 'steps', 'bed', 'fence'] as const
export type LandTool = (typeof LAND_TOOLS)[number]
export const isLandTool = (t: string): t is LandTool => (LAND_TOOLS as readonly string[]).includes(t)

/** What each kind is called, in the inspector's header and the lists. */
export const LAND_NAMES: Record<LandKind, string> = { path: 'Path', steps: 'Outdoor steps', bed: 'Garden bed', fence: 'Fence' }

export const PAVINGS: { id: Paving; label: string }[] = [
  { id: 'concrete', label: 'Concrete' },
  { id: 'pavers', label: 'Pavers on sand' },
  { id: 'gravel', label: 'Gravel or crushed rock' },
  { id: 'stepping', label: 'Stepping stones in gravel' },
]

export const STEP_MATERIALS: { id: StepMaterial; label: string }[] = [
  { id: 'concrete', label: 'Concrete' },
  { id: 'sleeper', label: 'Timber or concrete sleepers' },
  { id: 'stone', label: 'Stone or block' },
]

export const BED_EDGES: { id: BedEdge; label: string }[] = [
  { id: 'sleeper', label: 'Sleepers' },
  { id: 'block', label: 'Blocks' },
  { id: 'steel', label: 'Steel edging' },
  { id: 'none', label: 'No edge' },
]

export const FENCE_TYPES: { id: FenceType; label: string }[] = [
  { id: 'colorbond', label: 'Colorbond' },
  { id: 'paling', label: 'Timber paling' },
  { id: 'pool', label: 'Pool fence' },
]

/** How a new piece of each kind starts, and what the tool card changes for the next one. */
export interface LandDefaults {
  path: { width: number; paving: Paving }
  steps: { width: number; material: StepMaterial }
  bed: { height: number; edge: BedEdge; sunk: boolean }
  fence: { height: number; type: FenceType; raked: boolean }
}

export const LAND_DEFAULTS: LandDefaults = {
  path: { width: 1.0, paving: 'pavers' },
  steps: { width: 1.2, material: 'concrete' },
  bed: { height: 0.4, edge: 'sleeper', sunk: false },
  fence: { height: 1.8, type: 'colorbond', raked: false },
}

/** A fence type's usual height: a pool fence is 1.2 m, the least a pool barrier can be. */
export const FENCE_HEIGHT: Record<FenceType, number> = { colorbond: 1.8, paling: 1.8, pool: 1.2 }

let counter = 0
export const landId = (kind: LandKind) => `${kind}_${Date.now().toString(36)}${(counter = (counter + 1) % 1e6).toString(36)}${Math.random().toString(36).slice(2, 5)}`

/** The plan's landscaping: none in an older plan. */
export const landOf = (plan: { landscape?: LandPiece[] }): LandPiece[] => plan.landscape ?? []

/** A piece's name: its own, or its kind's. */
export const landName = (p: LandPiece) => p.name?.trim() || LAND_NAMES[p.kind]

/** The plan with a piece added: one change, one undo step. */
export function addLand<P extends { landscape?: LandPiece[] }>(plan: P, piece: LandPiece): P {
  return { ...plan, landscape: [...landOf(plan), piece] }
}

/** The plan with a piece changed (the same plan when there's no such piece). */
export function updateLand<P extends { landscape?: LandPiece[] }>(plan: P, id: string, patch: Partial<LandPiece>): P {
  const list = landOf(plan)
  if (!list.some(x => x.id === id)) return plan
  return { ...plan, landscape: list.map(x => (x.id === id ? clean({ ...x, ...patch } as LandPiece) : x)) }
}

/** Fields set to undefined go, so a saved piece holds only what was set. */
function clean<T extends object>(x: T): T {
  const out = { ...x }
  for (const k of Object.keys(out) as (keyof T)[]) if (out[k] === undefined) delete out[k]
  return out
}

/** The plan without a piece; the list goes with its last piece, so the plan is as it was before any. */
export function removeLand<P extends { landscape?: LandPiece[] }>(plan: P, id: string): P {
  const list = landOf(plan)
  if (!list.some(x => x.id === id)) return plan
  const rest = list.filter(x => x.id !== id)
  if (rest.length) return { ...plan, landscape: rest }
  const out = { ...plan }
  delete out.landscape
  return out
}

/** A piece's points, all moved by `d` (survey coordinates). */
export function moveLand(p: LandPiece, d: Vec2): LandPiece {
  const pts = p.pts.map(q => [q[0] + d[0], q[1] + d[1]] as Vec2)
  return { ...p, pts } as LandPiece
}

const isPoint = (v: unknown): v is Vec2 => Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && Number.isFinite(n))
const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback)
const oneOf = <T extends string>(v: unknown, list: { id: T }[], fallback: T): T => (list.some(x => x.id === v) ? (v as T) : fallback)
const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** One saved piece made safe to draw, or null when it can't be. */
export function normalizeLandPiece(x: unknown): LandPiece | null {
  const p = x as Partial<LandPiece> & { kind?: string } | null
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !Array.isArray(p.pts) || !p.pts.every(isPoint)) return null
  const name = typeof p.name === 'string' && p.name.trim() ? { name: p.name } : {}
  const pts = p.pts as Vec2[]
  switch (p.kind) {
    case 'path': {
      if (pts.length < 2) return null
      const q = p as Partial<LandPath>
      const fall = finite(q.fall)
      return clean({
        id: p.id,
        kind: 'path',
        ...name,
        pts,
        width: num(q.width, 0.3, 10, LAND_DEFAULTS.path.width),
        paving: oneOf(q.paving, PAVINGS, LAND_DEFAULTS.path.paving),
        fall: fall !== undefined && fall >= 1 ? fall : undefined,
        rises: q.rises === true ? true : undefined,
        from: finite(q.from),
      } as LandPath)
    }
    case 'steps': {
      if (pts.length !== 2) return null
      const q = p as Partial<LandSteps>
      const a = finite(q.at?.a)
      const b = finite(q.at?.b)
      return clean({
        id: p.id,
        kind: 'steps',
        ...name,
        pts: [pts[0], pts[1]],
        width: num(q.width, 0.5, 10, LAND_DEFAULTS.steps.width),
        material: oneOf(q.material, STEP_MATERIALS, LAND_DEFAULTS.steps.material),
        at: a !== undefined || b !== undefined ? clean({ a, b }) : undefined,
      } as LandSteps)
    }
    case 'bed': {
      if (pts.length < 3) return null
      const q = p as Partial<LandBed>
      return clean({
        id: p.id,
        kind: 'bed',
        ...name,
        pts,
        sunk: q.sunk === true ? true : undefined,
        height: num(q.height, 0.05, 2, LAND_DEFAULTS.bed.height),
        edge: oneOf(q.edge, BED_EDGES, LAND_DEFAULTS.bed.edge),
      } as LandBed)
    }
    case 'fence': {
      if (pts.length < 2) return null
      const q = p as Partial<LandFence>
      return clean({
        id: p.id,
        kind: 'fence',
        ...name,
        pts,
        height: num(q.height, 0.3, 4, LAND_DEFAULTS.fence.height),
        type: oneOf(q.type, FENCE_TYPES, LAND_DEFAULTS.fence.type),
        raked: q.raked === true ? true : undefined,
      } as LandFence)
    }
  }
  return null
}

/** A saved plan's landscaping, with anything malformed left out; kept only when there's some. */
export function landscapeField(v: unknown): { landscape?: LandPiece[] } {
  const list = Array.isArray(v) ? v.map(normalizeLandPiece).filter((x): x is LandPiece => x !== null) : []
  return { landscape: list.length ? list : undefined }
}

/** A piece's size in a few words, for the phone's peek and the lists: "12.4 m long", "6.2 m²". */
export function landSize(p: LandPiece): string {
  const len = p.pts.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - p.pts[i][0], q[1] - p.pts[i][1]), 0)
  if (p.kind === 'bed') {
    let a = 0
    p.pts.forEach((q, i) => {
      const r = p.pts[(i + 1) % p.pts.length]
      a += q[0] * r[1] - r[0] * q[1]
    })
    return `${Math.abs(a / 2).toFixed(1)} m²`
  }
  return `${len.toFixed(1)} m long`
}

/** The piece with this id, if the plan has it. */
export const landById = (plan: { landscape?: LandPiece[] }, id: string) => landOf(plan).find(x => x.id === id)
