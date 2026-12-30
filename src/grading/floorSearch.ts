// "Find a floor that passes the checks", by the house's floor level in Design › Ground › Place. The
// house stays where it is and its floor is tried at about 40 levels, 50 mm apart, up to a metre
// down and up from where it is. Each is worked out as the plan would be with the floor there: its
// cut and fill, the winter sun and every check, as Review › Checks counts them.
//
// Pure, and a level at a time (tryFloors is a generator), so the earthworks worker can put a
// change's own cut and fill first (src/plan/earthAside.ts). ./FloorFind.tsx shows what it found.

import { checksFor } from '../checks/checksOf'
import { isDriveCheck } from '../checks/crossing'
import type { CheckResult } from '../checks/types'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import { setHouseFloor } from '../plan/floorLevel'
import { floorRL, type Plan } from '../plan/model'
import { earthFrom, earthInputs, type Earth } from '../plan/useEarthworks'
import { sunFacts } from '../sun/facts'
import type { SunDate } from '../sun/solar'
import type { FailsContext } from './balance'

/** The levels tried are this far apart (m), on round RLs, and no further than this from the floor now. */
const STEP = 0.05
const REACH = 1

/** A floor level and the cut and fill it gives (m³). */
interface FloorAt {
  rl: number
  cut: number
  fill: number
}

export interface FloorFound {
  now: FloorAt
  /** The floor passes everything a floor level can, where it is now. */
  fine: boolean
  /** The level that passes with the least earth to move; null when none does. */
  best: FloorAt | null
  /** Where none passes: the level that comes closest, and the checks that still fail there. */
  closest: { rl: number; fails: string[] } | null
  /** The checks that fail at every level tried, and aren't about the ground (a setback, say). */
  other: string[]
  /** The lowest and highest levels tried. */
  from: number
  to: number
}

export interface FloorAsk {
  plan: Plan
  fails: Omit<FailsContext, 'sun'>
  /** The day the winter sun is worked out for. */
  date: SunDate
}

const mm = (v: number) => Math.round(v * 1000) / 1000

/** The levels to try, lowest first. */
export function floorsToTry(now: number): number[] {
  const per = Math.round(1 / STEP)
  const first = Math.ceil((now - REACH) * per - 1e-6)
  const last = Math.floor((now + REACH) * per + 1e-6)
  return Array.from({ length: last - first + 1 }, (_, i) => mm((first + i) / per))
}

interface Tried extends FloorAt {
  fails: CheckResult[]
}

function tryAt(a: FloorAsk, rl: number, survey: Survey, terrain: Terrain, have?: Earth): Tried {
  const plan = have ? a.plan : setHouseFloor(a.plan, rl)
  const earth = have ?? earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
  const { cut, fill, grid } = earth.result
  const sun = sunFacts({ plan, boundary: survey.boundary, origin: survey.origin, ground: grid, date: a.date })
  const { results } = checksFor({ plan, survey, terrain, earth, sun, ...a.fails })
  return { rl, cut, fill, fails: results.filter(r => r.status === 'fail') }
}

/** The checks on the ground's own levels (cut, fill, walls, how near the boundary, the driveway's grade): moving the house or a wall mends one the floor can't, so none is set aside. */
const ofGround = (id: string) => /^(hc|da)-(cut|fill|works|batters|retaining)/.test(id) || (isDriveCheck(id) && id !== 'drive-swept')

const plain = ({ rl, cut, fill }: Tried): FloorAt => ({ rl, cut, fill })
const titles = (rows: CheckResult[]) => [...new Set(rows.map(r => r.title))]

/** What the floors tried came to. `tries` is every level, lowest first; `now` the floor as it is. */
function found(now: Tried, tries: Tried[]): FloorFound {
  const all = [now, ...tries]
  // A check about something else that fails at every level isn't one the floor can put right.
  const every = now.fails.filter(r => !ofGround(r.id) && all.every(t => t.fails.some(f => f.id === r.id)))
  const same = new Set(every.map(r => r.id))
  const left = (t: Tried) => t.fails.filter(r => !same.has(r.id))
  const passing = tries.filter(t => !left(t).length)
  const least = (a: Tried, b: Tried) => a.cut + a.fill - (b.cut + b.fill) || Math.abs(a.rl - now.rl) - Math.abs(b.rl - now.rl)
  const fine = !left(now).length
  const best = fine ? null : [...passing].sort(least)[0]
  const close = fine || best ? null : [...all].sort((a, b) => left(a).length - left(b).length || least(a, b))[0]
  return {
    now: plain(now),
    fine,
    best: best ? plain(best) : null,
    closest: close ? { rl: close.rl, fails: titles(left(close)) } : null,
    other: titles(every),
    from: tries[0].rl,
    to: tries[tries.length - 1].rl,
  }
}

/** Try the floors, a level at a time. `earth` is the plan's own cut and fill. */
export function* tryFloors(a: FloorAsk, survey: Survey, terrain: Terrain, earth: Earth): Generator<void, FloorFound, void> {
  const now = tryAt(a, floorRL(a.plan), survey, terrain, earth)
  const tries: Tried[] = []
  for (const rl of floorsToTry(now.rl)) {
    yield
    tries.push(tryAt(a, rl, survey, terrain))
  }
  return found(now, tries)
}
