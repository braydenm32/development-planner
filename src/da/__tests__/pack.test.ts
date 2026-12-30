import { describe, expect, it } from 'vitest'
import { daPackFile } from '../../components/printFiles'
import { COUNCIL_TABLES } from '../../checks/councils'
import type { CheckResult } from '../../checks/types'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import type { PlanningFacts } from '../../map/planning'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { emptyPlan, type Plan } from '../../plan/model'
import { fileSafe } from '../../print/export'
import { projectTitle } from '../../share/project'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { checklistRows, DA_ITEMS, sheetRange, sourcesFor, type ChecklistInput } from '../checklist'
import { cleanRevision, daOf } from '../model'
import { setDaDetail } from '../details'
import { controlLines, daPackLayout, daPackPdf, paginate, type DaPackInput } from '../pack'
import { packRoute } from '../route'
import { checksFor } from '../../checks/useChecks'
import { countsWords, notChecked } from '../../checks/rules'
import { keptSunFacts, winterDay } from '../../sun/facts'
import { drawTitleBlock, NOT_SET, sheetOf, stripFor, titleText, type TitleInfo } from '../titleBlock'
import { textWidth, type PdfPage } from '../../share/pdfWriter'
import { sheetFrame } from '../../share/plans'

const text = (b: Uint8Array) => new TextDecoder('latin1').decode(b)

function site() {
  const doc = parseDxf(planeSurvey())
  const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
  return { survey, terrain: buildTerrain(survey) }
}

const facts = (patch: Partial<PlanningFacts> = {}): PlanningFacts => ({
  at: '2026-11-09T05:00:00Z',
  lga: 'WOLLONGONG',
  lep: 'Wollongong Local Environmental Plan 2009',
  zones: [{ name: 'R2 Low Density Residential', code: 'R2', middle: true }],
  height: 9,
  fsr: 0.5,
  lotSize: '449 m²',
  heritage: [],
  bushfire: [],
  flood: [],
  landslide: [],
  failed: [],
  ...patch,
})

const everySheet: ChecklistInput['sheets'] = {
  site: ['DA-02'],
  floor: ['DA-03', 'DA-04'],
  roof: ['DA-05'],
  elevation: ['DA-06', 'DA-07'],
  shadow: ['DA-08'],
  cutFill: ['DA-09'],
  stormwater: ['DA-10'],
  checks: ['DA-11'],
}

describe('the cover checklist', () => {
  const rows = (patch: Partial<ChecklistInput> = {}) => checklistRows({ council: null, planning: null, sheets: everySheet, driveway: false, ...patch })
  const row = (rs: ReturnType<typeof rows>, id: string) => rs.find(r => r.id === id)

  it('marks what the pack holds with its sheet numbers', () => {
    const rs = rows()
    expect(row(rs, 'site-plan')).toMatchObject({ status: 'in-pack', sheets: 'DA-02' })
    expect(row(rs, 'floor-plans')).toMatchObject({ status: 'in-pack', sheets: 'DA-03 to DA-04' })
    expect(row(rs, 'shadows')).toMatchObject({ status: 'in-pack', sheets: 'DA-08' })
    expect(row(rs, 'cut-fill')).toMatchObject({ status: 'in-pack', sheets: 'DA-09' })
    expect(row(rs, 'stormwater')).toMatchObject({ status: 'in-pack', sheets: 'DA-10' })
    expect(row(rs, 'controls')).toMatchObject({ status: 'in-pack', sheets: 'DA-11' })
  })

  it('says what to add for a sheet the plan can’t make yet', () => {
    const rs = rows({ sheets: { site: ['DA-02'], checks: ['DA-03'] } })
    expect(row(rs, 'floor-plans')).toMatchObject({ status: 'not-drawn', detail: 'Draw the walls under Design › Plan.' })
    expect(row(rs, 'shadows')?.status).toBe('not-drawn')
    expect(row(rs, 'cut-fill')?.detail).toMatch(/Design › Ground › Place/)
    expect(row(rs, 'stormwater')?.status).toBe('not-drawn')
    expect(row(rs, 'site-plan')?.status).toBe('in-pack')
    // Elevations come from the walls, sections only from a section line.
    expect(row(rows(), 'elevations')).toMatchObject({ status: 'in-pack', sheets: 'DA-06 to DA-07' })
    expect(row(rows(), 'sections')).toMatchObject({ status: 'not-drawn', detail: 'Draw a section line across the house under Design › Sections.' })
  })

  it('lists the documents others make, with who makes them', () => {
    const rs = rows()
    for (const id of ['survey', 'basix', 'see', 'landscape', 'waste', 'cost']) expect(row(rs, id)?.status).toBe('others')
    expect(row(rs, 'survey')?.detail).toBe('From a registered surveyor.')
  })

  it('adds hazard rows only where the planning maps flag the lot', () => {
    const hazards = ['bushfire', 'flood', 'geotech', 'heritage']
    // Not on the map, or on it with nothing flagged: none.
    for (const planning of [null, facts()]) expect(rows({ planning }).filter(r => hazards.includes(r.id))).toEqual([])
    const flagged = rows({ planning: facts({ bushfire: [{ name: 'Vegetation Category 1', middle: true }], flood: [{ name: 'Flood planning area', middle: false }] }) })
    expect(flagged.filter(r => hazards.includes(r.id)).map(r => r.id)).toEqual(['bushfire', 'flood'])
    expect(row(flagged, 'bushfire')?.detail).toMatch(/^The NSW planning maps show bush fire prone land \(Vegetation Category 1\)\. From a bushfire consultant/)
    const heritage = rows({ planning: facts({ heritage: [{ name: 'Old house', middle: true, kind: 'Item - General' }], landslide: [{ name: 'Slope', middle: true }] }) })
    expect(heritage.filter(r => hazards.includes(r.id)).map(r => r.id)).toEqual(['geotech', 'heritage'])
  })

  it('follows the council’s own list', () => {
    const none = rows().map(r => r.id)
    expect(none).toContain('landscape')
    expect(none).not.toContain('erosion')
    const cc = rows({ council: 'central-coast' })
    expect(cc.map(r => r.id)).not.toContain('landscape')
    expect(cc.map(r => r.id)).toContain('erosion')
    expect(row(cc, 'notification')?.unverified).toBe(true)
    expect(rows({ council: 'blue-mountains' }).map(r => r.id)).not.toContain('waste')
    expect(row(rows({ council: 'kiama' }), 'cost')?.detail).toMatch(/\$100,001 to \$1 million/)
    // The driveway's long section only with a driveway, and only where the council asks for one.
    expect(rows({ council: 'kiama' }).map(r => r.id)).not.toContain('driveway')
    expect(rows({ council: 'kiama', driveway: true }).map(r => r.id)).toContain('driveway')
    expect(rows({ driveway: true }).map(r => r.id)).not.toContain('driveway')
  })

  it('cites a source for every row', () => {
    for (const item of DA_ITEMS) expect(item.sources.length).toBeGreaterThan(0)
  })

  it('writes runs of sheets', () => {
    expect(sheetRange([])).toBe('')
    expect(sheetRange(['DA-04'])).toBe('DA-04')
    expect(sheetRange(['DA-04', 'DA-05', 'DA-06'])).toBe('DA-04 to DA-06')
  })
})

describe('the title block', () => {
  const info: TitleInfo = { project: 'Sample house', address: null, lot: null, sheet: 'Site plan', n: 3, of: 9, scale: 100, paper: 'A3', date: '9 November 2026', revision: 'A', preparedBy: null }

  it('numbers the sheet and gives the scale and paper', () => {
    const t = titleText(info)
    expect(t.number).toBe('DA-03 of 09')
    expect(t.scale).toBe('1:100 at A3')
    expect(t.concept).toBe('Concept only: not for construction')
    expect(t.caveat).toMatch(/^Concept planning aid only/)
    expect(t.preparedBy).toBe('')
    expect(titleText({ ...info, scale: null }).scale).toBe('Not to scale, A3')
    expect(sheetOf(12, 14)).toBe('DA-12 of 14')
  })

  it('says the site address isn’t set without one, and shows it and the Lot/DP with one', () => {
    expect(titleText(info).site).toEqual([NOT_SET])
    expect(titleText({ ...info, lot: 'Lot 12 DP1000001' }).site).toEqual([NOT_SET, 'Lot 12 DP1000001'])
    expect(titleText({ ...info, address: '1 Example Street Sampleton 2000', lot: 'Lot 12 DP1000001' }).site).toEqual(['1 Example Street Sampleton 2000', 'Lot 12 DP1000001'])
  })

  it('wraps a long Prepared by inside its cell, on two lines at most, above the frame', () => {
    const name = 'Jane Citizen, Citizen Building Design and Drafting Services of Sampleton, with a long name'
    for (const paper of ['A4', 'A3'] as const) {
      const f = sheetFrame(paper, stripFor(paper))
      const said: { x: number; y: number; s: string; size: number }[] = []
      const pg: PdfPage = new Proxy({} as PdfPage, {
        get: (_, k) => (k === 'text' ? (x: number, y: number, s: string, o: { size?: number } = {}) => (said.push({ x, y, s, size: o.size ?? 0 }), pg) : () => pg),
      })
      drawTitleBlock(pg, f, titleText({ ...info, paper, preparedBy: name }), null, null)
      const w = f.W - 2 * f.margin
      // The date, revision and prepared-by cell: 14% of the width, from 65% across.
      const [x0, x1] = [f.margin + 0.65 * w, f.margin + 0.79 * w]
      const by = said.slice(said.findIndex(t => t.s === 'PREPARED BY') + 1).filter(t => t.x >= x0 && t.x < x1)
      expect(by.length, paper).toBe(2)
      // Set smaller first; what still doesn't fit ends in "…", so the cut shows.
      const words = by.map(t => t.s).join(' ')
      expect(words === name || (words.endsWith('…') && name.startsWith(words.slice(0, -1))), paper).toBe(true)
      for (const t of by) {
        expect(t.x + textWidth(t.s, t.size), paper).toBeLessThanOrEqual(x1 - 3 + 1e-9)
        expect(t.y, paper).toBeGreaterThan(f.margin)
      }
    }
  })

  it('keeps the revision a short code, A by default', () => {
    expect(daOf({}).revision).toBe('A')
    expect(daOf({ da: { revision: 'c' } }).revision).toBe('C')
    expect(cleanRevision(' b-2 ')).toBe('B2')
    expect(cleanRevision('  ')).toBeNull()
    expect(cleanRevision('revision')).toBe('REVI')
  })
})

describe('paginate', () => {
  const rows = (n: number) => Array.from({ length: n }, () => 10)

  it('never leaves a heading as the last line of a page', () => {
    // Room for three rows a page after the header row; the third is a heading.
    const heads = [false, false, true, false, false]
    const pages = paginate(rows(5), 38, 38, { heads })
    expect(pages).toEqual([[0, 1], [2, 3, 4]])
    expect(paginate(rows(5), 38, 38)).toEqual([[0, 1, 2], [3, 4]])
  })

  it('keeps room for the notes on the last page only', () => {
    expect(paginate(rows(4), 38, 38, { foot: 15 })).toEqual([[0, 1, 2], [3]])
    // No room under three rows: the last goes over with the notes, and takes its heading.
    expect(paginate(rows(3), 38, 38, { foot: 15 })).toEqual([[0, 1], [2]])
    expect(paginate(rows(3), 38, 38, { foot: 15, heads: [false, true, false] })).toEqual([[0], [1, 2]])
  })

  it('takes a row taller than the page rather than looping', () => {
    expect(paginate([100, 10], 38, 38, { heads: [true, false] })).toEqual([[0, 1]])
  })
})

describe('the DA pack', () => {
  const { survey, terrain } = site()
  const placement = { e: 1006, n: 1006, rotation: 5, ffl: 84 }
  const base = (plan: Plan): DaPackInput => ({
    plan,
    survey,
    siteArea: terrain.stats.area,
    earthworks: null,
    up: 'house',
    paper: 'A3',
    title: 'Sample house',
    date: '9 November 2026',
    terrain,
    revision: 'A',
    place: null,
    planning: null,
    council: null,
    checks: [],
    notChecked: [],
  })

  it('builds for an empty plan: a cover and a site plan, the rest not drawn yet, and no empty controls sheet', () => {
    const input = base(emptyPlan(placement))
    const { pages, rows } = daPackLayout(input)
    // With nothing checked, the Planning controls sheet is left out, not printed empty (LF-04).
    expect(pages.map(p => [p.number, p.kind])).toEqual([
      ['DA-01', 'cover'],
      ['DA-02', 'site'],
    ])
    expect(rows.find(r => r.id === 'floor-plans')?.status).toBe('not-drawn')
    expect(rows.find(r => r.id === 'controls')).toMatchObject({ status: 'not-drawn', detail: 'Switch on your council under Review › Checks, so its controls can be checked.' })
    const pdf = text(daPackPdf(input))
    expect(pdf).toContain('/Count 2')
    expect(pdf).toContain('(DA document pack) Tj')
    expect(pdf).toContain('(DA-01 of 02) Tj')
    expect(pdf).toContain(`(${NOT_SET}) Tj`)
    expect(pdf.match(/\(Concept only: not for construction\) Tj/g)).toHaveLength(2)
    expect(pdf).toContain('(Not drawn yet) Tj')
    expect(pdf).not.toContain('There are no checks to show yet')
    expect(pdf).not.toContain('(Planning controls) Tj')
  })

  it('with no council on, carries the Housing Code checks Review › Checks shows, named as CDC', () => {
    const plan: Plan = { ...garageFloor(), placement }
    // The route as a new project has it: CDC, no council.
    expect(packRoute(plan)).toMatchObject({ pick: true })
    expect(packRoute(plan).text).toContain('Housing Code (CDC) checks')
    const pdf = text(daPackFile({ plan, survey, terrain, earth: null, up: 'house', paper: 'A3', pdfFurniture: true }).data as Uint8Array)
    expect(pdf).toContain('(Planning controls: Housing Code \\(CDC\\)) Tj')
    expect(pdf).toContain('Housing Code checks for complying development')
    expect(pdf).not.toContain('There are no checks to show yet')
    // The same rows and counts as the Checks tab on the CDC route.
    const cdc = checksFor({ plan, survey, terrain, earth: null, sun: keptSunFacts({ plan, boundary: survey.boundary, origin: survey.origin, ground: terrain.grid, date: winterDay() }) })
    expect(cdc.pathway).toBe('cdc')
    expect(cdc.results.length).toBeGreaterThan(5)
    expect(pdf).toContain(`(${countsWords(cdc.counts, true).join(' \\267 ')}) Tj`)
    // The cover says which checks they are.
    expect(pdf).toContain('The Housing Code \\(CDC\\) checks, as no council is switched on.')
  })

  it('with a council on, is for a DA with that council, whichever route the checks are on', () => {
    const on = (pathway: 'cdc' | 'da'): Plan => ({ ...garageFloor(), placement, checks: { pathway, battleAxe: false, councils: { wollongong: true } } })
    expect(packRoute(on('da'))).toEqual({ pick: false, text: 'This pack is for a DA with Wollongong City Council: its planning controls sheet checks Wollongong LEP 2009 and DCP 2009.' })
    expect(packRoute(on('cdc')).text).toContain('Your checks are on the CDC route')
    const pdf = text(daPackFile({ plan: on('cdc'), survey, terrain, earth: null, up: 'house', paper: 'A3', pdfFurniture: true }).data as Uint8Array)
    expect(pdf).toContain('(Planning controls) Tj')
    expect(pdf).toContain('(Checked against Wollongong LEP 2009 and DCP 2009 for a development application.) Tj')
    expect(pdf).not.toContain('Housing Code \\(CDC\\)')
  })

  it('puts the sheets in DA order and numbers them, with the address on every title block', () => {
    const plan: Plan = { ...garageFloor(), placement, sections: [{ id: 's1', label: 'A', a: [-1, 2], b: [12, 2] }] }
    // One control checked, so the pack has its controls sheet (with none it is left out).
    const height: CheckResult = { id: 'da-height', title: 'Building height', status: 'pass', value: '5.2 m', limit: '9 m', source: { clause: 'Test DCP 1.1', confidence: 'read', asAt: 'test' } }
    const input: DaPackInput = { ...base(plan), checks: [height], council: COUNCIL_TABLES.wollongong, place: { address: '1 Example Street Sampleton 2000', lot: 'Lot 12 DP1000001' } }
    const { pages } = daPackLayout(input)
    const kinds = pages.map(p => p.kind)
    expect(kinds[0]).toBe('cover')
    expect(kinds[kinds.length - 1]).toBe('checks')
    expect(kinds.indexOf('site')).toBeLessThan(kinds.indexOf('floor'))
    expect(kinds.indexOf('floor')).toBeLessThan(kinds.indexOf('elevation'))
    expect(kinds.indexOf('elevation')).toBeLessThan(kinds.indexOf('section'))
    expect(daPackLayout(input).rows.find(r => r.id === 'sections')?.status).toBe('in-pack')
    expect(pages.map(p => p.number)).toEqual(pages.map((_, i) => `DA-${String(i + 1).padStart(2, '0')}`))
    const pdf = text(daPackPdf(input))
    expect(pdf.match(/\(1 Example Street Sampleton 2000\) Tj/g)).toHaveLength(pages.length)
    expect(pdf).toContain(`(DA-${String(pages.length).padStart(2, '0')} of ${String(pages.length).padStart(2, '0')}) Tj`)
    expect(pdf).not.toContain(NOT_SET)
  })

  it('lists every control grouped as Checks groups them, passes too, with the parts not drawn folded to one line', () => {
    const check = (id: string, title: string, status: CheckResult['status']): CheckResult => ({ id, title, status, value: `${title} value`, limit: `${title} limit`, source: { clause: 'Test DCP 1.1', confidence: 'read', asAt: 'test' } })
    const checks = [
      check('da-height', 'Building height', 'pass'),
      check('da-fsr', 'Floor space ratio', 'unknown'),
      check('da-batters', 'Batter slopes', 'fail'),
      check('da-side', 'Side setbacks', 'incomplete'),
      check('da-rear', 'Rear setback', 'incomplete'),
      check('da-front', 'Front setback', 'pass'),
      check('da-geotech', 'Geotechnical report', 'warn'),
    ]
    const lines = controlLines(checks)
    // The group with something to fix first, then the rest, as the panel lists them.
    expect(lines.map(l => (l.kind === 'group' ? `# ${l.title}` : l.kind === 'control' ? l.r.id : `undrawn: ${l.titles.join(', ')}`))).toEqual([
      '# Ground & walls',
      'da-batters',
      'da-geotech',
      '# Building size & height',
      'da-fsr',
      'da-height',
      '# Setbacks',
      'da-front',
      'undrawn: Side setbacks, Rear setback',
    ])
    const pdf = text(daPackPdf({ ...base({ ...garageFloor(), placement }), checks, council: COUNCIL_TABLES.wollongong }))
    expect(pdf).toContain('(1 to fix \\267 1 to confirm \\267 1 fact to add \\267 2 not drawn yet \\267 2 OK) Tj')
    for (const t of ['Building height', 'Front setback', 'Batter slopes', 'Geotechnical report', 'Floor space ratio']) expect(pdf).toContain(`(${t}) Tj`)
    expect(pdf).toContain('(Not drawn yet: Side setbacks, Rear setback) Tj')
    for (const w of ['Yes', 'No', 'Confirm', 'Fact needed', 'COMPLIES']) expect(pdf).toContain(`(${w}) Tj`)
    expect(pdf).toContain('(BUILDING SIZE & HEIGHT) Tj')
  })

  it('prints every line of the notes under the controls table, however full its one page is', () => {
    // Kiama on A4, the block not on the map: the longest notes, six lines.
    const kiama = COUNCIL_TABLES.kiama
    const at = (n: number): DaPackInput => ({
      ...base(emptyPlan(placement)),
      paper: 'A4',
      council: kiama,
      notChecked: notChecked('da', kiama),
      checks: Array.from({ length: n }, (_, i): CheckResult => ({ id: `da-height-${i}`, title: `Control ${i + 1}`, status: 'pass', value: 'Value', limit: 'Limit', source: { clause: 'Test DCP 1.1', confidence: 'read', asAt: 'test' } })),
    })
    const pages = (n: number) => daPackLayout(at(n)).pages.filter(p => p.kind === 'checks').length
    let n = 1
    for (; pages(n) === 1; n++) {
      const pdf = text(daPackPdf(at(n)))
      // The end of the not-checked list, and the caveat after it.
      expect(pdf, `${n} rows`).toContain('3.3.6\\).')
      expect(pdf, `${n} rows`).toContain('have the final word.')
    }
    expect(n).toBeGreaterThan(10)
  })

  it('keeps the cover’s right-hand column above the title block, on as many covers as it takes', () => {
    // Kiama on A4 with an elevation for each side and a page of controls: a long sheet list, then the sources.
    for (const paper of ['A3', 'A4'] as const) {
      const input: DaPackInput = {
        ...base({ ...garageFloor(), placement }),
        paper,
        council: COUNCIL_TABLES.kiama,
        checks: Array.from({ length: 40 }, (_, i): CheckResult => ({ id: `da-height-${i}`, title: `Control ${i + 1}`, status: 'pass', value: 'Value', limit: 'Limit', source: { clause: 'Test DCP 1.1', confidence: 'read', asAt: 'test' } })),
      }
      const covers = daPackLayout(input).pages.filter(p => p.kind === 'cover').length
      const pdf = daPackPdf(input)
      const said = text(pdf)
      const foot = sheetFrame(paper, stripFor(paper)).area.y
      expect(said).toContain('(SHEETS IN THIS PACK) Tj')
      expect(said).toContain('(WHERE THE CHECKLIST COMES FROM')
      const streams = said.split('endstream').filter(s => /Tj/.test(s)).slice(0, covers)
      expect(streams, paper).toHaveLength(covers)
      let sources = 0
      for (const s of streams) {
        const ys = [...s.matchAll(/([\d.-]+) ([\d.-]+) Tm\s+\((?:DA-\d+|https?:[^)]*)\) Tj/g)].map(m => (+m[2] * 25.4) / 72)
        for (const y of ys) expect(y, paper).toBeGreaterThan(foot)
        sources += (s.match(/\(https?:/g) ?? []).length
      }
      expect(sources, paper).toBe(sourcesFor('kiama').length)
    }
  })

  it('builds from the app for garageFloor(), with cut and fill and a stormwater concept', () => {
    const plan: Plan = { ...garageFloor(), placement }
    const earth = earthFrom(terrain.grid, survey.boundary, earthInputs(plan, survey))
    const f = daPackFile({ plan, survey, terrain, earth, up: 'house', paper: 'A4', pdfFurniture: true })
    expect(f.name).toBe(`${fileSafe(projectTitle(plan))}-DA-pack.pdf`)
    const pdf = text(f.data as Uint8Array)
    expect(pdf).toContain('(Stormwater concept) Tj')
    expect(pdf).toContain('(Planning controls) Tj')
    if (earth.result.cut + earth.result.fill > 0.01) expect(pdf).toContain('(Cut and fill plan) Tj')
    // A4 landscape.
    expect(pdf).toContain('/MediaBox [0 0 841.89 595.28]')
  })

  it('prints the stormwater rules after the concept when Wollongong is picked, and for no other council', () => {
    const made = (id: 'wollongong' | 'kiama' | null, paper: 'A3' | 'A4') => {
      const plan: Plan = { ...garageFloor(), placement, checks: { pathway: 'da', battleAxe: false, councils: id ? { [id]: true } : {} } }
      return daPackFile({ plan, survey, terrain, earth: null, up: 'house', paper, pdfFurniture: true }).data as Uint8Array
    }
    for (const paper of ['A3', 'A4'] as const) {
      const pdf = text(made('wollongong', paper))
      expect(pdf).toContain('(Stormwater rules) Tj')
      expect(pdf).toContain('(What the DA has to show) Tj')
      // Every line, the addresses at the foot of the last sheet too, stays above the title block.
      const sheets = pdf.split('endstream').filter(s => /\(WHAT COUNCIL ASKS\) Tj/.test(s))
      const foot = sheetFrame(paper, stripFor(paper)).area.y
      expect(sheets.length).toBeGreaterThan(0)
      expect(sheets[sheets.length - 1]).toContain('(https://wollongong.nsw.gov.au/')
      for (const s of sheets) for (const m of s.matchAll(/([\d.-]+) ([\d.-]+) Tm\s+\((?:https?:|Wollongong DCP E1|None of these)[^)]*\) Tj/g)) expect((+m[2] * 25.4) / 72).toBeGreaterThan(foot)
      for (const id of ['kiama', null] as const) expect(text(made(id, paper))).not.toMatch(/Stormwater rules|DCP E14/)
    }
  })

  it('puts the site details typed above Download on every title block, and only there', () => {
    const plan: Plan = { ...garageFloor(), placement }
    setDaDetail('address', '1 Example Street Sampleton 2000')
    setDaDetail('lot', 'Lot 1 DP 123456')
    setDaDetail('preparedBy', 'A. Designer')
    try {
      const f = daPackFile({ plan, survey, terrain, earth: null, up: 'house', paper: 'A4', pdfFurniture: true })
      const pdf = text(f.data as Uint8Array)
      const pages = (pdf.match(/\/Type \/Page\b/g) ?? []).length
      expect(pages).toBeGreaterThan(1)
      for (const t of ['1 Example Street Sampleton 2000', 'Lot 1 DP 123456', 'A. Designer']) expect(pdf.split(`(${t}) Tj`).length - 1).toBe(pages)
      expect(pdf).not.toContain(NOT_SET)
      // The plan carries none of it, so a share link can't either.
      expect(JSON.stringify(plan)).not.toContain('Example Street')
    } finally {
      for (const k of ['address', 'lot', 'preparedBy'] as const) setDaDetail(k, '')
    }
  })
})
