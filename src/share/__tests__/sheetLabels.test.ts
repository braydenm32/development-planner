// The printed sheets' words and boxes keep clear of each other and of the drawing: the key numbers
// off the block, names off each other, the upper floor's stair opening, no page for an empty floor,
// and the higher roof on top. The made-up test garage on the tilted-plane test block.

import { describe, expect, it } from 'vitest'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, guessRoles } from '../../lib/survey'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { fromSite, type Plan } from '../../plan/model'
import { addRoof, addWall, newStair } from '../../plan/ops'
import { readSite } from '../../safety/files'
import { LabelSheet, nameLayouts, overlaps, type Pt } from '../labels'
import { PdfPage, type Box } from '../pdfWriter'
import { planSetPdf, planSheets, sheetFrame, type Paper, type PlanSetInput, type SheetFrame } from '../plans'

const dxfText = planeSurvey()
const { survey, terrain } = readSite({ fileName: 'plane.dxf', dxfText, roles: guessRoles(analyzeLayers(parseDxf(dxfText))) })

function house(): Plan {
  let p: Plan = { ...garageFloor(), placement: { e: 1006, n: 1006, rotation: 0, ffl: 84 } }
  p = { ...p, levels: [...p.levels, { id: 'level_first', name: 'First floor', elevation: 3, height: 2.7 }] }
  const c: [number, number][] = [
    [0, 0],
    [9.8, 0],
    [9.8, 9],
    [0, 9],
  ]
  for (let i = 0; i < 4; i++) p = addWall(p, 'level_first', c[i], c[(i + 1) % 4], { kind: 'external', thickness: 0.27 })
  const stair = { ...newStair(p, 'level_ground', [3, 3], 90, { width: 1, shape: 'straight', turn: 'left' }), id: 'stair_1', rise: 3 }
  return { ...p, stairs: [stair] }
}
const input = (plan: Plan, patch: Partial<PlanSetInput> = {}): PlanSetInput => ({
  plan,
  survey,
  siteArea: terrain.stats.area,
  earthworks: { cut: 12.3, fill: 4.5 },
  up: 'house',
  paper: 'A3',
  title: 'Test',
  date: '30 December 2026',
  ...patch,
})
const text = (b: Uint8Array) => new TextDecoder('latin1').decode(b)
/** One sheet drawn on a page of its own. */
function draw(i: PlanSetInput, key: string, frame: SheetFrame = sheetFrame(i.paper)) {
  const pg = new PdfPage(frame.W, frame.H)
  const view = planSheets(i, frame).find(s => s.key === key)!.draw(pg)
  return { pg, view }
}
const shown = (pg: PdfPage) => [...pg.content.matchAll(/\n\((.*)\) Tj/g)].map(m => m[1])
/** The box round the block as it is drawn. */
function blockBox(i: PlanSetInput, P: (p: Pt) => Pt): Box {
  const pts = survey.boundary.map(p => P(fromSite(p, i.plan.placement, survey.origin)))
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
/** Where white boxes with a light rule were drawn: the keys. */
const boxesOn = (pg: PdfPage): Box[] =>
  [...pg.content.matchAll(/0\.75 0\.77 0\.8 RG\n1 1 1 rg\n([\d.-]+) ([\d.-]+) m\n[^\n]* l\n([\d.-]+) ([\d.-]+) l\n/g)].map(m => m.slice(1).map(v => (Number(v) * 25.4) / 72) as Box)

describe('the site plan and its key', () => {
  // The siting report draws it in two thirds of an A3 sheet.
  const report: SheetFrame = { paper: 'A3', W: 268, H: 297, margin: 10, strip: 22, small: false, area: { x: 14, y: 38, w: 240, h: 245 } }
  const frames: [string, Paper, SheetFrame][] = [
    ['A3', 'A3', sheetFrame('A3')],
    ['A4', 'A4', sheetFrame('A4')],
    ['the siting report', 'A3', report],
  ]
  it.each(frames.flatMap(f => [0, 37, 90].map(turn => [f[0], turn, f[1], f[2]] as const)))('don’t cover each other on %s, turned %d°', (_, up, paper, frame) => {
    const i = input(house(), { paper, up })
    const { pg, view } = draw(i, 'site', frame)
    const keys = boxesOn(pg)
    expect(keys.length).toBeGreaterThan(0)
    const block = blockBox(i, view.P)
    for (const k of keys) expect(overlaps(k, block)).toBe(false)
    // And the block is all on the sheet.
    expect(block[0]).toBeGreaterThan(frame.area.x)
    expect(block[1]).toBeGreaterThan(frame.area.y)
    expect(block[2]).toBeLessThan(frame.area.x + frame.area.w)
    expect(block[3]).toBeLessThan(frame.area.y + frame.area.h)
  })
})

describe('words on the sheets', () => {
  it.each(['A3', 'A4'] as const)('never print over each other on the floor plans at %s', paper => {
    const i = input(addRoof(house(), 'level_first', [[0, 0], [9.8, 0], [9.8, 9], [0, 9]], { type: 'hip', pitch: 22.5, overhang: 0.45 }), { paper })
    // Square to the paper, so each line of text is one box.
    for (const key of ['floor:level_ground', 'floor:level_first', 'roof']) {
      const { words } = draw(i, key).pg
      const over = (a: Box, b: Box) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.3 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.3
      expect(words.length).toBeGreaterThan(0)
      expect(words.flatMap((a, n) => words.slice(n + 1).filter(b => over(a, b)))).toEqual([])
    }
  })

  it('move off a thing in the way, to the nearest clear place in the room', () => {
    const pg = new PdfPage(100, 100)
    const on = new LabelSheet(pg)
    const room: Pt[] = [[0, 0], [60, 0], [60, 40], [0, 40]]
    const bed: Pt[] = [[20, 15], [40, 15], [40, 25], [20, 25]]
    on.thing(bed)
    const at = on.block([30, 20], nameLayouts({ dy: 1, text: 'Bedroom', size: 3, font: 'bold' }, [{ dy: -2.8, text: '15.04 m²', size: 2.5 }]), room)!
    expect(at).not.toEqual([30, 20])
    for (const w of pg.words) {
      expect(overlaps(w, [20, 15, 40, 25])).toBe(false)
      expect(w[0] >= 0 && w[1] >= 0 && w[2] <= 60 && w[3] <= 40).toBe(true)
    }
  })

  it('stay where they were put when nothing is in the way', () => {
    const on = new LabelSheet(new PdfPage(100, 100))
    expect(on.block([30, 20], nameLayouts({ dy: 1, text: 'Hall', size: 3 }, []), [[0, 0], [60, 0], [60, 40], [0, 40]])).toEqual([30, 20])
  })
})

describe('floors', () => {
  it('show the stair on both: UP where it starts, and the opening it comes up through, DN', () => {
    const i = input(house())
    const ground = shown(draw(i, 'floor:level_ground').pg)
    const first = shown(draw(i, 'floor:level_first').pg)
    expect(ground).toContain('UP')
    expect(ground).not.toContain('DN')
    expect(first).toContain('DN')
    expect(first).not.toContain('UP')
  })

  it('have no page while nothing is drawn on them', () => {
    const p = house()
    const plan = { ...p, levels: [...p.levels, { id: 'level_attic', name: 'Attic', elevation: 6, height: 2.4 }] }
    const pdf = text(planSetPdf(input(plan)))
    expect(pdf).not.toContain('(Attic plan) Tj')
    expect(pdf.match(/\/Type \/Page /g)).toHaveLength(text(planSetPdf(input(p))).match(/\/Type \/Page /g)!.length)
  })
})

describe('the roof plan', () => {
  it('draws the higher roof over the lower one, whichever was added first', () => {
    const square = (x: number): [number, number][] => [[x, 0], [x + 9, 0], [x + 9, 9], [x, 9]]
    const roofs = (order: string[]) => {
      let p = house()
      for (const level of order) p = addRoof(p, level, square(level === 'level_first' ? 0 : 5), { type: 'hip', pitch: 22.5, overhang: 0.45 })
      return draw(input(p), 'roof').pg.content
    }
    const last = (s: string) => s.slice(s.lastIndexOf('0.93 0.93 0.94 rg\n')).split('\n').slice(1, 6).join()
    // The last filled outline is the first floor's, both ways round.
    expect(last(roofs(['level_first', 'level_ground']))).toBe(last(roofs(['level_ground', 'level_first'])))
  })

  it('keeps each roof’s notes off its ridge', () => {
    const p = addRoof(house(), 'level_first', [[0, 0], [12, 0], [12, 9], [0, 9]], { type: 'hip', pitch: 22.5, overhang: 0.45 })
    const { pg, view } = draw(input(p), 'roof')
    const ridge = view.P([6, 4.5])
    for (const w of pg.words) expect(w[1] < ridge[1] && w[3] > ridge[1] && w[0] < ridge[0] && w[2] > ridge[0]).toBe(false)
  })
})
