// A made-up 10 × 9 m slab house with a double garage door on its south side, set anywhere on the
// made-up sample block: the house the boundary walls, the garage door's front and the floor
// search are tried on.

import { exampleProjectText } from '../../example/exampleProject'
import { SAMPLE_E0, SAMPLE_N0 } from '../../example/sampleSurvey'
import type { Vec2 } from '../../lib/geom'
import { buildTerrain } from '../../lib/terrain'
import { startingFloorRL } from '../../plan/levelGround'
import { emptyPlan, normalizePlan, type Area, type Plan } from '../../plan/model'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'

const file = JSON.parse(exampleProjectText())
export const { survey } = readSite(file.survey)
export const terrain = buildTerrain(survey)

const W = 10
const D = 9

/** The house with its south-west corner `x`, `y` metres in from the block's; `door` is the middle of the garage door along the south wall. */
export function boxHouse(x: number, y: number, { door = 7, ffl }: { door?: number; ffl?: number } = {}): Plan {
  const plan = emptyPlan({ e: SAMPLE_E0 + x, n: SAMPLE_N0 + y, rotation: 0, ffl: 0 })
  const level = plan.levels[0].id
  const c: Vec2[] = [[0, 0], [W, 0], [W, D], [0, D]]
  const walls = c.map((a, i) => ({ id: `w${i}`, level, a, b: c[(i + 1) % 4], thickness: 0.27, kind: 'external' as const }))
  const p: Plan = {
    ...plan,
    checks: normalizePlan(structuredClone(file.plan)).checks,
    levels: plan.levels.map((l, i) => (i ? l : { ...l, floorType: 'slab' as const })),
    walls,
    openings: [{ id: 'g', wall: 'w0', kind: 'garage', offset: door, width: 4.8, height: 2.1, sill: 0, flipHinge: false, flipSwing: false }],
    rooms: [{ id: 'r', level, name: 'Living', at: [W / 2, D / 2] }],
  }
  return { ...p, placement: { ...p.placement, ffl: ffl ?? startingFloorRL(p, p.walls, survey, terrain.grid)! } }
}

/** A driveway from the garage door out to the street, in the house's frame. */
export const driveFor = (door: number, y: number): Area => ({ id: 'd', level: 'level_ground', name: 'Driveway', kind: 'driveway', top: 0, pts: [[door - 2.5, -y + 0.6], [door + 2.5, -y + 0.6], [door + 2.5, -0.135], [door - 2.5, -0.135]] })

export const earthOf = (p: Plan) => earthFrom(terrain.grid, survey.boundary, earthInputs(p, survey))
