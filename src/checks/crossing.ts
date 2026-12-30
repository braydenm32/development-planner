// The driveway crossing checks: can a car get from the street to the garage? The grades along
// the drive, how much it tilts across, the footpath crossing's fall, the changes of grade where
// the drive meets the footpath and the garage, whether a car's underside scrapes, and whether a
// car can turn in. Each row says it plainly first (a hump, a dip, the kerb ramp, a large car) with
// the engineer's word after it (summit, sag, layback, the B99 car); src/guide/glossary.ts has them.
// The council's numbers come first (its DCP and crossing drawings, in ./councils), and
// AS/NZS 2890.1:2004 fills in the rest, with the same marks for how sure the research is
// (docs/research/compliance-and-swept-path-sources.md). The geometry is src/plan/crossing.ts.

import { flatWords, gradeText, MAX_CROSS_FALL } from '../lib/drape'
import {
  driveProfile,
  gradeBreaks,
  kerbFromBoundary,
  rampOf,
  scrapeAlong,
  segmentsOf,
  simplify,
  STEP,
  turnIn,
  type ClearanceTemplate,
  type CrossingShape,
  type DriveLine,
  type DriveProfile,
  type GradeBreak,
  type Scrape,
  type Segment,
  type TurnIn,
  type TurningCar,
} from '../plan/crossing'
import { DESIGN_CARS } from '../plan/swept'
import type { Council, RuleSource } from './councils/types'
import { SWEPT_CHECKS } from './swept'
import { NEED_FRONT, type CheckResult, type CheckStatus, type Source } from './types'
import type { Vec2 } from '../lib/geom'
import { mmText } from '../shell/format'

// ---------------------------------------------------------------------------
// AS/NZS 2890.1 and the design cars, as the research has them

/**
 * AS/NZS 2890.1:2004, the standard the Housing Code (cl 3.16(2)) and the councils call up. It's a
 * paid standard the research hasn't read; its domestic driveway numbers are from the 2024 public
 * comment draft's summary, as councils commonly restate them.
 */
const AS = (clause: string, confidence: Source['confidence'] = 'secondary', asAt = 'from the 2024 draft’s summary, as councils restate the 2004 edition'): Source => ({
  clause: `AS/NZS 2890.1:2004 ${clause}`,
  confidence,
  asAt,
})

/** The steepest grade (1 in 4), and steeper than 1 in 5 wants a non-slip finish. */
const AS_MAX_GRADE = 0.25
const NON_SLIP_GRADE = 0.2
/** A change of grade over these needs a transition: summits (crests) and sags (dips). */
const SUMMIT = 0.125
const SAG = 0.15
/** Transition length: about 2 m up to an 18% change, 3 m beyond. */
const transitionLength = (change: number) => (change <= 0.18 ? 2 : 3)
/** Across the footpath, about 1 in 33 (the council's drawing decides). */
const AS_FALL = 0.03
/** The narrowest domestic driveway. */
const MIN_WIDTH = 3
/** A garage door for one car, at least. */
const MIN_DOOR = 2.5

/**
 * The B99 ground clearance template (2004 Appendix C): the swept path's B99 (DESIGN_CARS, the
 * commonly quoted 2004 car) riding 120 mm off the ground. The 120 mm clearance is read (the 2004
 * foreword). The template's approach and departure angles weren't read: the app takes a low 10°
 * each, which is stricter than most cars.
 */
export const B99: ClearanceTemplate = {
  wheelbase: DESIGN_CARS.B99.wheelbase,
  front: DESIGN_CARS.B99.front,
  rear: DESIGN_CARS.B99.rear,
  clearance: 0.12,
  approach: 10,
  departure: 10,
}

/** The B85 car for turning: the same car the swept path drives in (DESIGN_CARS), 4.91 × 1.87 m on a 2.80 m wheelbase with an 11.5 m turning circle. */
export const B85: TurningCar = DESIGN_CARS.B85

/** The app's own assumptions, until the council's drawing is in the app or the person measures it. */
const ASSUMED = {
  /** Kerb to boundary (m): the footpath on Wollongong's crossing drawing C30. */
  footpath: 3.5,
  /** A layback like Wollongong's C30: a level 450 mm kerb break, then 1.52 m at 1 in 8. */
  ramp: [
    { length: 0.45, grade: 0 },
    { length: 1.52, grade: 0.125 },
  ],
  /** Splays either side of the crossing at the kerb (m each): Wollongong's C30 widens 3.0 m to 5.6 m. */
  splay: 1.3,
  /** The road rising away from the gutter, for the car's wheels: a typical 3% crossfall. */
  road: 0.03,
  /** The car's side off the kerb as it comes along the road (m). */
  gap: 0.5,
  /** About a lane (m): a turn that needs more swings over the middle of the road. */
  lane: 3.5,
}

/** The numbers the crossing checks use, each with its source: the council's where it has one, AS/NZS 2890.1's otherwise. */
export interface CrossingStandard {
  maxGrade: { max: number; generally: boolean; source: Source }
  footpath: {
    width: number
    fall: number
    maxFall: number | null
    firm: boolean
    steepest: { fall: number; says: string } | null
    note?: string
    ramp: { length: number; grade: number }[]
    assumed: boolean
    source: Source
  }
  transitions: { summit: number; sag: number; length: ((change: number) => number); source: Source }
  width: { boundary: number | null; kerb: number | null; source: Source | null }
  road: number
}

const cite = (c: Council, r: RuleSource): Source => ({ clause: `${c.instruments[r.in].cite} ${r.clause}`, confidence: r.sure, asAt: r.version ?? c.instruments[r.in].version })

/** The crossing standard for a council (or none): its own numbers, then AS/NZS 2890.1's. */
export function crossingStandard(c: Council | null): CrossingStandard {
  const r = c?.crossing
  const fp = r?.footpath
  const tr = r?.transitions
  return {
    maxGrade: r?.maxGrade && c ? { max: r.maxGrade.max, generally: !!r.maxGrade.generally, source: cite(c, r.maxGrade.source) } : { max: AS_MAX_GRADE, generally: false, source: AS('cl 2.6.2') },
    footpath: {
      width: fp?.width ?? ASSUMED.footpath,
      fall: fp?.fall ?? AS_FALL,
      maxFall: fp?.maxFall ?? null,
      firm: !!fp?.firm,
      steepest: fp?.steepest ?? null,
      note: fp?.note,
      ramp: fp?.ramp ?? ASSUMED.ramp,
      assumed: !fp?.ramp,
      source: fp && c ? cite(c, fp.source) : AS('cl 2.6.2 (across the footpath, about 1 in 33)'),
    },
    transitions: {
      summit: tr?.change ?? SUMMIT,
      sag: tr?.change ?? SAG,
      length: tr ? (ch: number) => Math.max(tr.length, transitionLength(ch)) : transitionLength,
      source: tr && c ? cite(c, tr.source) : AS('cl 2.6.2 (changes of grade)'),
    },
    width: r?.width && c ? { boundary: r.width.boundary, kerb: r.width.kerb, source: cite(c, r.width.source) } : { boundary: null, kerb: null, source: null },
    road: ASSUMED.road,
  }
}

/** The crossing's shape for a drive: the footpath the person gave, or the standard's. */
export function shapeOf(std: CrossingStandard, line: DriveLine): CrossingShape {
  const footpath = line.facts.footpath && line.facts.footpath > 0 ? line.facts.footpath : std.footpath.width
  return { footpath, ramp: std.footpath.ramp, fall: std.footpath.fall, road: std.road }
}

// ---------------------------------------------------------------------------
// The kerb's level

export type KerbSource = 'typed' | 'chosen' | 'survey' | 'state'

export interface Kerb {
  rl: number
  from: KerbSource
  /** With `survey`: the survey's level at the boundary it was worked out from. */
  boundary?: number
}

/**
 * The kerb's level where the drive meets the road, in order: the level the person typed; the
 * survey's level at the boundary, down a standard crossing; the state's elevation data at the
 * kerb point (about ±0.9 m), once it's been read. A kerb chosen as the drive's street end level comes
 * second, after a typed one. Null when there's none: the crossing checks then
 * need a fact.
 */
export function kerbLevel(line: DriveLine, shape: CrossingShape): Kerb | null {
  const k = line.facts.kerb
  if (k?.from === 'typed') return { rl: k.rl, from: 'typed' }
  // The kerb picked as the drive's street end level: the crossing uses the same one.
  if (line.chosenKerb !== undefined) return { rl: line.chosenKerb, from: 'chosen' }
  if (line.natural !== null && line.boundary) return { rl: kerbFromBoundary(line.natural, shape), from: 'survey', boundary: line.natural }
  if (k?.from === 'state') return { rl: k.rl, from: 'state' }
  return null
}

/** Where the kerb's level came from, in a sentence. */
export function kerbText(k: Kerb, shape: CrossingShape): string {
  if (k.from === 'typed') return `The kerb level, RL ${k.rl.toFixed(2)}, is the one you typed.`
  if (k.from === 'chosen') return `The kerb level, RL ${k.rl.toFixed(2)}, is the kerb chosen for the drive’s street end, read off the survey’s kerb line.`
  if (k.from === 'state') return `The kerb level, RL ${k.rl.toFixed(2)}, is from the state’s elevation data, about ±0.9 m: type the real one when you have it.`
  return `The kerb level, RL ${k.rl.toFixed(2)}, is worked out from the survey’s level at the boundary (RL ${k.boundary!.toFixed(2)}) down a standard crossing (${pctText(shape.fall)} across the footpath): type the real one to be sure.`
}

// ---------------------------------------------------------------------------
// The drive, worked out

export interface DriveCrossing {
  line: DriveLine
  std: CrossingStandard
  shape: CrossingShape
  kerb: Kerb | null
  /** Garage to gutter, once there's a kerb level and the drive reaches the street. */
  profile: DriveProfile | null
  /** The drive's own grades, garage end to the boundary (or its street end). */
  own: Segment[]
  breaks: GradeBreak[]
  scrape: Scrape | null
}

export function analyseDrive(line: DriveLine, std: CrossingStandard): DriveCrossing {
  const shape = shapeOf(std, line)
  const kerb = line.boundary ? kerbLevel(line, shape) : null
  const profile = kerb ? driveProfile(line.along, kerb.rl, shape) : null
  const own = segmentsOf(profile ? profile.points.filter(p => p.x <= profile.boundary + 1e-6) : simplify(line.along))
  // A sharp change of grade between two of the ground's grid points reads as two, a cell and a sample apart: one change.
  const merge = (line.cell ?? 0) + STEP
  // Without the kerb, the changes of grade on the drive itself and at the garage can still be read.
  const breaks = profile ? gradeBreaks(profile, merge) : gradeBreaks({ points: simplify(line.along), boundary: Infinity, gutter: 0, kerb: 0, boundaryRL: 0, footpathFall: 0 }, merge).filter(b => b.x < (line.along[line.along.length - 1]?.x ?? 0) - 1e-6)
  return { line, std, shape, kerb, profile, own, breaks, scrape: profile ? scrapeAlong(profile, B99, std.road) : null }
}

// ---------------------------------------------------------------------------
// Words

const pctText = (g: number) => `${(Math.abs(g) * 100).toFixed(1).replace(/\.0$/, '')}%`
const oneIn = (g: number) => flatWords(Math.abs(g)) ?? `1 in ${(1 / Math.abs(g)).toFixed(1).replace(/\.0$/, '')}`
/** "1 in 40 (2.5%)": a fall or grade, finer than gradeText for the gentle ones across a footpath. */
export const fallText = (g: number) => (Math.abs(g) < 0.0005 ? 'level (0%)' : `${oneIn(g)} (${pctText(g)})`)
const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const metres = (m: number) => `${m.toFixed(1)} m`

/** Where along the drive a chainage is, in words. */
function whereText(p: DriveProfile | null, x: number, boundary = p?.boundary ?? Infinity): string {
  const near = 0.6
  if (p && x >= p.gutter - near) return 'at the gutter'
  const top = p?.points.find(q => q.mark === 'layback')
  if (top && Math.abs(x - top.x) < near) return 'at the top of the kerb ramp'
  if (Math.abs(x - boundary) < near) return 'at the boundary'
  if (x > boundary) return 'on the footpath'
  if (x < near) return 'at the garage'
  return `${metres(boundary - x)} in from the boundary`
}

const PART: Record<Scrape['part'], string> = { front: 'under the front bumper', rear: 'under the rear bumper', middle: 'between the wheels' }
/** A change of grade in plain words first: a hump (the engineer's summit) or a dip (a sag). */
const KIND: Record<GradeBreak['kind'], string> = { summit: 'hump (summit)', sag: 'dip (sag)' }

const BREAK_AT = (b: GradeBreak, p: DriveProfile | null) =>
  b.mark === 'garage' || b.x < 0.05 ? 'at the garage' : b.mark === 'boundary' ? 'at the boundary' : p ? whereText(p, b.x) : `${metres(b.x)} from the garage`
const BREAK_TEXT = (b: GradeBreak, p: DriveProfile | null) => `${/^(8|11|18)/.test(pctText(b.change)) ? 'an' : 'a'} ${pctText(b.change)} ${KIND[b.kind]} ${BREAK_AT(b, p)}`

// ---------------------------------------------------------------------------
// The checks

const DRIVE_CHECKS = ['drive-grade', 'drive-crossfall', 'drive-footpath', 'drive-transitions', 'drive-scrape', 'drive-turn'] as const
const TITLES: Record<(typeof DRIVE_CHECKS)[number], string> = {
  'drive-grade': 'Driveway grade',
  'drive-crossfall': 'Tilt across the drive (cross-fall)',
  'drive-footpath': 'Footpath crossing',
  'drive-transitions': 'Changes of grade',
  'drive-scrape': 'Scraping underneath',
  'drive-turn': 'Turning in from the street',
}

/** Said when the drive's garage end follows the ground: the step up or down to the floor is the one thing not drawn. */
const FLOOR_NOTE = 'Its garage end follows the ground, so the step to the garage floor isn’t checked: give it the garage’s slab level under Levels.'

/**
 * Across a drive: 1 in 16 is the most the standard allows across a space where cars park (other
 * than along it), the figure commonly restated for a driveway's cross-fall. Not read; the council's
 * driveway drawing decides.
 */
const CROSS_SOURCE = AS('cl 2.4.6 (1 in 16 across where cars park)', 'unverified', 'not read: as commonly restated for a driveway’s cross-fall')
const SCRAPE_SOURCE = AS('Appendix C (ground clearance template)', 'unverified', '120 mm clearance read (foreword); the car’s size and angles not read')
const TURN_SOURCE = AS('cl 2.6.1 and the B85 car (turning circle)', 'secondary', 'turning circle from the 2024 draft’s Appendix A; the car’s 2004 size as commonly quoted')

/** What a tick on a driveway's row is about: where it runs and how wide it is, and its garage door. Moving the drive clears the tick. */
function driveAbout(line: DriveLine): string {
  const r = (v: number) => Math.round(v * 100)
  const p = (v: Vec2 | null) => (v ? `${r(v[0])},${r(v[1])}` : '-')
  const door = line.door ? `${r(line.door.width)},${r(line.door.offset)},${Math.round(line.door.skew)}` : '-'
  return `drive ${p(line.garage)} ${p(line.boundary)} ${r(line.width.min)},${r(line.width.street)} door ${door}`
}

/** Why the crossing can't be checked, as a row: the battle-axe handle, no street side picked, the drive not reaching the street, or no kerb level. */
function cantCheck(line: DriveLine, kerb: Kerb | null): Pick<CheckResult, 'status' | 'value' | 'note' | 'confirmable' | 'about' | 'aboutWhat'> | null {
  if (line.why === 'battle-axe')
    return {
      // Nothing drawn can answer it: the handle isn't in the survey. The person can tick it once they've checked.
      confirmable: true,
      about: driveAbout(line),
      aboutWhat: 'the driveway',
      status: 'unknown',
      value: 'Say where the drive meets the street, at the end of the access handle',
      note: 'On a battle-axe lot the drive meets the street at the end of the handle. Draw the drive down the handle to the street, or if the survey leaves the handle out, type how far past the drive’s end the street is under Design › Driveway, and this is checked there.',
    }
  // The same wait as the setbacks': Checks asks which side in the first row that needs it.
  if (line.why === 'no-street-side') return { status: 'unknown', value: 'Pick the street side', note: NEED_FRONT }
  if (line.why === 'not-to-street')
    return { status: 'incomplete', value: 'Draw the drive out to the street boundary to check this.', note: 'Its centreline doesn’t reach the street side of the block.' }
  if (!kerb)
    return {
      status: 'unknown',
      value: 'Needs the kerb level where the drive meets the road',
      note: 'Type it under Design › Driveway (the gutter’s lowest point, from the survey or the council), or place the block under Site › Map to read it from the state’s elevation data.',
    }
  return null
}

/** The steepest stretch along a drive, as its Driveway grade check judges it. */
export interface GradeVerdict {
  status: CheckStatus
  /** The steepest grade (rise over run, positive). */
  grade: number
  /** Where it is, as ", 18.7 m to 20.0 m in from the boundary" ('' when it is most of the drive). */
  where: string
  /** The first 3 m in from the street, when that reads differently: "; 1 in 9.1 (11%) over the first 3 m inside the boundary". */
  entry: string
}

/**
 * The drive's grade as its Driveway grade check judges it: the steepest of its own grades (pieces
 * under 0.5 m left out unless that's all there is), against the council's limit or the
 * standard's. The Driveway panel's headline says the same (driveHeadline). Null with no grades.
 */
function gradeVerdict(d: DriveCrossing): GradeVerdict | null {
  const { line, std } = d
  const max = std.maxGrade.max
  const long = d.own.filter(s => s.x1 - s.x0 >= 0.5)
  const steep = (long.length ? long : d.own).reduce<Segment | null>((b, s) => (!b || Math.abs(s.grade) > Math.abs(b.grade) ? s : b), null)
  if (!steep) return null
  const end = line.along[line.along.length - 1]?.x ?? 0
  const first = d.own.filter(s => s.x1 > end - 3 + 1e-6).reduce((g, s) => Math.max(g, Math.abs(s.grade)), 0)
  const g = Math.abs(steep.grade)
  const status: CheckStatus = g > max + 1e-6 ? (std.maxGrade.generally ? 'warn' : 'fail') : g > NON_SLIP_GRADE + 1e-6 ? 'warn' : 'pass'
  // Where, unless it's most of the drive; and the first 3 m in from the street when that's different.
  const where = steep.x1 - steep.x0 < 0.8 * end ? `, ${steep.x1 > end - 0.6 ? `the ${(steep.x1 - steep.x0).toFixed(1)} m ${line.boundary ? 'inside the boundary' : 'at the street end'}` : `${metres(end - steep.x1)} to ${metres(end - steep.x0)} in from the ${line.boundary ? 'boundary' : 'street end'}`}` : ''
  const entry = gradeText(first) !== gradeText(g) ? `; ${gradeText(first)} over the first 3 m ${line.boundary ? 'inside the boundary' : 'at the street end'}` : ''
  return { status, grade: g, where, entry }
}

/** The drive end to end as its long section draws it, for the panel's words: the levels at each end, how long it is, and its fall on average. */
export function driveRun(d: DriveCrossing): { garage: number; street: number; length: number; average: number; atBoundary: boolean } | null {
  const a = d.own[0]
  const b = d.own[d.own.length - 1]
  if (!a || b.x1 - a.x0 < 1e-6) return null
  const length = b.x1 - a.x0
  return { garage: a.z0, street: b.z1, length, average: Math.abs(b.z1 - a.z0) / length, atBoundary: !!d.line.boundary }
}

/** The Driveway panel's headline: what its chip says, whether that's a warning, and the line beside it. */
export interface DriveHeadline {
  chip: string
  bad: boolean
  /** "Steepest 1 in 3.6 (28%), 18.7 m to 20.0 m in from the boundary", or "Grade 1 in 10.7 (9%)" when it's all fine. */
  lead: string
  /** The grade it leads with. */
  grade: string
  /** Where that grade is: ", 18.7 m to 20.0 m in from the boundary", or ''. */
  where: string
}

/**
 * One answer for the Driveway panel: its headline agrees with the Driveway grade check under it.
 * Steeper than the limit anywhere, it leads with the steepest grade and where it is, and never
 * says it is OK to drive. `average` is the grade end to end, which leads when nothing is too steep
 * and it's the same all the way; where it isn't, the steepest leads, as on the chart.
 */
export function driveHeadline(d: DriveCrossing, average: number): DriveHeadline {
  const v = gradeVerdict(d)
  const tilted = d.line.crossFall !== null && d.line.crossFall > MAX_CROSS_FALL + 1e-6
  if (v && v.status !== 'pass') {
    const over = v.grade > d.std.maxGrade.max + 1e-6
    return {
      chip: v.status === 'fail' ? 'Too steep for a car' : over ? `Steeper than ${gradeText(d.std.maxGrade.max)}: needs a case` : 'Steep: needs a non-slip finish',
      bad: true,
      lead: 'Steepest',
      grade: gradeText(v.grade),
      where: v.where,
    }
  }
  if (tilted) return { chip: 'Worth checking: tilts over 1 in 16 across', bad: true, lead: 'Grade', grade: gradeText(average), where: '' }
  // The grade alone: whether a car gets in is the checks' answer, below it.
  if (v && gradeText(v.grade) !== gradeText(average)) return { chip: 'Grade OK', bad: false, lead: 'Steepest', grade: gradeText(v.grade), where: v.where }
  return { chip: 'Grade OK', bad: false, lead: 'Grade', grade: gradeText(average), where: '' }
}

/**
 * The crossing checks for one drive. `suffix` tells drives apart when there's more than one. A
 * council's "generally" warns rather than fails, as the other checks do.
 */
export function driveChecks(d: DriveCrossing, suffix = ''): CheckResult[] {
  const { line, std, profile, kerb, shape } = d
  const id = (k: (typeof DRIVE_CHECKS)[number]) => `${k}${suffix ? `:${line.id}` : ''}`
  const title = (k: (typeof DRIVE_CHECKS)[number]) => `${TITLES[k]}${suffix}`
  const out: CheckResult[] = []
  const blocked = cantCheck(line, kerb)
  const kerbNote = kerb ? ` ${kerbText(kerb, shape)}` : ''

  // Grade along the drive, on the property.
  const max = std.maxGrade.max
  const end = line.along[line.along.length - 1]?.x ?? 0
  const v = gradeVerdict(d)
  if (v) {
    const { status, grade: g } = v
    out.push({
      id: id('drive-grade'),
      title: title('drive-grade'),
      status,
      value: `${status === 'fail' ? 'Too steep for a car:' : 'Steepest'} ${gradeText(g)}${v.where}${v.entry}`,
      limit: `Up to ${gradeText(max)}; steeper than 1 in 5 (20%) needs a non-slip finish`,
      note:
        [
          status === 'fail' ? 'Lower the garage, raise the street end or lengthen the drive.' : null,
          status === 'warn' && g > max ? `The council says “generally”, so a steeper drive needs a case.` : null,
          status === 'warn' && g <= max ? 'Steeper than 1 in 5: give it a broom or exposed finish so tyres grip in the wet.' : null,
          'Down the drive’s centreline on the finished ground, garage end to the boundary.',
          line.floor === null ? FLOOR_NOTE : null,
        ]
          .filter(Boolean)
          .join(' '),
      source: std.maxGrade.source,
    })
  }

  // The tilt across the drive: on the drive as built to its levels, or the ground it follows.
  if (line.crossFall !== null) {
    const over = line.crossFall > MAX_CROSS_FALL + 1e-6
    // Built level across, it still measures a few mm: under 0.5% is level.
    const flat = line.crossFall < 0.005 ? 'level' : flatWords(line.crossFall)
    out.push({
      id: id('drive-crossfall'),
      title: title('drive-crossfall'),
      // A warning, not a fail: the 1 in 16 figure is unverified and whoever designs the drive decides.
      status: over ? 'warn' : 'pass',
      value: `${flat ? `${sentence(flat)} across` : `Tilts ${gradeText(line.crossFall)} sideways at most`}${line.built ? ', built to its levels' : ', on the ground it follows'}`,
      limit: `Up to about ${gradeText(MAX_CROSS_FALL)} across the drive; the council’s driveway drawing decides`,
      note: [
        over ? 'More tilt than is comfortable to drive or park on: worth checking with whoever designs the drive.' : null,
        over && !line.built ? 'This drive follows the ground, so it tilts as the ground does: give it a level at the street end or the garage end under Levels, and the cut and fill levels it across.' : null,
        over && line.built ? 'Part of the drive isn’t at its own levels: check the cut and fill round it.' : null,
        'Edge to edge, square to the drive’s direction, on the finished ground. Cross-fall is the engineer’s word for it.',
      ]
        .filter(Boolean)
        .join(' '),
      source: CROSS_SOURCE,
    })
  }

  // The footpath crossing's fall towards the road.
  const fp = std.footpath
  if (blocked || !profile) out.push({ id: id('drive-footpath'), title: title('drive-footpath'), ...blocked!, source: fp.source })
  else {
    const fall = profile.footpathFall
    const r = rampOf(shape)
    const run = shape.footpath - r.length
    const target = profile.kerb + r.rise + fp.fall * run
    const band = fp.maxFall ?? null
    const wrongWay = fall < -0.0005
    // Judged on the level at the boundary, with a little for building it: 20 mm over the most the
    // council allows, or 50 mm either way of the standard's level where it has no band of its own.
    const off = band !== null ? profile.boundaryRL > profile.kerb + r.rise + band * run + 0.02 : Math.abs(profile.boundaryRL - target) > 0.05
    const tooSteep = !!fp.steepest && fall > fp.steepest.fall + 0.0005
    const status: CheckStatus = wrongWay || tooSteep ? 'fail' : off ? (fp.firm ? 'fail' : 'warn') : 'pass'
    const fix = Math.abs(profile.boundaryRL - target) > 0.01 ? ` To meet the standard crossing, the drive wants to be at about RL ${target.toFixed(2)} at the boundary (it’s RL ${profile.boundaryRL.toFixed(2)}).` : ''
    out.push({
      id: id('drive-footpath'),
      title: title('drive-footpath'),
      status,
      value: `${flatWords(Math.abs(fall)) ? `${sentence(fallText(fall))}, falling` : `Falls ${fallText(fall)}`} ${wrongWay ? 'towards the lot' : `to the road over ${run.toFixed(2)} m`}`,
      limit: band !== null ? `Up to ${fallText(band)} towards the road` : `About ${fallText(fp.fall)} towards the road; the council’s crossing drawing decides`,
      note: [
        wrongWay ? 'Water from the street would run into the drive: the footpath has to fall to the kerb.' : null,
        tooSteep ? `Too steep to walk across: ${fp.steepest!.says}.` : null,
        status === 'warn' && fp.note ? fp.note : null,
        status !== 'pass' ? fix.trim() : null,
        `Across ${shape.footpath.toFixed(1)} m of footpath, from the boundary to the top of the kerb ramp (the layback: ${r.length.toFixed(2)} m, ${mmText(Math.abs(r.rise))} up from the gutter${fp.assumed ? ', a typical one' : ''}).${kerbNote}`,
      ]
        .filter(Boolean)
        .join(' '),
      source: fp.source,
    })
  }

  // Changes of grade: at the garage, along the drive and where it meets the footpath.
  const tr = std.transitions
  const limit = (b: GradeBreak) => (b.kind === 'summit' ? tr.summit : tr.sag)
  const need = d.breaks.filter(b => b.change > limit(b) + 1e-6)
  // Room for each transition: half each side of the change, all of it on the drive side at the
  // garage. A change the ground's grid spread over a cell already has that much of it.
  const segs = profile ? segmentsOf(profile.points) : segmentsOf(simplify(line.along))
  const claims = segs.map(() => 0)
  for (const b of need) {
    const t = tr.length(b.change)
    const from = b.span?.from ?? b.x
    const to = b.span?.to ?? b.x
    const i = segs.findIndex(s => Math.abs(s.x0 - from) < 1e-6)
    const j = segs.findIndex(s => Math.abs(s.x0 - to) < 1e-6)
    if (i < 0 || j < 0) continue
    if (from < 1e-6) claims[j] += Math.max(0, t - to)
    else {
      claims[j] += Math.max(0, t / 2 - (to - b.x))
      if (i > 0) claims[i - 1] += Math.max(0, t / 2 - (b.x - from))
    }
  }
  const short = segs.map((s, i) => ({ s, need: claims[i] })).filter(c => c.need > c.s.x1 - c.s.x0 + 0.05)
  const biggest = d.breaks.reduce<GradeBreak | null>((b, x) => (!b || x.change > b.change ? x : b), null)
  const trLimit = `Over ${pctText(tr.summit)} at a hump (summit) or ${pctText(tr.sag)} at a dip (sag) needs easing over about 2 m (a transition; 3 m for over 18%)`
  if (blocked && !need.length) out.push({ id: id('drive-transitions'), title: title('drive-transitions'), ...blocked, source: tr.source })
  else {
    const status: CheckStatus = short.length ? 'fail' : need.length ? 'warn' : blocked ? blocked.status : 'pass'
    out.push({
      id: id('drive-transitions'),
      title: title('drive-transitions'),
      status,
      value: need.length
        ? `Too sharp, needs easing (${need.length > 1 ? 'transitions' : 'a transition'}): ${need.map(b => BREAK_TEXT(b, profile)).join(', ')}`
        : blocked
          ? blocked.value
          : biggest
            ? `Biggest change ${BREAK_TEXT(biggest, profile)}`
            : 'One even grade, no humps or dips',
      limit: trLimit,
      note: [
        short.length
          ? `No room to ease ${need.length > 1 ? 'them' : 'it'}: the stretch ${whereText(profile, (short[0].s.x0 + short[0].s.x1) / 2, profile?.boundary ?? end + 100)} is ${(short[0].s.x1 - short[0].s.x0).toFixed(1)} m long and its transitions need ${short[0].need.toFixed(1)} m. Lengthen the drive or bring its levels closer.`
          : null,
        need.length && !short.length ? 'The app draws the drive as straight grades meeting at sharp changes: ease each one with a transition (a short stretch at an in-between grade, or a curve).' : null,
        blocked && need.length ? blocked.note : null,
        line.floor === null ? FLOOR_NOTE : 'From the garage floor (level) to where the drive meets the footpath; the kerb ramp (layback) and gutter are the council’s standard.',
      ]
        .filter(Boolean)
        .join(' '),
      source: tr.source,
    })
  }

  // Scraping: the B99 template (a large car) along the long section.
  if (blocked || !d.scrape || !profile) out.push({ id: id('drive-scrape'), title: title('drive-scrape'), ...blocked!, source: SCRAPE_SOURCE })
  else {
    const s = d.scrape
    const where = whereText(profile, s.x)
    const hits = s.clearance < -0.0005
    const fixAt = need.find(b => Math.abs(b.x - s.x) < 2.5)
    out.push({
      id: id('drive-scrape'),
      title: title('drive-scrape'),
      status: hits ? 'fail' : 'pass',
      value: hits ? `A car’s underside would scrape by ${mmText(Math.abs(s.clearance))} ${where} (${PART[s.part]})` : `A car clears by ${mmText(Math.abs(s.clearance))}; tightest ${where}`,
      limit: `A large car that rides ${mmText(B99.clearance)} off the ground must not scrape, driving in or reversing in`,
      note: [
        hits && fixAt ? `The change of grade there needs easing with a transition (see Changes of grade), which is what fixes it.` : null,
        hits && !fixAt ? 'Ease the change of grade there, or ask the designer to run the council’s template.' : null,
        `The large car is the standard’s B99 car, sized to cover nearly every car on the road: wheelbase ${B99.wheelbase.toFixed(2)} m, overhangs ${B99.front.toFixed(2)} and ${B99.rear.toFixed(2)} m.`,
        `Its outline (the ground clearance template) is run along the long section in 50 mm steps, from the garage floor across the footpath and down the kerb ramp (layback) to the road (rising ${pctText(std.road)} from the gutter). Past the wheels the template’s underside rises at ${B99.approach}° to the bumpers, lower than most cars; the standard’s own angles aren’t read yet.${kerbNote}`,
      ]
        .filter(Boolean)
        .join(' '),
      source: SCRAPE_SOURCE,
    })
  }

  out.push(turnCheck(d, id('drive-turn'), title('drive-turn')))
  return out
}

/** Turning in from the road and into the garage: what a simple check can say, and never a pass. */
function turnCheck(d: DriveCrossing, id: string, title: string): CheckResult {
  const { line, std, shape } = d
  if (line.why) {
    const b = cantCheck(line, d.kerb ?? { rl: 0, from: 'typed' })!
    return { id, title, ...b, source: TURN_SOURCE }
  }
  const drive = line.width.street
  const atBoundary = std.width.boundary !== null ? Math.min(std.width.boundary, drive) : drive
  const atKerb = std.width.kerb ?? atBoundary + 2 * ASSUMED.splay
  const t: TurnIn = turnIn(B85, { kerbHalf: atKerb / 2, boundaryHalf: atBoundary / 2, footpath: shape.footpath }, ASSUMED.gap)
  const fails: string[] = []
  const checks: string[] = []
  if (!t.fits) fails.push(`an ordinary car (${B85.width.toFixed(2)} m wide) can’t turn in at full lock and stay on the crossing: it’s ${atKerb.toFixed(1)} m wide at the kerb and ${atBoundary.toFixed(1)} m at the boundary`)
  else checks.push(`Turning in at full lock from the near side of the road, its inner rear wheel passes ${t.inner.toFixed(2)} m from the drive’s centreline at the kerb (the crossing is ${atKerb.toFixed(1)} m wide there), and it starts with its far side ${t.road.toFixed(1)} m out from the kerb${t.road > ASSUMED.lane ? ', more than a lane, so it swings over the middle of the road' : ''}.`)
  if (t.corner !== null) checks.push(`Its front corner swings ${t.corner.toFixed(1)} m out from the centreline as it crosses the boundary: keep fences, walls and letterboxes clear there.`)
  if (line.width.min < MIN_WIDTH - 0.005) checks.push(`The drive is ${line.width.min.toFixed(2)} m at its narrowest, under the ${MIN_WIDTH.toFixed(1)} m a driveway needs.`)
  const door = line.door
  if (!door) checks.push('No garage door found at the drive’s garage end, so getting into the garage isn’t checked.')
  else {
    if (door.width < B85.width + 0.3) fails.push(`the garage door is ${door.width.toFixed(2)} m wide, too narrow for a ${B85.width.toFixed(2)} m car`)
    else if (door.width < MIN_DOOR) checks.push(`The garage door is ${door.width.toFixed(2)} m wide, under the ${MIN_DOOR.toFixed(1)} m a single garage wants.`)
    if (door.skew > 20) checks.push(`The garage door is turned ${Math.round(door.skew)}° to the drive, so the car turns again to get in: that turn isn’t checked.`)
    else if (door.offset > Math.max(0, (door.width - B85.width) / 2)) checks.push(`The garage door’s middle is ${door.offset.toFixed(2)} m off the drive’s centreline, so the car has to angle in.`)
    else checks.push(`The garage door (${door.width.toFixed(2)} m) is square to the drive.`)
  }
  const status: CheckStatus = fails.length ? 'fail' : 'warn'
  return {
    id,
    title,
    status,
    // A simple check can't pass the turn in: once it finds nothing wrong, the person checks it and ticks it.
    ...(status === 'warn' ? { confirmable: true, about: driveAbout(line), aboutWhat: 'the driveway' } : {}),
    value: fails.length ? `${fails[0][0].toUpperCase()}${fails[0].slice(1)}` : 'Check with the designer',
    limit: `An ordinary car (${B85.length.toFixed(2)} × ${B85.width.toFixed(2)} m) can turn in from the road and into the garage; driveways at least ${MIN_WIDTH.toFixed(1)} m wide`,
    note: [
      ...fails.slice(1).map(f => `Also, ${f}.`),
      ...checks,
      `The ordinary car is the standard’s B85 car, sized to cover 85 in 100 cars on the road, with an ${B85.circle} m turning circle.`,
      `Not checked here: the far side of the road, parked cars, and poles or street trees by the crossing; down the drive and into the garage is the swept path row.${std.width.kerb === null ? ' The crossing’s width at the kerb is taken as a typical one; the council’s drawing has the real one.' : ''}`,
    ].join(' '),
    source: std.width.source ? { ...TURN_SOURCE, clause: `${TURN_SOURCE.clause}; ${std.width.source.clause}` } : TURN_SOURCE,
  }
}

/** Placeholder rows for a plan with no driveway: waitForDesign turns them into "Not drawn yet". */
function noDriveChecks(std: CrossingStandard): CheckResult[] {
  const src: Record<(typeof DRIVE_CHECKS)[number], Source> = {
    'drive-grade': std.maxGrade.source,
    'drive-crossfall': CROSS_SOURCE,
    'drive-footpath': std.footpath.source,
    'drive-transitions': std.transitions.source,
    'drive-scrape': SCRAPE_SOURCE,
    'drive-turn': TURN_SOURCE,
  }
  return DRIVE_CHECKS.map(k => ({ id: k, title: TITLES[k], status: 'pass' as const, source: src[k] }))
}

/** Every drive's crossing checks, against a council's numbers (or AS/NZS 2890.1's alone). */
export function crossingChecks(lines: DriveLine[], council: Council | null): CheckResult[] {
  const std = crossingStandard(council)
  if (!lines.length) return noDriveChecks(std)
  return lines.flatMap((l, i) => driveChecks(analyseDrive(l, std), lines.length > 1 ? ` · ${l.name || `Driveway ${i + 1}`}` : ''))
}

/** Whether a check is one of the driveway checks: the crossing's, or the swept path's (./swept.ts). */
export const isDriveCheck = (id: string) => [...DRIVE_CHECKS, ...SWEPT_CHECKS].some(k => id === k || id.startsWith(`${k}:`))
