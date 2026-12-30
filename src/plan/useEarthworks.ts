import { useMemo } from 'react'
import {
  evaluateEarthworks,
  prepareEarthworks,
  type Barrier,
  type EarthworksResult,
  type Platform,
  type PreparedEarthworks,
} from '../lib/earthworks'
import type { Survey } from '../lib/survey'
import type { Heightfield, Terrain } from '../lib/terrain'
import type { Vec2 } from '../lib/geom'
import type { WallStrip } from '../lib/terrainMesh'
import { gradingPlatforms } from '../grading/model'
import { doorFronts, drivewayPlatforms } from './driveway'
import { earthworksOf, type Earthworks, type Plan } from './model'
import { earthworksPlatforms, retainingStrips } from './platforms'
import { piecePlatforms, pieceSpecs, type PieceSpec } from './groundPieces'
import { applyEdges } from './edges'
import { suggestWalls, type WallSuggestion } from '../grading/suggest'
import { edgeWallFamily, edgeWallLabel, sideAndRear, SUGGESTED_THICKNESS } from '../grading/walls'

export interface Earth {
  prep: PreparedEarthworks
  result: EarthworksResult
  platforms: Platform[]
  /** The retaining walls' footprints, which the finished ground's step stays inside in 3D. */
  strips: WallStrip[]
  /**
   * The walls the things set to Walls where needed get (src/plan/edges.ts): where a batter breaks
   * one of the suggester's rules. Their lines stop the cut and fill like drawn walls, and they count
   * as implied walls (src/grading/implied.ts).
   */
  edgeWalls?: WallSuggestion[]
  /** The ground kept clear in front of garage doors with no driveway yet, where no wall is suggested or needed (doorFronts). */
  fronts?: Vec2[][]
}

/** What Walls where needed needs: the things set to it, and the side and rear boundary edges a batter must keep 1 m from. */
export interface EdgeInputs {
  auto: string[]
  counted: number[]
}

/**
 * What the finished ground is worked out from: the levelled areas (the house's, the painted grading
 * and driveways), the settings, the retaining walls, and the pools and tanks set in or on the ground
 * (whose levels follow the natural ground, so they're read in earthFrom). Last, the ground in
 * front of garage doors with no driveway yet: it moves no earth, but no wall is asked for there.
 */
export type EarthInputs = [Platform[], Earthworks, WallStrip[], PieceSpec[]?, (EdgeInputs | null)?, Vec2[][]?]

export function earthInputs(plan: Plan, survey: Pick<Survey, 'origin' | 'boundary'>): EarthInputs {
  // Driveways with levels of their own are graded in with the rest: one finished ground for all.
  // Each thing's edge choice: walls all round are vertical edges; Walls where needed is worked out in earthFrom.
  const { platforms, auto } = applyEdges(plan, [
    ...earthworksPlatforms(plan, survey.origin),
    ...gradingPlatforms(plan, survey.origin),
    ...drivewayPlatforms(plan, survey.origin, survey.boundary),
  ])
  const ew = earthworksOf(plan)
  const strips = retainingStrips(plan, survey.origin)
  const specs = pieceSpecs(plan, survey.origin)
  const edges = auto.length ? { auto, counted: sideAndRear(plan, survey.boundary) } : null
  const fronts = doorFronts(plan, survey.origin)
  return fronts.length ? [platforms, ew, strips, specs, edges, fronts] : edges ? [platforms, ew, strips, specs, edges] : [platforms, ew, strips, specs]
}

/** Cut and fill on the natural ground for those inputs. */
export function earthFrom(natural: Heightfield, boundary: Survey['boundary'], [house, opts, walls, specs = [], edges, fronts]: EarthInputs): Earth {
  const pieces = piecePlatforms(specs, natural)
  const platforms = pieces.platforms.length ? [...house, ...pieces.platforms] : house
  const strips = pieces.strips.length ? [...walls, ...pieces.strips] : walls
  // Retaining walls are the lines cut and fill stops at; a pool's shell only holds its own hole.
  const barriers = walls.map((s): Barrier => [s.a, s.b])
  const prep = prepareEarthworks(natural, boundary, platforms, opts, barriers, true)
  const earth: Earth = { prep, result: evaluateEarthworks(prep), platforms, strips, ...(fronts ? { fronts } : {}) }
  return edges?.auto.length ? withEdgeWalls(earth, natural, boundary, opts, barriers, edges) : earth
}

/**
 * Walls where needed: the suggester's walls along the things set to it, found on the earthworks
 * with slopes, then built in as lines the cut and fill stops at, as a drawn wall is.
 */
function withEdgeWalls(earth: Earth, natural: Heightfield, boundary: Survey['boundary'], opts: Earthworks, barriers: Barrier[], edges: EdgeInputs): Earth {
  const found = suggestWalls({
    prep: earth.prep,
    boundary,
    counted: edges.counted,
    barriers,
    trees: [],
    sources: edges.auto,
    family: edgeWallFamily,
    label: edgeWallLabel,
    thickness: SUGGESTED_THICKNESS,
  })
  if (!found.length) return { ...earth, edgeWalls: [] }
  const lines = found.flatMap(s => s.path.slice(1).map((b, i): [Vec2, Vec2] => [s.path[i], b]))
  const strips: WallStrip[] = [...earth.strips, ...lines.map(([a, b]) => ({ a, b, half: SUGGESTED_THICKNESS / 2 }))]
  const prep = prepareEarthworks(natural, boundary, earth.platforms, opts, [...barriers, ...lines], true)
  const edgeWalls = found.map(
    (s): WallSuggestion => ({ ...s, key: `edge|${s.key}`, rule: 'implied', edge: 'auto', why: `Set to Walls where needed: ${s.why[0].toLowerCase()}${s.why.slice(1)}` }),
  )
  return { ...earth, prep, result: evaluateEarthworks(prep), strips, edgeWalls }
}

/** Cut and fill for the plan, worked out again only when the levelled areas or settings change. */
export function useEarthworks(plan: Plan | null, survey: Survey | null, terrain: Terrain | null): Earth | null {
  const key = plan && survey ? JSON.stringify(earthInputs(plan, survey)) : ''
  return useMemo(() => {
    if (!key || !terrain || !survey) return null
    return earthFrom(terrain.grid, survey.boundary, JSON.parse(key) as EarthInputs)
  }, [key, terrain, survey])
}
