// The swept path checks: can the design car drive down the drive and into the garage (and back
// out the same way), and on a battle-axe lot, can it turn round and leave forwards? The car, the
// path and the search are src/plan/swept.ts; the rows read its results the way the crossing
// checks read src/plan/crossing.ts. Each says it plainly first, the standard's car after.

import { CLEARANCE, DOOR_CLEARANCE, MAX_MOVES, minRadius, type DesignCar, type Obstacle, type SweptHit, type SweptPath } from '../plan/swept'
import type { CheckResult, CheckStatus, Source } from './types'
import { mmText } from '../shell/format'

export const SWEPT_CHECKS = ['drive-swept', 'drive-leave'] as const

/**
 * AS/NZS 2890.1:2004 is called up by Housing Code cl 3.16(2) and the councils; it's paid and not
 * read, so the cars' sizes are the commonly quoted ones and the 300 mm clearance is the 2024
 * draft's (docs/research/compliance-and-swept-path-sources.md).
 */
const SWEPT_SOURCE: Source = {
  clause: 'AS/NZS 2890.1:2004 design cars (B85, B99) and swept path; Housing Code cl 3.16(2)',
  confidence: 'unverified',
  asAt: 'cars’ sizes as commonly quoted, not read; 300 mm clearance from the 2024 draft',
}
const LEAVE_SOURCE: Source = { clause: 'Housing Code cl 3.16(3)', confidence: 'read', asAt: 'Aug 2025 consolidation' }

const carText = (c: DesignCar) => `${c.plain} (the standard’s ${c.id} car, ${c.length.toFixed(2)} × ${c.width.toFixed(2)} m)`
const first = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`

/** What it comes closest to, in words: "runs into the boundary", "passes a wall of the house with 180 mm". */
function hitText(h: SweptHit): string {
  return h.gap < 0 ? `runs into ${h.label}` : `passes ${h.label} with ${mmText(Math.abs(h.gap))}, under the ${mmText(Math.abs(h.clear))} to leave`
}

const LIMIT = `${mmText(CLEARANCE)} clear of walls, fences, the boundary, trees and retaining walls (${mmText(DOOR_CLEARANCE)} at the garage door’s sides), tyres on the paving`

/** The swept path rows for one drive. `suffix` tells drives apart when there's more than one. */
export function sweptChecks(s: SweptPath, suffix = '', battleAxe = false): CheckResult[] {
  const id = (k: (typeof SWEPT_CHECKS)[number]) => `${k}${suffix ? `:${s.site.id}` : ''}`
  const { car, run, drive, site } = s
  const hit = run.hits.find(h => h.gap < 0)
  const tight = run.hits.filter(h => h.gap >= 0)
  const status: CheckStatus = hit || !drive.reached ? 'fail' : tight.length || run.offPaving ? 'warn' : 'pass'
  const into = site.door ? 'into the garage' : 'onto the drive'
  const value = hit
    ? `${first(hitText(hit))} on the way ${into}`
    : !drive.reached
      ? `Can’t line up with the garage door: the turn is tighter than the car can make`
      : tight.length
        ? first(hitText(tight[0]))
        : run.offPaving
          ? 'A tyre runs off the paving'
          : `Drives ${into} with room to spare${run.closest ? `, ${mmText(Math.abs(run.closest.gap))} at the closest (${run.closest.label})` : ''}`
  const rows: CheckResult[] = [
    {
      id: id('drive-swept'),
      title: `${car.id} car can drive in${suffix}`,
      status,
      value,
      limit: LIMIT,
      note: [
        hit && hit.kind === 'tree' ? 'Move the drive, or mark the tree for removal (Site › Features).' : null,
        hit?.implied
          ? 'That wall isn’t drawn, but the earthworks need it there: where the levelled ground stops in a vertical edge, someone has to build a wall. Change the levels or the edge so it isn’t needed, or move the drive.'
          : hit && hit.kind !== 'tree'
            ? 'Widen the drive or the door, or move what’s in the way: the red on the plan (Design › Driveway) shows where.'
            : null,
        !hit && tight.length > 1 ? `Also ${tight.slice(1).map(hitText).join('; ')}.` : null,
        run.offPaving ? 'A tyre leaves the paving on the lot: widen the drive where the plan shows it, or pave the corner.' : null,
        `${first(carText(car))} driven from the street end down the drive’s centreline${site.path ? ' and round its bends' : ''}${site.door ? ', square in through the garage door and parked with its back bumper clear of the door' : ', parked on the drive just short of its garage end (no garage door found at its garage end)'}. Backing out retraces the same path, so it clears the same way.`,
        'It steers no tighter than the car’s turning circle, rounding the bends as a driver would, in one go: a car that needs to shuffle back and forth to get in isn’t shown.',
        'Not checked: turning in from the road (the row above), a second car parked beside it, and anything not drawn (fences inside the lot, letterboxes, poles).',
      ]
        .filter(Boolean)
        .join(' '),
      source: SWEPT_SOURCE,
      // The retaining wall in the way, so Go to fix picks it; an implied one is fixed where the walls are listed.
      ...(hit?.id ? { walls: [hit.id] } : hit?.implied ? { fixAt: 'walls' as const } : {}),
    },
  ]
  if (battleAxe) rows.push(leaveCheck(s, id('drive-leave'), `${car.id} car can leave forwards${suffix}`))
  return rows
}

/**
 * What hems the car in where it has to turn round: the walls, corners, boundary and trees nearest
 * where it parks (within a turning circle and a car length), nearest first, each named once.
 */
export function hemmedBy(s: SweptPath, most = 2): Obstacle[] {
  const reach = minRadius(s.car) + s.car.length
  const p = s.park.p
  const near = (o: Obstacle) => {
    const d: [number, number] = [o.b[0] - o.a[0], o.b[1] - o.a[1]]
    const l2 = d[0] * d[0] + d[1] * d[1]
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - o.a[0]) * d[0] + (p[1] - o.a[1]) * d[1]) / l2)) : 0
    return Math.hypot(p[0] - o.a[0] - t * d[0], p[1] - o.a[1] - t * d[1]) - o.r
  }
  const seen = new Set<string>()
  return s.site.obstacles
    .map(o => ({ o, d: near(o) }))
    .filter(x => x.d < reach)
    .sort((a, b) => a.d - b.d)
    .filter(x => (seen.has(x.o.label) ? false : (seen.add(x.o.label), true)))
    .slice(0, most)
    .map(x => x.o)
}

/** A battle-axe lot: the car turns round on the lot and leaves forwards (cl 3.16(3)). */
function leaveCheck(s: SweptPath, id: string, title: string): CheckResult {
  const { car } = s
  const t = s.turn
  const limit = 'Vehicles can leave the lot in a forward direction'
  if (!t) {
    const hem = hemmedBy(s)
    const wall = hem.find(o => o.id)
    return {
      id,
      title,
      status: 'fail',
      value: `No way found to turn ${car.id === 'B85' ? 'an ordinary' : 'a large'} car round on the paving in up to ${MAX_MOVES} moves${hem.length ? `: hemmed in by ${hem.map(o => o.label).join(' and ')}` : ''}`,
      limit,
      note: `On a battle-axe lot the car has to be able to turn round and drive out forwards. Draw a turning bay beside the garage or the drive (an Outdoor area, type Slab or Driveway) big enough for ${carText(car)} to back into and drive out of. Searched: backing out of the garage and shuffling forwards and back at up to full lock, its tyres on the paving and clear of walls, the boundary, trees and retaining walls.`,
      source: LEAVE_SOURCE,
      ...(wall?.id ? { walls: [wall.id] } : {}),
    }
  }
  const many = t.moves > 3
  const status: CheckStatus = t.tight || many ? 'warn' : 'pass'
  const tightBy = t.tight ? t.run.hits[0] : undefined
  return {
    id,
    title,
    status,
    value: `Backs out, turns and drives out forwards in ${t.moves} moves${t.tight ? `, but only passing closer than the room to leave${tightBy ? ` to ${tightBy.label}` : ''}` : ''}`,
    limit,
    note: [
      t.tight ? `It only fits passing something closer than ${mmText(CLEARANCE)}: give the turning bay more room.` : null,
      many ? `${t.moves} moves is more than the three the 2024 draft of AS/NZS 2890.1 allows for an ordinary car: a bigger turning bay makes it easier.` : null,
      `One way to do it for ${carText(car)}, shaded purple on the plan (Design › Driveway). A move is each time it goes forwards or backwards; backing out and driving away is 2.`,
    ]
      .filter(Boolean)
      .join(' '),
    source: LEAVE_SOURCE,
    ...(tightBy?.id ? { walls: [tightBy.id] } : {}),
  }
}

/** Placeholder rows for a plan with no driveway: waitForDesign turns them into "Not drawn yet". */
export function noSweptChecks(battleAxe: boolean): CheckResult[] {
  return [
    { id: 'drive-swept', title: 'B85 car can drive in', status: 'pass', source: SWEPT_SOURCE },
    ...(battleAxe ? [{ id: 'drive-leave', title: 'B85 car can leave forwards', status: 'pass' as const, source: LEAVE_SOURCE }] : []),
  ]
}

/** Every drive's swept path rows. */
export function allSweptChecks(paths: SweptPath[], battleAxe: boolean): CheckResult[] {
  if (!paths.length) return noSweptChecks(battleAxe)
  return paths.flatMap((p, i) => sweptChecks(p, paths.length > 1 ? ` · ${p.site.name || `Driveway ${i + 1}`}` : '', battleAxe))
}
