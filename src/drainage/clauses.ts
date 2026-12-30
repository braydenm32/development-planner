// The picked council's stormwater clauses, for this design: what each asks in plain words, what the
// drawing says about it, and what is left for the owner to do or ask. Review › Stormwater lists them
// and the DA pack prints them. The numbers and clauses are the council's table's
// (src/checks/councils); a council without them gets none, so nobody reads another council's rules
// as their own.
//
// No clause is ever shown as passed: every one turns on something the drawing doesn't hold (the
// gutter's level, the flow, the paths not drawn, the title), so there is no such status to give.

import { activeCouncil, checkSettingsOf, type Council } from '../checks/councils'
import type { RuleSource } from '../checks/councils/types'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { bearingName, type Terrain } from '../lib/terrain'
import type { PlanningFacts } from '../map/planning'
import { driveDesign, driveEndPoints, driveGround, type DriveGround } from '../plan/driveway'
import { coveredArea } from '../plan/hardGround'
import { areaKind, fromSite, type Plan } from '../plan/model'
import { roofGeometry } from '../plan/roof'
import type { SiteFeature } from '../site/model'
import type { SiteWarning } from '../site/warnings'
import { stormwaterOf } from './model'
import { fallReport, roofCatchments, streetEdgeOf, type Confidence, type FallReport } from './stormwater'

/** What a clause asks of the owner. There is no "met": see above. */
export type ClauseStatus = 'do' | 'confirm' | 'fact' | 'draw' | 'unchecked' | 'na'

export const CLAUSE_WORD: Record<ClauseStatus, string> = {
  do: 'To do',
  confirm: 'Confirm',
  fact: 'Add a fact',
  draw: 'Not drawn yet',
  unchecked: 'Not checked',
  na: 'Doesn’t apply',
}

export interface ClauseSource {
  /** "Wollongong DCP E14 9.3.4(a)" */
  clause: string
  version: string
  url: string
  confidence: Confidence
}

export interface StormClause {
  id: string
  title: string
  status: ClauseStatus
  /** What the council asks, in plain words. */
  asks: string
  /** What the drawing says about it. */
  here: string
  /** What the owner has to do or ask. */
  todo?: string
  sources: ClauseSource[]
}

/** A driveway's ends, and which way it runs down. */
export interface DriveFall {
  name: string
  street: number
  garage: number
}

export interface StormFacts {
  plan: Plan
  report: FallReport
  /** Roofs, driveways, paving, pools and the like drawn, seen from above with overlaps counted once (m²). */
  hard: number
  drives: DriveFall[]
  /** The block's average slope (%). */
  slope: number
  planning: PlanningFacts | null
  features: SiteFeature[]
  warnings: SiteWarning[]
}

/**
 * The hard surface drawn: roofs with their eaves, driveways and slabs, and the pools, alfresco roofs,
 * tanks, hard paths and steps on the block (src/plan/hardGround.ts), overlaps counted once (m²).
 */
export function hardSurface(plan: Plan, survey: Pick<Survey, 'boundary' | 'origin'>): number {
  const rings: Vec2[][] = []
  for (const r of plan.roofs) {
    const g = roofGeometry(r)
    if (!g.error && g.outline.length >= 3) rings.push(g.outline)
  }
  for (const a of plan.areas) if (['driveway', 'slab'].includes(areaKind(a)) && a.pts.length >= 3) rings.push(a.pts)
  return coveredArea(plan, rings, survey.boundary.map(p => fromSite(p, plan.placement, survey.origin)))
}

/** Each driveway's level at the garage and at the street: its own levels, else the ground it follows. */
function driveFalls(plan: Plan, survey: Survey, ground: DriveGround): DriveFall[] {
  return plan.areas
    .filter(a => areaKind(a) === 'driveway')
    .flatMap(a => {
      const ends = driveEndPoints(plan, a, survey.origin, survey.boundary)
      if (!ends) return []
      const d = driveDesign(plan, a, ends, ground)
      return [{ name: a.name?.trim() || 'Driveway', street: d?.street ?? ground.follow(ends.street), garage: d?.garage ?? ground.follow(ends.garage) }]
    })
}

export interface StormInput {
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Parameters<typeof driveGround>[0]
  planning: PlanningFacts | null
  features: SiteFeature[]
  warnings: SiteWarning[]
}

export function stormFacts(i: StormInput): StormFacts {
  return {
    plan: i.plan,
    report: fallReport(i.plan, i.survey, i.terrain, streetEdgeOf(i.plan, i.survey)),
    hard: hardSurface(i.plan, i.survey),
    drives: driveFalls(i.plan, i.survey, driveGround(i.earth, i.terrain.grid)),
    slope: i.terrain.stats.meanSlopePct,
    planning: i.planning,
    features: i.features,
    warnings: i.warnings,
  }
}

/** The council picked for this plan, when its stormwater rules are in the app; else null. */
function stormCouncil(plan: Pick<Plan, 'checks'>): Council | null {
  const c = activeCouncil(checkSettingsOf(plan.checks))
  return c?.stormwater ? c : null
}

/** Levels nearer than this (m) count as level. */
const LEVEL = 0.02
/** An easement that may be for drainage: said to be, or with no purpose given. */
const mayDrain = (f: SiteFeature) => !f.purpose || /drain|storm/i.test(f.purpose)
const whole = (n: number) => Math.round(n).toLocaleString('en-AU')
const mm = (m: number) => `${Math.round(m * 1000)} mm`

/** Every stormwater clause for this design, in the order an owner meets them. Empty unless the picked council's rules are in the app. */
export function stormClauses(f: StormFacts): StormClause[] {
  const c = stormCouncil(f.plan)
  if (!c?.stormwater) return []
  const s = c.stormwater
  const cite = (r: RuleSource): ClauseSource => {
    const i = c.instruments[r.in]
    // A web page has no clause: it goes by its own name.
    return { clause: r.sure === 'read' ? `${i.cite} ${r.clause}` : `${i.cite}, ${r.clause}`, version: i.version, url: i.url, confidence: r.sure }
  }
  const { report, planning } = f
  const away = report.verdict === 'away'
  const street = report.verdict === 'street'
  const out: StormClause[] = []

  // ---- On-site detention ----
  const zones = planning && !planning.failed.includes('zone') ? planning.zones.map(z => z.code) : []
  const zoneOut = zones.length > 0 && zones.every(z => s.detention.zones.includes(z))
  const over = f.hard >= s.detention.under
  const cover = `The roofs and hard surfaces drawn (driveway, paving, hard paths and steps, any pool or tank) cover about ${whole(f.hard)} m² (overlaps counted once)`
  const likely = over && !zoneOut
  // Without a roof the total is short by most of the house, so a small one says nothing yet.
  const short = !over && !roofCatchments(f.plan).length
  out.push({
    id: 'detention',
    title: 'On-site detention',
    status: short ? 'draw' : likely ? 'do' : 'confirm',
    asks: `A new house needs on-site detention (a tank or basin that holds storm water back and lets it out slowly). It isn’t needed when the work adds less than ${s.detention.under} m² of hard surface, which each lot can use once, or when another exemption fits: land inside the 5 year flood extent, some rural and conservation zones, or the lower parts of a catchment that council maps (Appendix A1).`,
    here:
      short
        ? 'No roof is drawn yet, so the hard surface can’t be added up.'
        : zoneOut
          ? `The NSW planning map has this lot in ${[...new Set(zones)].join(' and ')}, a zone the chapter leaves out (${s.detention.zonesNote}), so it may not be needed.`
          : over
            ? `${cover}, so council will usually ask for it.`
            : `${cover}, under ${s.detention.under} m² so far. Paths and paving not drawn yet count too.`,
    todo: likely
      ? 'Have a civil engineer size it. Hard surface there now that you are taking out may come off the total. If you think an exemption fits, ask council and put the reason in writing with the DA.'
      : 'Ask council to confirm. A DA without detention needs a written reason.',
    sources: [cite(s.detention.source), cite(s.detention.page)],
  })
  if (likely)
    out.push({
      id: 'detention-design',
      title: 'What the detention has to do',
      status: 'unchecked',
      asks: 'Water must leave the site no faster than it did before the house was built. The rate and the storage are worked out by formula for the 5 and 100 year storms, from council’s rainfall charts. The system also goes on the title, so later owners keep it.',
      here: 'The app doesn’t size it: no rate or volume is worked out here.',
      todo: 'Your engineer’s early figures go in with the DA. A rainwater tank usually can’t be counted as detention.',
      sources: [cite(s.detention.design), cite(s.da), cite(s.detention.page)],
    })

  // ---- Where the water goes ----
  const kerbRule = `Up to ${s.kerb.flow} litres a second can go to the street gutter by gravity, through ${s.kerb.pipe} mm pipes, at most ${s.kerb.each} at each end of the site. More than that goes by one pipe straight into council’s own drain. Charged lines (pipes that stay full and push the water up) aren’t allowed.`
  const easementRule = `Where a site falls away from the road, the water needs an easement through a downhill or next-door property, at least ${s.easement.width} m wide with a pipe of at least ${s.easement.pipe} mm. Pumps aren’t allowed for roof or ground water, and neither are charged lines.`
  if (away)
    out.push({
      id: 'discharge',
      title: 'Getting roof water off the block',
      status: 'do',
      asks: easementRule,
      here: 'The block falls away from the street, so this applies.',
      todo: 'Talk to the downhill neighbour first: the DA needs their written agreement to the easement.',
      sources: [cite(s.easement.source), cite(s.noPump), cite(s.kerb.source), cite(s.da)],
    })
  else
    out.push({
      id: 'discharge',
      title: 'Roof water to the street',
      status: street ? 'confirm' : report.verdict === 'no-street' ? 'fact' : 'draw',
      asks: street ? kerbRule : `${kerbRule} ${easementRule}`,
      here: street
        ? `The ground falls ${report.fall!.toFixed(2)} m from the house to the ${report.street!.name} boundary, so the street is downhill. The flow in litres a second isn’t worked out here.`
        : report.verdict === 'no-street'
          ? 'The street side isn’t picked yet, so which of these applies isn’t known. Pick it under Fall of the block.'
          : 'No walls are drawn yet, so where the water leaves the house isn’t known.',
      todo: 'Ask your engineer for the flow, and which of council’s drains it would go to if it is too much for the gutter.',
      sources: street ? [cite(s.kerb.source)] : [cite(s.kerb.source), cite(s.easement.source), cite(s.noPump)],
    })
  if (street)
    out.push({
      id: 'pipe-fall',
      title: 'Fall of the pipe',
      status: 'unchecked',
      asks: 'The steepest and flattest a pipe can be laid come from the Australian Standards or the pipe’s maker. The chapter gives no number of its own.',
      here: `${report.fall! > 0.005 && report.run! > 0.05 ? `The ground falls about 1 in ${whole(report.run! / report.fall!)} from the house to the street boundary. ` : ''}The gutter’s level and the pipe’s depth aren’t known here, so the app can’t say the pipe will have enough fall.`,
      todo: 'Have the gutter level surveyed where the pipe will come out, and ask your engineer or plumber for the pipe’s fall.',
      sources: [cite(s.pipeFall.source)],
    })
  if (away) {
    const a = s.absorption
    const tank = stormwaterOf(f.plan).tankLitres
    out.push({
      id: 'absorption',
      title: 'Soaking it away on the block',
      status: 'confirm',
      asks: `Only for a single house whose water can’t get to the street or a shared drain. The trench stays at least ${a.boundary} m from boundaries, ${a.building} m from buildings and ${a.paving} m from paving that cars use, with nothing built over it. Steep, slow-draining or unstable ground needs an engineer’s advice first; council’s guide says that means slopes over ${a.slope}%. It also puts a ${whole(a.tank)} L rainwater tank ahead of the trench.`,
      here: `The block’s average slope is ${f.slope.toFixed(0)}%, ${f.slope > a.slope ? `over council’s ${a.slope}%` : `not over council’s ${a.slope}%, but the ground where the trench would go may differ`}. How fast the soil drains isn’t known. ${tank > 0 ? `The tank planned holds ${whole(tank)} L.` : 'No tank size is set.'}`,
      todo: 'Only look at this if an easement can’t be had. Ask for a soil test, and send the trench’s calculations with the DA.',
      sources: [cite(a.source), cite(a.guide)],
    })
  }
  if (street)
    out.push({
      id: 'footpath',
      title: 'Pipes across the footpath',
      status: 'do',
      asks: `Drainage work in the footpath or road needs a council permit and inspections, and has to meet section 138 of the Roads Act. A pipe across the footpath to council’s own drain is at least ${s.footpath.pipe} mm.`,
      here: 'The water heads for the street, so the pipe crosses the footpath.',
      todo: 'Get the permit before anyone digs outside the boundary.',
      sources: [cite(s.footpath.source)],
    })
  const down = f.drives.filter(d => d.garage - d.street > LEVEL)
  const rls = (d: DriveFall) => `${f.drives.length > 1 ? `${d.name}: ` : ''}RL ${d.garage.toFixed(2)} at the garage, RL ${d.street.toFixed(2)} at the street end`
  out.push({
    id: 'box-drain',
    title: 'Drain across the driveway',
    status: !f.drives.length ? 'draw' : down.length ? 'do' : 'confirm',
    asks: `Driveways and paving that fall towards the footpath need a grated box drain across their full width at the boundary, at least ${s.boxDrain.width} mm wide and ${s.boxDrain.depth} mm deep.`,
    here: !f.drives.length
      ? 'No driveway is drawn yet.'
      : down.length
        ? `The driveway falls from the garage to its street end (${down.map(rls).join('; ')}).`
        : `The driveway doesn’t fall to its street end as drawn (${f.drives.map(rls).join('; ')}). Paths and other paving aren’t checked.`,
    todo: down.length ? 'Show the drain on the plans.' : 'Show the drain on the plans if any paving falls to the footpath.',
    sources: [cite(s.boxDrain.source)],
  })

  // ---- The neighbours, the drains already there, and floors ----
  const uphill = f.slope >= 1 ? bearingName((report.fallBearing + 180) % 360) : null
  out.push({
    id: 'neighbours',
    title: 'Water from next door',
    status: 'unchecked',
    asks: 'Water that flows over the ground from other properties can’t be blocked, or turned to the street, the back or any way it wouldn’t go by itself. All the land that drains onto yours counts.',
    here: `${uphill ? `The block is higher to the ${uphill}, so look there first. ` : ''}What flows onto the block, and whether the walls, cut and fill get in its way, isn’t worked out.`,
    todo: 'Show the uphill land that drains onto yours on the DA’s stormwater plan.',
    sources: [cite(s.neighbours), cite(s.da)],
  })
  const easements = f.features.filter(x => x.type === 'easement' && mayDrain(x))
  const pipes = f.features.filter(x => x.type === 'service' && x.service === 'stormwater')
  const onEasement = f.warnings.filter(w => w.kind === 'easement' && easements.some(e => e.id === w.feature))
  out.push({
    id: 'drains',
    title: 'Drains and easements',
    status: onEasement.length || easements.length || pipes.length ? 'confirm' : 'unchecked',
    asks: 'No part of a building can reach into a drainage easement, footings, eaves and gutters included, unless council agrees. Building over council’s own stormwater easement is generally not allowed. Footings also stay out of the ground that carries load onto the pipe.',
    here: onEasement.length
      ? `Drawn on one now: ${onEasement.map(w => `${w.text} (${w.overlap >= 10 ? w.overlap.toFixed(0) : w.overlap.toFixed(1)} m²)`).join('; ')}.`
      : easements.length || pipes.length
        ? `${easements.length ? 'An easement is drawn, and no walls or paving drawn are over it' : 'A stormwater pipe is drawn'}. Eaves, and how close the footings can come to the pipe, aren’t checked.`
        : 'No drainage easement or stormwater pipe is drawn. That doesn’t mean there is none.',
    todo: onEasement.length ? 'Move it clear, or ask council before going further.' : 'Check the title for easements, and ask council where its drains run (it charges for the diagrams).',
    sources: [cite(s.drains)],
  })
  const flooded = planning?.flood ?? []
  const floodRead = !!planning && !planning.failed.includes('flood')
  out.push({
    id: 'floors',
    title: 'Floor levels and flooding',
    status: 'unchecked',
    asks: `Living area floors sit at least ${mm(s.floors.habitable)}, and garage floors ${mm(s.floors.garage)}, above the 100 year storm’s water level. On a floodplain, living area floors may need to be at least ${mm(s.floors.floodplain)} above the 100 year flood.`,
    here: flooded.length
      ? `The NSW planning map marks this lot for flooding (${flooded.map(h => h.name).join(', ')}). The water level itself isn’t known here.`
      : floodRead
        ? 'The NSW planning map has no flood marking on this lot, but council keeps its own flood records. The water level isn’t known here.'
        : 'The 100 year water level isn’t known here.',
    todo: 'Ask council for its flood level information for the lot.',
    sources: [cite(s.floors.source)],
  })

  // ---- Who designs it, and what goes in ----
  out.push({
    id: 'engineer',
    title: 'Who designs it',
    status: likely ? 'do' : 'confirm',
    asks: `A civil engineer designs the drainage, unless it carries ${s.kerb.flow} litres a second or less in the 100 year storm and no detention is needed.`,
    here: likely ? 'Detention is likely here, so plan on an engineer.' : 'The flow isn’t worked out here, so ask.',
    sources: [cite(s.engineer)],
  })
  out.push({
    id: 'da',
    title: 'What the DA has to show',
    status: 'do',
    asks: `A stormwater layout at 1:100 that fits the landscape plan, where the water leaves the site, any uphill land that drains onto it, a survey, a 1:100 plan of floor, ground and paving levels, and the cut and fill plans.${likely ? ' With detention: where the storage goes, its outlet levels, early storage and release figures, and any part of the site that can’t drain to it.' : ''}${away ? ' And the downhill owners’ written agreement to an easement.' : ''}`,
    here: 'The app’s stormwater concept is a start for whoever draws these. It isn’t the 1:100 layout.',
    todo: 'Give your engineer or designer the DA pack (Share › DA pack).',
    sources: [cite(s.da)],
  })
  out.push({
    id: 'wsud',
    title: 'Water sensitive urban design',
    status: 'na',
    asks: `Chapter E15’s water controls are for bigger projects, such as ${s.wsud.from} or more lots or homes. One house isn’t on its list. Its soil erosion controls say they cover any work that disturbs the ground.`,
    here: 'BASIX sets the rainwater tank for a house, not this chapter.',
    todo: 'Take the tank size from the BASIX certificate. Erosion and sediment control is under Review › Checks.',
    sources: [cite(s.wsud.source)],
  })
  return out
}

/** How many of each, in words: "5 to do · 3 to confirm · 4 not checked". */
export function clauseCounts(list: StormClause[]): string {
  const n = (s: ClauseStatus) => list.filter(c => c.status === s).length
  const words: [number, string][] = [
    [n('do'), 'to do'],
    [n('confirm'), 'to confirm'],
    [n('fact'), n('fact') > 1 ? 'facts to add' : 'fact to add'],
    [n('draw'), 'not drawn yet'],
    [n('unchecked'), 'not checked'],
  ]
  return words
    .filter(([k]) => k > 0)
    .map(([k, w]) => `${k} ${w}`)
    .join(' · ')
}
