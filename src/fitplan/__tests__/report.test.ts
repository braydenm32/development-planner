// The one-page siting report for a builder's plan: the facts it prints (setbacks, cut and fill,
// wall heights, the driveway, the checks) and the page itself, read back through pdf.js. On a
// made-up sketch block.

import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { CheckResult } from '../../checks/types'
import { CAVEAT_LINE } from '../../legal/caveat'
import { emptyPlan } from '../../plan/model'
import { defaultPlacement } from '../../plan/placement'
import { withStreetSide } from '../../plan/streetSide'
import { readSite } from '../../safety/files'
import type { PlanSetInput } from '../../share/plans'
import { sketchSurvey } from '../../start/sketch'
import { placeStarter } from '../../starters/place'
import { fitHouse } from '../house'
import { sitingFacts, sitingReportPdf, type FitInfo } from '../report'

const L: Vec2[] = [
  [0, 0],
  [14, 0],
  [14, 6],
  [8, 6],
  [8, 10],
  [0, 10],
]

const site = readSite(sketchSurvey({ width: 20, depth: 40, fall: 2, street: 'S' }))
const empty = withStreetSide(emptyPlan(defaultPlacement(site.survey, site.terrain)), site.survey.boundary, 'S')
const plan = placeStarter(empty, fitHouse(L, { name: 'Acacia' })!, site, 'replace').plan
const input: PlanSetInput = {
  plan,
  survey: site.survey,
  siteArea: site.terrain.stats.area,
  earthworks: null,
  ground: site.terrain.grid,
  terrain: site.terrain,
  up: 'house',
  paper: 'A3',
  title: 'Test block',
  date: '30 November 2026',
}
const source: CheckResult['source'] = { clause: 'Test rule', confidence: 'read', asAt: '2026' }
const checks: CheckResult[] = [
  { id: 'cover', title: 'Site coverage', status: 'pass', value: '29%', limit: '50%', source },
  { id: 'height', title: 'Building height', status: 'pass', source },
  { id: 'side', title: 'Side setback', status: 'fail', value: '0.6 m', limit: '0.9 m', source },
  { id: 'trees', title: 'Trees near the house', status: 'warn', source },
]
const earth = { cut: 12.34, fill: 4.5, maxCut: 0.62, maxFill: 0.31 }
const fit: FitInfo = { name: 'Acacia', source: 'Made-up house designs, drawing 2', scale: '1:100 on A3, from the title block', area: 116 }

async function pageText(bytes: Uint8Array): Promise<string> {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = lib.getDocument({ data: bytes })
  const pdf = await task.promise
  expect(pdf.numPages).toBe(1)
  const page = await pdf.getPage(1)
  const [, , w, h] = page.view
  // A3 landscape, in points.
  expect(w).toBeCloseTo((420 * 72) / 25.4, 0)
  expect(h).toBeCloseTo((297 * 72) / 25.4, 0)
  const content = await page.getTextContent()
  const text = (content.items as { str?: string; hasEOL?: boolean }[]).map(i => i.str ?? '').join('\n')
  await task.destroy()
  return text
}

describe('the siting report', () => {
  const facts = sitingFacts(input, checks, earth)

  it('measures the setbacks to each boundary, all clear of it with the house in the middle', () => {
    expect(facts.setbacks.length).toBeGreaterThanOrEqual(4)
    for (const s of facts.setbacks) expect(s.metres, s.side).toBeGreaterThan(0)
    // 20 m wide and the house 14 m across: about 3 m each side.
    const sides = facts.setbacks.map(s => s.metres).sort((a, b) => a - b)
    expect(sides[0]).toBeGreaterThan(2.5)
  })

  it('gives the wall heights, the driveway and the checks as they stand', () => {
    expect(facts.walls[0]).toMatch(/^Ground floor: 2\.70 m floor to ceiling, up to \d+\.\d\d m above natural ground at the top of the wall$/)
    expect(facts.walls.at(-1)).toBe('Retaining walls: none drawn')
    expect(facts.drive).toEqual(['No driveway drawn yet (Design › Driveway).'])
    expect(facts.earth).toEqual(earth)
    expect(facts.checks).toEqual({ pass: 2, fail: 1, warn: 1, failing: ['Side setback: 0.6 m (allowed 0.9 m)'], warning: ['Trees near the house'] })
  })

  it('calls a limit written in words the rule, and a figure what’s allowed', () => {
    const said: CheckResult[] = [
      { ...checks.find(c => c.status === 'fail')!, title: 'Earth slopes', value: undefined, limit: 'The foot of each slope stays 1 m from the boundary' },
      { ...checks.find(c => c.status === 'fail')!, title: 'Height', value: '9 m', limit: '8.5 m' },
    ]
    expect(sitingFacts(input, said, earth).checks.failing).toEqual(['Earth slopes (rule: the foot of each slope stays 1 m from the boundary)', 'Height: 9 m (allowed 8.5 m)'])
  })

  it('prints one A3 page: the block, where the plan came from as typed, the facts and the caveat', async () => {
    const text = await pageText(sitingReportPdf(input, fit, facts))
    for (const s of [
      'Siting report: Acacia',
      'On Test block',
      'Plan from: Made-up house designs, drawing 2',
      'Setbacks',
      'Cut 12.3 m³, fill 4.5 m³.',
      'Deepest cut 0.62 m, deepest fill 0.31 m.',
      'Retaining walls: none drawn',
      'No driveway drawn yet (Design › Driveway).',
      '2 pass, 1 fail, 1 to look at (Review › Checks has them all).',
      'Fails: Side setback: 0.6 m (allowed 0.9 m)',
      'Look at: Trees near the house',
      CAVEAT_LINE,
    ])
      expect(text, s).toContain(s)
    expect(text).toMatch(/Scale 1:\d+ at A3/)
  })

  it('says so when the source wasn’t typed or the cut and fill isn’t worked out', async () => {
    const text = await pageText(sitingReportPdf(input, { ...fit, source: ' ' }, sitingFacts(input, [], null)))
    expect(text).toContain('Plan from: not said')
    expect(text).toContain('Not worked out yet: open Design › Ground › Cut and fill.')
    expect(text).toContain('0 pass, 0 fail, 0 to look at')
  })
})
