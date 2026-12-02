// Lines built up from what they are made of (src/costs/buildup): the registry of trades, the outside walls worked out by hand on a made-up house, a quote and a project's own flat
// rate winning, prices changed for a project, and every other line left exactly as it was.
// Made-up houses only.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import type { Plan } from '../../plan/model'
import { designQuantities, type DesignQuantities } from '../../plan/quantities'
import { box } from '../../plan/__tests__/fixtures'
import { parseProjectFile } from '../../share/project'
import { TRADES, tradeOf } from '../buildup'
import { masonryInsideFace, P } from '../buildup/cladding'
import { choiceDeltas, estimate, type CostLine } from '../estimate'
import { choiceMovesText } from '../format'
import { emptyCosts, normalizeCosts, type CostsData } from '../model'
import { isPriceId, PRICE_SOURCES, priceFor, STARTING_PRICES } from '../prices'
import { STARTING_RATES, SOURCES } from '../rates'
import { takeoffsFor } from '../takeoff'
import type { CladdingTakeoff } from '../takeoff/cladding'

const G = 'ground'

/** A 10 x 8 m box of 270 mm outside walls, 2.7 m high, with a 1.8 x 1.2 m window and a 0.92 x 2.04 m door; `south` sets the south wall's thickness. */
function house(south = 0.27, all?: number): Plan {
  const walls = box(G, 'w', 0, 0, 10, 8).map(w => ({ ...w, thickness: all ?? (w.id === 'w_0' ? south : 0.27) }))
  return {
    version: 1,
    levels: [{ id: G, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls,
    openings: [
      { id: 'win', wall: 'w_0', kind: 'window', offset: 3, width: 1.8, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false },
      { id: 'door', wall: 'w_2', kind: 'door', offset: 5, width: 0.92, height: 2.04, sill: 0, flipHinge: false, flipSwing: false },
    ],
    rooms: [{ id: 'r', level: G, name: 'Living', at: [5, 4] }],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 1000, n: 1000, rotation: 0, ffl: 50 },
  }
}

/** The design's quantities with each trade's take-off, as the estimate has them. */
function quantities(plan: Plan): DesignQuantities {
  const q = designQuantities(plan, null, [])
  return { ...q, takeoff: takeoffsFor(plan, q) }
}

const line = (e: ReturnType<typeof estimate>, id: string) => e.lines.find(l => l.id === id)!
const walls = (choice: string): CostsData => ({ ...emptyCosts(), choices: { ...emptyCosts().choices, walls: choice } })
const amountOf = (l: CostLine, priceId: string) => l.parts!.filter(c => c.priceId === priceId).reduce((t, c) => t + c.amount, 0)

describe('the registry', () => {
  it('has every trade the brief names, each in its own file, each built up', () => {
    expect(TRADES.map(t => t.id).sort()).toEqual(['cladding', 'electrical', 'frame', 'linings', 'openings', 'roof', 'slab', 'wetrooms'])
    for (const t of TRADES) {
      expect(t.rates.length, t.id).toBeGreaterThan(0)
      expect(t.prices.length, t.id).toBeGreaterThan(0)
    }
    expect(tradeOf('wall-brick')?.id).toBe('cladding')
    expect(tradeOf('roof-colorbond')?.id).toBe('roof')
    // A rate belongs to one trade at most.
    const rates = TRADES.flatMap(t => t.rates)
    expect(new Set(rates).size).toBe(rates.length)
  })

  it('gives every price its own id, a unit, a kind and a source: a page opened, or a rough figure said plainly', () => {
    const ids = STARTING_PRICES.map(p => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    const pages = [...SOURCES, ...PRICE_SOURCES].map(s => s.url)
    for (const p of STARTING_PRICES) {
      expect(isPriceId(p.id)).toBe(true)
      expect(p.price, p.id).toBeGreaterThan(0)
      expect(['materials', 'labour']).toContain(p.kind)
      // A rough figure says so; any other names a page in the sources list.
      if (!p.source.startsWith('Rough figure')) expect(pages.some(u => p.source.includes(nameOf(u))), p.id).toBe(true)
    }
    // A share is a share.
    for (const p of STARTING_PRICES.filter(p => p.unit === 'share')) expect(p.price).toBeLessThan(1)
    // No price id is also a rate id.
    expect(ids.filter(id => STARTING_RATES.some(r => r.id === id))).toEqual([])
  })
})

/** The publisher a source page is named by in a price's words. */
function nameOf(url: string): string {
  if (url.includes('whatsthedamage')) return 'What’s the Damage'
  if (url.includes('jameshardie')) return 'James Hardie'
  if (url.includes('airtasker')) return 'Airtasker'
  if (url.includes('archipro')) return 'ArchiPro'
  if (url.includes('blacktownbuildingsupplies')) return 'Blacktown Building Supplies'
  if (url.includes('bunnings')) return 'Bunnings'
  if (url.includes('canterburytimbers')) return 'Canterbury Timbers'
  if (url.includes('idlvr')) return 'Trade Centre'
  if (url.includes('iseekplant')) return 'iSeekPlant'
  if (url.includes('oneflare')) return 'Oneflare'
  if (url.includes('thequoteyard')) return 'Quote Yard'
  if (url.includes('yellowpages')) return 'Yellow Pages'
  return url
}

describe('the outside walls, built up', () => {
  const plan = house()
  const q = quantities(plan)
  const t = q.takeoff!.cladding as CladdingTakeoff

  it('count what the walls lines use, so the line’s quantity is as before', () => {
    const flat = estimate(designQuantities(plan, null, []), emptyCosts())
    const built = estimate(q, emptyCosts())
    expect(line(built, 'cladding').qty).toBe(line(flat, 'cladding').qty)
    expect(t.all.net).toBeCloseTo(q.walls.net, 9)
    expect(t.all.base).toBeCloseTo(q.walls.perimeter, 9)
    // Four corners up 2.7 m; two openings, their widths and their edges all round.
    expect(t.all.corners).toBeCloseTo(4 * 2.7, 9)
    expect(t.all.openings).toEqual({ count: 2, width: 1.8 + 0.92, edge: expect.closeTo(2 * (1.8 + 1.2) + 2 * (0.92 + 2.04), 9) })
  })

  it('brick veneer, worked out by hand from the plan’s own numbers and the price list', () => {
    const l = line(estimate(q, emptyCosts()), 'cladding')
    const a = q.walls.net
    const base = q.walls.perimeter
    const laid = (a * 50) / 1000
    const bought = laid * 1.05
    const byHand = {
      bricks: bought * 1300,
      mortar: bought * (0.5 * 120 + 6 * 12 + 2.5 * 18),
      ties: a * 3 * 0.45,
      laying: laid * 1725,
      lintels: (1.8 + 0.3 + 0.92 + 0.3) * 55,
      cleaning: a * 6,
      wrap: a * 1.1 * 3.5,
      batts: a * 1.05 * 10,
      fitting: a * 5,
      base: base * 8,
      openings: 2 * 30,
    }
    const materials = byHand.bricks + byHand.mortar + byHand.ties + byHand.lintels + byHand.wrap + byHand.batts + byHand.base + byHand.openings
    const total = Object.values(byHand).reduce((x, y) => x + y, 0) + materials * 0.05
    expect(l.estimate).toBeCloseTo(total, 6)
    expect(amountOf(l, P.laying.id)).toBeCloseTo(byHand.laying, 6)
    expect(amountOf(l, P.sundries.id)).toBeCloseTo(materials * 0.05, 6)
    // Pinned, worked on paper: 96.08 m² of wall (37.08 m round the outside × 2.7 m, less 4.04 m² of
    // openings) is 4,804 bricks laid ($8,287 to lay), 5,044 bought ($6,557), and comes to $19,316,
    // about $201 a m².
    expect(q.walls.net).toBeCloseTo(96.0792, 4)
    expect(q.walls.perimeter).toBeCloseTo(37.08, 4)
    expect(Math.round(l.estimate)).toBe(19317)
    expect(l.rate! * l.qty).toBeCloseTo(l.estimate, 9)
    expect(l.rate!).toBeGreaterThan(180)
    expect(l.rate!).toBeLessThan(230)
    // Each component's amount is its quantity times its price, and they add up to the line.
    for (const c of l.parts!) expect(c.amount).toBeCloseTo(c.qty * c.price, 9)
    expect(l.parts!.reduce((x, c) => x + c.amount, 0)).toBeCloseTo(l.estimate, 9)
    // The waste is in the quantity, and said.
    expect(l.parts!.find(c => c.priceId === P.faceBricks.id)!.label).toBe('Face bricks, about 50 a m², with 5% waste')
    expect(l.parts!.at(-1)!.label).toBe('Fixings and sundries, 5% of the materials')
  })

  it('splits materials and labour from its components, for an owner-builder', () => {
    const e = estimate(q, { ...emptyCosts(), who: 'owner' })
    const l = line(e, 'cladding')
    const labour = l.parts!.filter(c => c.kind === 'labour').reduce((x, c) => x + c.amount, 0)
    expect(l.labour).toBeCloseTo(labour, 6)
    expect(l.materials).toBeCloseTo(l.estimate - labour, 6)
  })

  it('weatherboard and fibre cement: boards or sheets, battens only under sheets, paint and trims', () => {
    for (const [choice, cladding, battens] of [
      ['weatherboard', P.boards.id, false],
      ['fibre-cement', P.sheets.id, true],
    ] as const) {
      const l = line(estimate(q, walls(choice)), 'cladding')
      const ids = l.parts!.map(c => c.priceId)
      expect(ids).toContain(cladding)
      expect(ids.includes(P.battens.id)).toBe(battens)
      expect(ids).toEqual(expect.arrayContaining([P.trims.id, P.paint.id, P.painting.id, P.wrap.id, P.batts.id]))
      expect(ids).not.toContain(P.faceBricks.id)
      expect(amountOf(l, P.trims.id)).toBeCloseTo((t.all.corners + t.all.openings.edge) * 1.1 * 9, 6)
      expect(amountOf(l, P.paint.id)).toBeCloseTo(((q.walls.net * 3) / 14) * 1.05 * 30, 6)
    }
  })

  it('double brick: two skins, lintels for each, rendered inside, no wrap', () => {
    const l = line(estimate(q, walls('double-brick')), 'cladding')
    const ids = l.parts!.map(c => c.priceId)
    expect(ids).toEqual(expect.arrayContaining([P.faceBricks.id, P.commonBricks.id, P.cavityInsulation.id, P.renderMaterials.id, P.renderLabour.id]))
    expect(ids).not.toContain(P.wrap.id)
    expect(amountOf(l, P.lintels.id)).toBeCloseTo(2 * (1.8 + 0.3 + 0.92 + 0.3) * 55, 6)
    expect(amountOf(l, P.laying.id)).toBeCloseTo(2 * ((q.walls.net * 50) / 1000) * 1725, 6)
    // For the linings trade: the inside face that gets no plasterboard.
    expect(masonryInsideFace(t, { walls: 'double-brick' })).toBeCloseTo(q.walls.net, 9)
    expect(masonryInsideFace(t, { walls: 'brick' })).toBe(0)
  })

  it('walls drawn as masonry: their own line built up as double brick, the rest as picked', () => {
    const mq = quantities(house(0.3))
    const mt = mq.takeoff!.cladding as CladdingTakeoff
    const e = estimate(mq, emptyCosts())
    const mas = line(e, 'cladding-masonry')
    const rest = line(e, 'cladding')
    expect(mas.parts!.map(c => c.priceId)).toContain(P.commonBricks.id)
    expect(rest.parts!.map(c => c.priceId)).not.toContain(P.commonBricks.id)
    // The window is in the masonry wall, the door in another.
    expect(mt.masonry.openings.count).toBe(1)
    expect(mt.clad.openings.count).toBe(1)
    expect(mt.masonry.base + mt.clad.base).toBeCloseTo(mq.walls.perimeter, 9)
    expect(masonryInsideFace(mt, { walls: 'brick' })).toBeCloseTo(mq.walls.masonry!.net, 9)
  })
})

describe('old choices win', () => {
  const q = quantities(house())

  it('a quote replaces the line, and its materials share is its components’', () => {
    const quotes = { cladding: { amount: 30000, from: 'A bricklayer', date: '2026-12-01' } }
    const l = line(estimate(q, { ...emptyCosts(), quotes }), 'cladding')
    expect(l.amount).toBe(30000)
    expect(l.parts).toBeDefined()
    expect(l.materials / l.amount).toBeCloseTo(l.share, 9)
    expect(l.share).toBeCloseTo(l.parts!.filter(c => c.kind === 'materials').reduce((x, c) => x + c.amount, 0) / l.estimate, 9)
  })

  it('a flat rate the project changed keeps the line flat at it, and says so', () => {
    const l = line(estimate(q, { ...emptyCosts(), rates: { 'wall-brick': 300 } }), 'cladding')
    expect(l.parts).toBeUndefined()
    expect(l.ownRate).toBe(true)
    expect(l.rate).toBe(300)
    expect(l.estimate).toBeCloseTo(300 * l.qty, 9)
    // Another wall's rate changed leaves this one built up.
    expect(line(estimate(q, { ...emptyCosts(), rates: { 'wall-weatherboard': 300 } }), 'cladding').parts).toBeDefined()
  })

  it('a price changed for the project moves only what uses it', () => {
    const before = line(estimate(q, emptyCosts()), 'cladding')
    const after = line(estimate(q, { ...emptyCosts(), prices: { [P.laying.id]: 2000 } }), 'cladding')
    const laid = (q.walls.net * 50) / 1000
    expect(after.estimate - before.estimate).toBeCloseTo(laid * (2000 - 1725), 6)
  })
})

describe('nothing else moves', () => {
  /** Every line but the walls, as the CSV and the screen read them. */
  const others = (e: ReturnType<typeof estimate>) => e.lines.filter(l => !l.id.startsWith('cladding') && !l.id.startsWith('floor-') && !['linings', 'fix-out', 'roof'].includes(l.id)).map(({ id, qty, rate, estimate, amount, materials, labour }) => ({ id, qty, rate, estimate, amount, materials, labour }))

  it('on the example house and a box, for every walls choice and builder', () => {
    const example = parseProjectFile(exampleProjectText())
    for (const plan of [example.plan, house(), house(0.3)]) {
      const flat = designQuantities(plan, null, [])
      // The walls' take-off alone: the other trades' lines move with theirs (their own tests).
      const q = { ...flat, takeoff: { cladding: takeoffsFor(plan, flat).cladding } }
      for (const choice of ['brick', 'weatherboard', 'fibre-cement', 'double-brick'])
        for (const who of ['builder', 'owner'] as const) {
          const data = { ...walls(choice), who }
          // Other trades' take-offs left in, so only the walls' is taken away.
          const a = estimate({ ...q, takeoff: { ...q.takeoff, cladding: null } }, data)
          const b = estimate(q, data)
          // The lines priced on the total (margin, contingency, fees on the work) follow it; the rest are identical.
          const kept = (e: ReturnType<typeof estimate>) => others(e).filter(l => !['margin', 'contingency', 'da-fee', 'lsl', 'contribution'].includes(l.id))
          expect(kept(b)).toEqual(kept(a))
          expect(line(b, 'cladding').parts).toBeDefined()
        }
    }
  })

  it('without take-offs (quantities made before them) every line is flat, as before', () => {
    const e = estimate(designQuantities(house(), null, []), emptyCosts())
    expect(e.lines.some(l => l.parts || l.ownRate)).toBe(false)
  })
})

describe('the note under Walls', () => {
  // The example house with every trade's take-off: Double brick leaves out the outside walls' frames and plasterboard too.
  const q = quantities(parseProjectFile(exampleProjectText()).plan)
  const quoted = (id: string, amount: number): CostsData => ({ ...emptyCosts(), quotes: { [id]: { amount, from: 'A trade', date: '2026-12-01' } } })

  it('names the other lines an option changes, from what each option does to the estimate', () => {
    const d = choiceDeltas(q, emptyCosts())
    expect(d.walls.weatherboard.lines).toEqual(['cladding'])
    expect([...d.walls['double-brick'].lines].sort()).toEqual(['cladding', 'frame', 'linings'])
    expect(d.frame.steel.lines).toEqual(['frame'])
    expect(choiceMovesText('walls', estimate(q, emptyCosts()), d.walls)).toBe('Double brick also changes the wall frames and the linings.')
    expect(choiceMovesText('frame', estimate(q, emptyCosts()), d.frame)).toBe('')
    // With Double brick picked, every other option puts them back.
    const dbl = walls('double-brick')
    expect(choiceMovesText('walls', estimate(q, dbl), choiceDeltas(q, dbl).walls)).toBe('The other options also change the wall frames and the linings.')
  })

  it('says only part is quoted when the outside walls are, since Double brick still moves the frames and linings', () => {
    const data = quoted('cladding', 50000)
    const d = choiceDeltas(q, data)
    expect(Math.round(d.walls.weatherboard.total)).toBe(0)
    expect(d.walls['double-brick'].total).toBeLessThan(-40000)
    expect(choiceMovesText('walls', estimate(q, data), d.walls)).toBe('Double brick also changes the wall frames and the linings. Part is quoted, so a change here doesn’t move the quote.')
    // A roof quote is all the roof choice moves.
    const roof = quoted('roof', 40000)
    expect(choiceMovesText('roof', estimate(q, roof), choiceDeltas(q, roof).roof)).toBe('It is quoted, so a change here doesn’t move the quote.')
  })
})

describe('prices kept with the project', () => {
  it('reads a project’s changed prices, dropping what isn’t one, and an old project has none', () => {
    const raw = { ...emptyCosts(), prices: { [P.laying.id]: 2000, [P.sundries.id]: 0.08, 'clad-bogus': 5, [P.ties.id]: -1, [P.cement.id]: 'x' } }
    expect(normalizeCosts(raw).prices).toEqual({ [P.laying.id]: 2000, [P.sundries.id]: 0.08 })
    // A share over the whole is no share.
    expect(normalizeCosts({ ...emptyCosts(), prices: { [P.sundries.id]: 5 } }).prices).toBeUndefined()
    const old = normalizeCosts(JSON.parse(JSON.stringify({ ...emptyCosts(), rates: { cut: 60 } })))
    expect(old).toEqual({ ...emptyCosts(), rates: { cut: 60 } })
    expect('prices' in old).toBe(false)
    expect(priceFor(old, P.laying.id)).toBe(1725)
    expect(priceFor(normalizeCosts(raw), P.laying.id)).toBe(2000)
  })

  it('round trips through the saved shape', () => {
    const data: CostsData = { ...emptyCosts(), prices: { [P.faceBricks.id]: 1450 } }
    expect(normalizeCosts(JSON.parse(JSON.stringify(data)))).toEqual(data)
  })
})
