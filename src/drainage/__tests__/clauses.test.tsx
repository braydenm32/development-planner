// The picked council's stormwater clauses: only for that council, with their source, and never a
// pass. The made-up sample block and garage floor; the "maps" answers are made up too.

import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { COUNCIL_TABLES } from '../../checks/councils'
import type { CheckSettings, CouncilId } from '../../checks/types'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import type { PlanningFacts } from '../../map/planning'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { normalizePlan, type Area, type Plan } from '../../plan/model'
import { addRoof } from '../../plan/ops'
import { levelOutlines } from '../../plan/roof'
import { usePlan } from '../../plan/store'
import { edgeFacing } from '../../plan/streetSide'
import { ShellContext, type ShellData } from '../../shell/context'
import type { SiteFeature } from '../../site/model'
import type { SiteWarning } from '../../site/warnings'
import { CLAUSE_WORD, clauseCounts, hardSurface, stormClauses, stormFacts, type StormInput } from '../clauses'
import { stormwaterSheet, totalCatchment, roofCatchments } from '../stormwater'
import { StormwaterTab } from '../StormwaterTab'

const doc = parseDxf(readFileSync(new URL('../../../samples/sample-block.dxf', import.meta.url), 'utf8'))
const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
const terrain = buildTerrain(survey)
const LOW = edgeFacing(survey.boundary, terrain.stats.fallBearing)
const HIGH = edgeFacing(survey.boundary, (terrain.stats.fallBearing + 180) % 360)

const bare = normalizePlan({ ...garageFloor(), placement: { e: 5006, n: 8004, rotation: 0, ffl: 45.5 } })
const roofed = addRoof({ ...bare, areas: [] }, 'level_ground', levelOutlines(bare.walls)[0], { type: 'hip', pitch: 22.5, overhang: 0.45 })
const withCouncil = (p: Plan, id: CouncilId | null, frontEdge?: number): Plan => ({
  ...p,
  checks: { pathway: id ? 'da' : 'cdc', battleAxe: false, councils: id ? { [id]: true } : {}, frontEdge } as CheckSettings,
})
const clauses = (plan: Plan, more: Partial<StormInput> = {}) => stormClauses(stormFacts({ plan, survey, terrain, earth: null, planning: null, features: [], warnings: [], ...more }))
const by = (list: ReturnType<typeof clauses>, id: string) => list.find(c => c.id === id)

const facts = (patch: Partial<PlanningFacts>): PlanningFacts => ({ at: '2026-12-30T00:00:00Z', lga: 'WOLLONGONG', lep: null, zones: [], height: null, fsr: null, lotSize: null, heritage: [], bushfire: [], flood: [], landslide: [], failed: [], ...patch })
const zone = (code: string) => ({ name: code, code, middle: true })
const box = (id: string, x: number, y: number, w: number, d: number, kind: Area['kind']): Area => ({ id, level: 'level_ground', name: id, pts: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], kind }) as Area

function shown(p: Plan): string {
  usePlan.getState().load(p)
  Object.assign(usePlan.getInitialState(), usePlan.getState())
  return renderToStaticMarkup(
    <ShellContext.Provider value={{ survey, terrain, earth: null } as unknown as ShellData}>
      <StormwaterTab />
    </ShellContext.Provider>,
  )
}

describe('whose rules they are', () => {
  it('gives none for another council, or none picked', () => {
    for (const id of [null, 'kiama', 'blue-mountains', 'central-coast'] as const) expect(clauses(withCouncil(roofed, id, LOW))).toEqual([])
    expect(clauses(withCouncil(roofed, 'wollongong', LOW)).length).toBeGreaterThan(8)
  })

  it('says Not checked, and never names Wollongong, unless it is picked', () => {
    for (const id of [null, 'kiama', 'blue-mountains', 'central-coast'] as const) {
      const html = shown(withCouncil(roofed, id, HIGH))
      expect(html).toContain('Not checked')
      expect(html).not.toMatch(/Wollongong|E14|55 L|100 m²/)
      if (id) expect(html).toContain(`${COUNCIL_TABLES[id].name}’s stormwater rules aren’t in the app yet`)
    }
  })

  it('lists them folded for Wollongong, each with a link and version', () => {
    const html = shown(withCouncil(roofed, 'wollongong', LOW))
    expect(html).toContain('Wollongong’s stormwater rules')
    expect(html).not.toMatch(/<details[^>]* open/)
    for (const c of clauses(withCouncil(roofed, 'wollongong', LOW))) expect(html).toContain(`data-clause="${c.id}"`)
  })

  it('cites a chapter, clause, version and council address for each', () => {
    for (const edge of [LOW, HIGH, undefined])
      for (const c of clauses(withCouncil(roofed, 'wollongong', edge))) {
        expect(c.sources.length, c.id).toBeGreaterThan(0)
        expect(c.sources.some(s => /^Wollongong DCP E1[45] \d/.test(s.clause)), c.id).toBe(true)
        for (const s of c.sources) {
          expect(s.url).toMatch(/^https:\/\/wollongong\.nsw\.gov\.au\//)
          expect(s.version).toMatch(/\d{4}/)
        }
      }
  })
})

describe('what they say about the design', () => {
  it('never shows a pass: there is no word for one', () => {
    expect(Object.values(CLAUSE_WORD).join(' ')).not.toMatch(/\b(OK|met|meets|pass|complies)\b/i)
  })

  it('counts roofs, driveways and paving once where they overlap', () => {
    const roof = totalCatchment(roofCatchments(roofed))
    expect(hardSurface(roofed, survey)).toBeCloseTo(roof, 3)
    // A slab under the roof adds nothing; one well clear of it adds its area.
    expect(hardSurface({ ...roofed, areas: [box('under', 6, 6, 2, 2, 'slab')] }, survey)).toBeCloseTo(roof, 3)
    expect(hardSurface({ ...roofed, areas: [box('drive', 40, 0, 3, 6, 'driveway')] }, survey)).toBeCloseTo(roof + 18, 3)
    expect(hardSurface({ ...roofed, areas: [box('lawn', 40, 0, 3, 6, 'garden')] }, survey)).toBeCloseTo(roof, 3)
    // Two roofs one over the other are seen once from above.
    const twice = addRoof(roofed, 'level_ground', levelOutlines(bare.walls)[0], { type: 'hip', pitch: 22.5, overhang: 0.45 })
    expect(hardSurface(twice, survey)).toBeCloseTo(roof, 3)
  })

  it('asks for detention from 100 m² of hard surface, and only to confirm under it', () => {
    const small = addRoof({ ...bare, areas: [] }, 'level_ground', [[0, 0], [9, 0], [9, 10], [0, 10]], { type: 'flat', pitch: 2, overhang: 0 })
    expect(hardSurface(small, survey)).toBeCloseTo(90, 3)
    const paved = (a: number) => withCouncil({ ...small, areas: [box('p', 40, 0, a - 90, 1, 'slab')] }, 'wollongong', LOW)
    expect(by(clauses(paved(100.01)), 'detention')).toMatchObject({ status: 'do' })
    const under = by(clauses(paved(99.5)), 'detention')!
    expect(under.status).toBe('confirm')
    expect(under.here).toMatch(/not drawn yet count too/)
    expect(by(clauses(paved(99.5)), 'detention-design')).toBeUndefined()
    // Paving alone, before there is a roof, isn't read as a small total.
    expect(by(clauses(withCouncil({ ...bare, roofs: [], areas: [box('p', 0, 0, 40, 1, 'slab')] }, 'wollongong', LOW)), 'detention')!.status).toBe('draw')
  })

  it('takes a zone the chapter leaves out as something to confirm, only when all of the lot is in one', () => {
    const at = (codes: string[], failed: PlanningFacts['failed'] = []) => by(clauses(withCouncil(roofed, 'wollongong', LOW), { planning: facts({ zones: codes.map(zone), failed }) }), 'detention')!.status
    expect(at(['C4'])).toBe('confirm')
    expect(at(['C4', 'R2'])).toBe('do')
    // E1 to E4 are the employment zones now: today's E2 isn't the chapter's old E2.
    expect(at(['E2'])).toBe('do')
    expect(at(['RU5'])).toBe('do')
    expect(at(['C4'], ['zone'])).toBe('do')
  })

  it('downhill to the street: the gutter’s limits, and the pipe’s fall not checked', () => {
    const list = clauses(withCouncil(roofed, 'wollongong', LOW))
    expect(by(list, 'discharge')).toMatchObject({ status: 'confirm' })
    expect(by(list, 'discharge')!.asks).toMatch(/55 litres a second.*100 mm pipes.*Charged lines/)
    expect(by(list, 'pipe-fall')).toMatchObject({ status: 'unchecked' })
    expect(by(list, 'pipe-fall')!.here).toMatch(/about 1 in \d+/)
    expect(by(list, 'footpath')).toBeDefined()
    expect(by(list, 'absorption')).toBeUndefined()
  })

  it('downhill away from it: an easement, no pump, here and on the sheet', () => {
    const plan = withCouncil(roofed, 'wollongong', HIGH)
    const list = clauses(plan)
    expect(by(list, 'discharge')).toMatchObject({ status: 'do' })
    expect(by(list, 'discharge')!.asks).toMatch(/easement.*150 mm\. Pumps aren’t allowed/)
    expect(by(list, 'absorption')!.asks).toMatch(/3 m from boundaries, 5 m from buildings and 1 m/)
    expect(by(list, 'pipe-fall')).toBeUndefined()
    const sheet = stormwaterSheet(plan, survey, terrain)!
    expect(sheet.verdict).toMatch(/a pump isn’t allowed for roof water \(Wollongong DCP E14 9\.3\.11\)/)
    expect(JSON.stringify(sheet.rows)).not.toContain('pump')
    // Another council, or none: as it was.
    expect(stormwaterSheet(withCouncil(roofed, 'kiama', HIGH), survey, terrain)!.verdict).toMatch(/easement through a downhill neighbour or a pump/)
  })

  it('no street side picked: a fact to add, not a guess', () => {
    expect(by(clauses(withCouncil(roofed, 'wollongong')), 'discharge')).toMatchObject({ status: 'fact' })
  })

  it('names what is drawn on a drainage easement, and leaves a sewer one to the other rules', () => {
    const easement = (purpose?: string) => ({ id: 'e1', type: 'easement', geom: { kind: 'area', pts: [[0, 0], [1, 0], [1, 1]] }, source: 'trace', purpose }) as SiteFeature
    const on = { id: 'e1|easement', kind: 'easement', severity: 'attn', feature: 'e1', works: 'The house', text: 'The house on an easement', detail: '', overlap: 4.2 } as SiteWarning
    const row = (features: SiteFeature[], warnings: SiteWarning[]) => by(clauses(withCouncil(roofed, 'wollongong', LOW), { features, warnings }), 'drains')!
    expect(row([easement('Drainage of water')], [on])).toMatchObject({ status: 'confirm', here: 'Drawn on one now: The house on an easement (4.2 m²).' })
    expect(row([easement('Drainage of water')], []).status).toBe('confirm')
    expect(row([easement('Sewer')], [on]).status).toBe('unchecked')
    expect(row([], []).here).toMatch(/doesn’t mean there is none/)
  })

  it('says what the flood map shows, and that the level isn’t known', () => {
    const floors = (planning: PlanningFacts | null) => by(clauses(withCouncil(roofed, 'wollongong', LOW), { planning }), 'floors')!
    for (const p of [null, facts({}), facts({ flood: [{ name: 'Flood planning area', middle: true }] }), facts({ failed: ['flood'] })]) expect(floors(p)).toMatchObject({ status: 'unchecked' })
    expect(floors(facts({ flood: [{ name: 'Flood planning area', middle: true }] })).here).toContain('Flood planning area')
    expect(floors(facts({ failed: ['flood'] })).here).not.toMatch(/no flood marking/)
  })

  it('counts them in words', () => {
    expect(clauseCounts(clauses(withCouncil(roofed, 'wollongong', LOW)))).toMatch(/^\d+ to do · \d+ to confirm · .*\d+ not checked$/)
  })
})
