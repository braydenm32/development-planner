// The siting report for a builder's plan: one A3 page with the block and the house as placed
// (the plan set's own site plan, src/share/plans.ts), and beside it what a builder or a
// certifier asks first: the setbacks, the cut and fill, the wall heights, the checks that pass
// and fail, the driveway's grade, and where the plan came from as the person typed it. With the
// app's usual caveat. Worked out here as plain facts first (sitingFacts), so the tests read them
// without a PDF.

import { CAVEAT_LINE } from '../legal/caveat'
import { driveVerdict, gradeText } from '../lib/drape'
import type { Vec2 } from '../lib/geom'
import { boundaryClearances, signedClearance } from '../plan/placement'
import { driveDesign, driveEndPoints, driveGround, gradeOf } from '../plan/driveway'
import { areaKind, floorRL, houseWalls, sortedLevels, toSite, type Plan } from '../plan/model'
import { RETAINING_FREEBOARD, retainingProfiles } from '../plan/retaining'
import type { CheckResult } from '../checks/types'
import { houseOnSite } from '../share/siteHouse'
import { northAngle, drawNorthArrow, drawScaleBar, planSheets, type PlanSetInput, type SheetFrame } from '../share/plans'
import { PdfDocument, wrapText, type RGB } from '../share/pdfWriter'
import { metres } from '../shell/format'

export interface FitInfo {
  /** The plan's name as the person typed it: "Acacia". */
  name: string
  /** Where it came from, as typed: "Builder’s website, drawing 2 of 10". */
  source: string
  /** The scale it was read at, in one line. */
  scale: string
  /** The outline's area on the ground (m²). */
  area: number
}

export interface SitingFacts {
  setbacks: { side: string; metres: number }[]
  earth: { cut: number; fill: number; maxCut: number; maxFill: number } | null
  walls: string[]
  drive: string[]
  checks: { pass: number; fail: number; warn: number; failing: string[]; warning: string[] }
}

/** The facts the report prints, from the plan as placed now. */
export function sitingFacts(input: PlanSetInput, checks: CheckResult[], earth: { cut: number; fill: number; maxCut: number; maxFill: number } | null): SitingFacts {
  const { plan, survey } = input
  const house = houseOnSite(plan)
  const setbacks = boundaryClearances(house.rings, plan.placement, survey).map(c => ({ side: c.name, metres: signedClearance(c) }))
  const walls = wallHeights(plan, survey.origin, input)
  const drive = driveRows(input)
  const by = (s: string) => checks.filter(c => c.status === s)
  // Some limits are a figure ("0.9 m"), others the rule in words.
  const limit = (l: string) => (/^\d/.test(l) ? `allowed ${l}` : `rule: ${/^[A-Z][a-z ]/.test(l) ? l[0].toLowerCase() + l.slice(1) : l}`)
  const line = (c: CheckResult) => `${c.title}${c.value ? `: ${c.value}` : ''}${c.limit ? ` (${limit(c.limit)})` : ''}`
  return {
    setbacks,
    earth,
    walls,
    drive,
    checks: { pass: by('pass').length, fail: by('fail').length, warn: by('warn').length, failing: by('fail').map(line), warning: by('warn').map(line) },
  }
}

/** The house's outside walls: floor to ceiling, and how high they stand over the natural ground at their highest; the retaining walls. */
function wallHeights(plan: Plan, origin: Vec2, input: PlanSetInput): string[] {
  const out: string[] = []
  const natural = input.terrain?.grid
  for (const l of sortedLevels(plan)) {
    const ws = houseWalls(plan.walls).filter(w => w.level === l.id && w.kind === 'external')
    if (!ws.length) continue
    const plate = floorRL(plan, l.id) + l.height
    let high = -Infinity
    if (natural) {
      for (const w of ws)
        for (const p of [w.a, w.b]) {
          const s = toSite(p, plan.placement, origin)
          const z = natural.sample(s[0], s[1])
          if (Number.isFinite(z)) high = Math.max(high, plate - z)
        }
    }
    out.push(`${l.name}: ${metres(l.height)} floor to ceiling${Number.isFinite(high) ? `, up to ${metres(high)} above natural ground at the top of the wall` : ''}`)
  }
  const ground = input.ground ?? natural
  const profiles = ground ? retainingProfiles(plan, origin, ground) : []
  if (profiles.length) {
    const tallest = Math.max(...profiles.map(p => p.maxHeight))
    out.push(`Retaining walls: ${profiles.length}, the tallest holding back ${metres(tallest)} (wall ${metres(tallest + RETAINING_FREEBOARD)} high)`)
  } else out.push('Retaining walls: none drawn')
  return out
}

/** The driveway's grade as the plan set prints it; or that there isn't one. */
function driveRows(input: PlanSetInput): string[] {
  const { plan, survey } = input
  const drives = plan.areas.filter(a => areaKind(a) === 'driveway')
  if (!drives.length) return ['No driveway drawn yet (Design › Driveway).']
  const rows: string[] = []
  for (const a of drives) {
    const name = drives.length > 1 ? `${a.name}: ` : ''
    const ends = input.ground ? driveEndPoints(plan, a, survey.origin, survey.boundary) : null
    const drive = input.drive ?? (input.ground ? driveGround(null, input.ground) : null)
    const design = ends && drive ? driveDesign(plan, a, ends, drive) : null
    if (design) {
      rows.push(`${name}${gradeText(design.grade.average)} street to garage${design.tooSteep ? `, ${driveVerdict(design.grade).toLowerCase()}` : ''}`)
      continue
    }
    const g = input.ground && ends ? gradeOf(input.ground, ends) : null
    rows.push(g ? `${name}${gradeText(g.average)} on average, steepest ${gradeText(g.steepest)}` : `${name}its grade can’t be measured on this ground`)
  }
  return rows
}

const INK: RGB = [0.13, 0.15, 0.18]
const GREY: RGB = [0.45, 0.48, 0.52]
const RED: RGB = [0.7, 0.15, 0.12]

/** The one-page siting report as a PDF. */
export function sitingReportPdf(input: PlanSetInput, fit: FitInfo, facts: SitingFacts): Uint8Array {
  const W = 420
  const H = 297
  const margin = 10
  const strip = 22
  const doc = new PdfDocument(`Siting report: ${fit.name || 'builder’s plan'}`)
  const pg = doc.addPage(W, H)
  pg.round()
  // The drawing on the left two thirds; the facts in a column on the right.
  const left = 268
  const frame: SheetFrame = { paper: 'A3', W: left, H, margin, strip, small: false, area: { x: margin + 4, y: margin + strip + 6, w: left - 2 * margin - 8, h: H - 2 * margin - strip - 10 } }
  const site = planSheets({ ...input, paper: 'A3' }, frame).find(s => s.kind === 'site')
  const view = site?.draw(pg)

  // Frame and title strip.
  pg.lineWidth(0.5).stroke(INK).rect(margin, margin, W - 2 * margin, H - 2 * margin, 'stroke')
  pg.lineWidth(0.35).line([margin, margin + strip], [left - margin, margin + strip])
  pg.line([left - margin + 2, margin], [left - margin + 2, H - margin])
  pg.text(margin + 5, margin + strip - 8, `Siting report: ${fit.name || 'builder’s plan'}`, { size: 5, font: 'bold' })
  pg.text(margin + 5, margin + strip - 14, `On ${input.title}`, { size: 3.2 })
  pg.text(margin + 5, margin + 4, 'Concept siting only. Check all dimensions and levels on site, and the plan with its designer, before building.', { size: 2.2, color: GREY })
  pg.text(margin, margin - 4.5, CAVEAT_LINE, { size: 2.2, color: GREY })
  if (view) {
    const bar = drawScaleBar(pg, view, left / 2 + 20, margin + strip / 2 - 1)
    drawNorthArrow(pg, northAngle(input.plan, view), bar.x1 + 18, margin + strip / 2, strip * 0.26)
    pg.text(left - margin - 4, margin + strip - 8, `Scale 1:${view.scale} at A3`, { size: 3, align: 'right' })
    pg.text(left - margin - 4, margin + strip - 13.5, input.date, { size: 2.6, align: 'right', color: GREY })
  }

  // The column of facts.
  const x = left - margin + 7
  const colW = W - margin - 5 - x
  let y = H - margin - 9
  const heading = (s: string) => {
    y -= 2
    pg.text(x, y, s, { size: 3.4, font: 'bold' })
    y -= 5
  }
  const para = (s: string, o: { color?: RGB; size?: number; bold?: boolean } = {}) => {
    const size = o.size ?? 2.7
    for (const l of wrapText(s, colW, size, o.bold ? 'bold' : 'regular')) {
      if (y < margin + 8) return
      pg.text(x, y, l, { size, color: o.color, font: o.bold ? 'bold' : 'regular' })
      y -= size * 1.45
    }
  }
  heading('The plan')
  para(`Plan from: ${fit.source.trim() || 'not said'}`, { bold: true })
  para(`${fit.name ? `${fit.name}: ` : ''}outline ${fit.area.toFixed(0)} m² to the outside of the walls, read at ${fit.scale}.`)
  para('Only the outline is fitted here: one room inside it, no doors, windows or roof. Check it against the plan.', { color: GREY })

  heading('Setbacks')
  if (facts.setbacks.length) for (const s of facts.setbacks) para(`${s.side[0].toUpperCase()}${s.side.slice(1)} boundary: ${s.metres < 0 ? `over it by ${metres(-s.metres)}` : metres(s.metres)}`, s.metres < 0 ? { color: RED } : {})
  else para('No house outline to measure from.')

  heading('Cut and fill')
  if (facts.earth) {
    para(`Cut ${facts.earth.cut.toFixed(1)} m³, fill ${facts.earth.fill.toFixed(1)} m³.`)
    para(`Deepest cut ${metres(facts.earth.maxCut)}, deepest fill ${metres(facts.earth.maxFill)}.`)
  } else para('Not worked out yet: open Design › Ground › Cut and fill.')
  para(`Floor level: RL ${floorRL(input.plan).toFixed(2)}.`)

  heading('Wall heights')
  for (const w of facts.walls) para(w)

  heading('Driveway grade')
  for (const d of facts.drive) para(d)

  heading('Checks')
  para(`${facts.checks.pass} pass, ${facts.checks.fail} fail, ${facts.checks.warn} to look at (Review › Checks has them all).`)
  for (const f of facts.checks.failing.slice(0, 8)) para(`Fails: ${f}`, { color: RED })
  if (facts.checks.failing.length > 8) para(`and ${facts.checks.failing.length - 8} more.`, { color: RED })
  for (const f of facts.checks.warning.slice(0, 4)) para(`Look at: ${f}`, { color: GREY })

  return doc.output()
}
