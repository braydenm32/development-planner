// Where a stair lands. The NCC limits (./stairs.ts) check its risers and going; these check that it
// gets you somewhere: the top step arrives on the floor it joins, inside that floor's walls, with
// no wall across the flight or across the step off the top, and no flight longer than the NCC allows.
// The stair's card lists what's wrong, in the same amber line as "Its top meets no floor".

import { pointInPolygon, ringDistance, type Vec2 } from '../lib/geom'
import { areaKind, houseWalls, levelById, type Plan, type Stair, type Wall } from './model'
import { stairArrivalLevel, stairBottomLevel, stairFlights, stairLayout, stairMeetsNoFloor } from './stairs'
import { compassWord } from '../sections/common'
import { levelRings } from './storeys'

/** The most risers the NCC allows in one flight (Housing Provisions 11.2.2). */
const MAX_FLIGHT_RISERS = 18
/** The fewest risers the NCC allows in a flight. */
const MIN_FLIGHT_RISERS = 2

/** How far past the top riser the first step onto the floor lands (m), and how far the way off the top is checked for a wall. */
const STEP_OFF = 0.3
const WAY_OFF = 0.6
/** A step this close to the floor's edge is on it (m). */
const EDGE_REACH = 0.15

export interface StairIssue {
  id: 'outside' | 'wall' | 'wall-top' | 'wall-foot' | 'flight'
  text: string
}

/** The issues that mean nobody can walk up the stair, in the order they're said: blocked at its foot or its top, through a wall, or arriving off the floor. */
export const UNWALKABLE: StairIssue['id'][] = ['wall-foot', 'wall-top', 'wall', 'outside']

/** The risers in each flight: one for a straight stair, two either side of a landing. */
export const flightRisers = (s: Pick<Stair, 'rise' | 'shape' | 'risers' | 'split' | 'landing'>): number[] => stairFlights(s)

/** Where segment p–q crosses wall w's centreline, as the distance along the wall from its start; null when it doesn't. */
function crossing(p: Vec2, q: Vec2, w: Pick<Wall, 'a' | 'b'>): number | null {
  const rx = q[0] - p[0]
  const ry = q[1] - p[1]
  const sx = w.b[0] - w.a[0]
  const sy = w.b[1] - w.a[1]
  const den = rx * sy - ry * sx
  if (Math.abs(den) < 1e-12) return null
  const t = ((w.a[0] - p[0]) * sy - (w.a[1] - p[1]) * sx) / den
  const u = ((w.a[0] - p[0]) * ry - (w.a[1] - p[1]) * rx) / den
  return t > 1e-6 && t < 1 - 1e-6 && u >= 0 && u <= 1 ? u * Math.hypot(sx, sy) : null
}

/** The first of `walls` that the path crosses where it has no door, opening or garage door to walk through. */
function wallAcross(plan: Plan, path: Vec2[], walls: Wall[]): Wall | undefined {
  return walls.find(w => {
    for (let i = 0; i + 1 < path.length; i++) {
      const at = crossing(path[i], path[i + 1], w)
      if (at === null) continue
      const through = plan.openings.some(o => o.wall === w.id && o.kind !== 'window' && Math.abs(o.offset - at) <= o.width / 2)
      if (!through) return true
    }
    return false
  })
}

function distToRings(p: Vec2, rings: Vec2[][]): number {
  return rings.reduce((d, ring) => Math.min(d, ringDistance(p, ring)), Infinity)
}

/**
 * What's wrong with where a stair lands, in words; empty when it lands well (or can't be told
 * yet: a top that meets no floor is flagged by stairMeetsNoFloor, and a floor with no walls
 * drawn has no edge to be outside of).
 */
export function stairLandingIssues(plan: Plan, s: Stair): StairIssue[] {
  const out: StairIssue[] = []
  const L = stairLayout(s)
  const own = levelById(plan, s.level)
  const to = stairMeetsNoFloor(plan, s) ? undefined : stairArrivalLevel(plan, s)
  const side = (v: Vec2) => compassWord(v, plan.placement.rotation)
  const walk = L.walk
  const end = walk[walk.length - 1]
  const prev = walk[walk.length - 2] ?? end
  const len = Math.hypot(end[0] - prev[0], end[1] - prev[1]) || 1
  const dir: Vec2 = [(end[0] - prev[0]) / len, (end[1] - prev[1]) / len]

  // The flight itself, through its own level's walls.
  const through = wallAcross(plan, walk, houseWalls(plan.walls.filter(w => w.level === s.level)))
  if (through)
    out.push({
      id: 'wall',
      text: `It runs through a wall on ${own?.name ?? 'its level'} where there’s no door or opening. Move the stair, or put an opening in the wall.`,
    })

  if (to) {
    // The first step onto the floor it joins: on that floor (inside its walls, or on a slab or deck drawn on it).
    const foot: Vec2 = [end[0] + dir[0] * STEP_OFF, end[1] + dir[1] * STEP_OFF]
    const rings = levelRings(plan, to.id)
    const decks = plan.areas.filter(a => a.level === to.id && a.pts.length >= 3 && (areaKind(a) === 'slab' || areaKind(a) === 'deck')).map(a => a.pts)
    const d = distToRings(foot, [...rings, ...decks])
    // On it, or within a wall's thickness of its edge (the floor carries on under the wall between two levels).
    const on = rings.some(r => pointInPolygon(foot[0], foot[1], r)) || decks.some(r => pointInPolygon(foot[0], foot[1], r)) || d <= EDGE_REACH
    if ((rings.length || decks.length) && !on) {
      out.push({
        id: 'outside',
        text: `It arrives outside ${to.name}’s walls: the top step is ${d.toFixed(2)} m from that floor. Move the stair under ${to.name}, or draw ${to.name} over where it arrives.`,
      })
    }
    // The way off the top step: no wall across it, on the level it leaves or the one it joins.
    if (!through) {
      const off: Vec2[] = [end, [end[0] + dir[0] * WAY_OFF, end[1] + dir[1] * WAY_OFF]]
      const blocked = wallAcross(plan, off, houseWalls(plan.walls.filter(w => w.level === s.level || w.level === to.id)))
      if (blocked)
        out.push({
          id: 'wall-top',
          text: `Its top is blocked: a wall on ${levelById(plan, blocked.level)?.name ?? 'the level'} stands across the top step with no door or opening, on its ${side(dir)} side, so there’s no way off the stair. Move the stair, or put an opening in the wall.`,
        })
    }
  }

  // The way onto the bottom step: no wall across it on the floor the stair starts from.
  if (!through && walk.length > 1) {
    const start = walk[0]
    const l0 = Math.hypot(walk[1][0] - start[0], walk[1][1] - start[1]) || 1
    const back: Vec2 = [-(walk[1][0] - start[0]) / l0, -(walk[1][1] - start[1]) / l0]
    const foot = stairBottomLevel(plan, s) ?? own
    const on: Vec2[] = [start, [start[0] + back[0] * WAY_OFF, start[1] + back[1] * WAY_OFF]]
    const blocked = foot && wallAcross(plan, on, houseWalls(plan.walls.filter(w => w.level === foot.id)))
    if (blocked)
      out.push({
        id: 'wall-foot',
        text: `Its foot is blocked: a wall on ${foot.name} stands across the bottom step with no door or opening, on its ${side(back)} side, so there’s no way onto the stair. Move the stair, or put an opening in the wall.`,
      })
  }

  const flights = flightRisers(s)
  const longest = Math.max(...flights)
  if (longest > MAX_FLIGHT_RISERS)
    out.push({
      id: 'flight',
      text: `${longest} risers in one flight: the building code (NCC) allows ${MAX_FLIGHT_RISERS} before a landing. ${flights.length === 1 ? 'Add a landing part way, or make it an L or U stair.' : 'Move treads from that flight to the other one, or split the climb between two stairs.'}`,
    })
  else if (flights.length > 1 && Math.min(...flights) < MIN_FLIGHT_RISERS)
    out.push({
      id: 'flight',
      text: `One riser ${flights[0] < MIN_FLIGHT_RISERS ? 'before' : 'after'} the landing: the building code (NCC) wants at least ${MIN_FLIGHT_RISERS} in each flight. Move a tread to that side of the landing.`,
    })
  return out
}
