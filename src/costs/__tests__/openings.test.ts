// Windows and doors built up from what they are made of (src/costs/buildup/openings.ts), and
// electrical from its points (src/costs/buildup/electrical.ts): both worked out by hand on a
// made-up house, the components adding up, prices changed for a project, a project's own flat
// rate winning, and every other line left exactly as it was. Made-up houses only.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { levelSummaries } from '../../plan/keyNumbers'
import type { Opening, Plan } from '../../plan/model'
import { designQuantities, type DesignQuantities } from '../../plan/quantities'
import { box } from '../../plan/__tests__/fixtures'
import { parseProjectFile } from '../../share/project'
import { tradeOf } from '../buildup'
import { P as E } from '../buildup/electrical'
import { P } from '../buildup/openings'
import { estimate, type CostLine } from '../estimate'
import { emptyCosts, normalizeCosts, type CostsData } from '../model'
import { takeoffsFor } from '../takeoff'
import { pointsRoom, roomPoints, type ElectricalTakeoff } from '../takeoff/electrical'
import type { OpeningsTakeoff } from '../takeoff/openings'

const G = 'ground'

const opening = (id: string, wall: string, kind: Opening['kind'], offset: number, width: number, height: number, sill: number, style?: Opening['style']): Opening => ({
  id,
  wall,
  kind,
  offset,
  width,
  height,
  sill,
  flipHinge: false,
  flipSwing: false,
  ...(style ? { style } : {}),
})

/**
 * A made-up 10 x 8 m house, 2.7 m high: a living room on the west, a bathroom and a bedroom on the
 * east. Four windows (two sliding, an awning, one with no kind), a hinged and a pair of outside
 * doors, and inside a hinged door, a cavity slider, a pair of doors and a bifold. It isn't anyone's.
 */
function house(): Plan {
  return {
    version: 1,
    levels: [{ id: G, name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: [
      ...box(G, 'w', 0, 0, 10, 8),
      { id: 'i1', level: G, a: [6, 0], b: [6, 8], thickness: 0.09, kind: 'internal' },
      { id: 'i2', level: G, a: [6, 4], b: [10, 4], thickness: 0.09, kind: 'internal' },
    ],
    openings: [
      opening('win1', 'w_0', 'window', 2, 1.8, 1.2, 0.9, 'sliding'),
      opening('win2', 'w_0', 'window', 4.5, 1.8, 1.2, 0.9, 'sliding'),
      opening('win3', 'w_0', 'window', 8, 0.6, 0.6, 1.5, 'awning'),
      opening('win4', 'w_1', 'window', 6, 1.2, 1.2, 0.9),
      opening('front', 'w_2', 'door', 7, 0.92, 2.04, 0, 'hinged'),
      opening('french', 'w_3', 'door', 4, 1.64, 2.04, 0, 'double'),
      opening('d1', 'i1', 'door', 6, 0.82, 2.04, 0, 'hinged'),
      opening('d2', 'i1', 'door', 2, 0.82, 2.04, 0, 'sliding'),
      opening('d3', 'i2', 'door', 2, 1.64, 2.04, 0, 'double'),
      opening('d4', 'i2', 'door', 3.4, 0.9, 2.04, 0, 'bifold'),
    ],
    rooms: [
      { id: 'r1', level: G, name: 'Living', type: 'living', at: [3, 4] },
      { id: 'r2', level: G, name: 'Bathroom', type: 'bathroom', at: [8, 2] },
      { id: 'r3', level: G, name: 'Bedroom', type: 'bedroom', at: [8, 6] },
    ],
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
const windows = (choice: string): CostsData => ({ ...emptyCosts(), choices: { ...emptyCosts().choices, windows: choice } })
const materialsOf = (l: CostLine) => l.parts!.filter(c => c.kind === 'materials' && c.priceId !== P.sundries.id && c.priceId !== E.sundries.id).reduce((t, c) => t + c.amount, 0)

/** Each component is its quantity times its price, they add up to the line, and rate × qty is the estimate. */
function addsUp(l: CostLine) {
  for (const c of l.parts!) expect(c.amount, c.id).toBeCloseTo(c.qty * c.price, 9)
  expect(new Set(l.parts!.map(c => c.id)).size).toBe(l.parts!.length)
  expect(l.parts!.reduce((t, c) => t + c.amount, 0)).toBeCloseTo(l.estimate, 9)
  expect(l.rate! * l.qty).toBeCloseTo(l.estimate, 9)
  expect(l.parts!.at(-1)!.label).toBe('Fixings and sundries, 5% of the materials')
}

describe('the registry', () => {
  it('has windows and doors in the openings trade, and electrical as a trade of its own', () => {
    for (const r of ['win-aluminium', 'win-double', 'win-timber', 'door-external', 'door-internal'] as const) expect(tradeOf(r)?.id).toBe('openings')
    expect(tradeOf('electrical')?.id).toBe('electrical')
    // Garage doors and glass sliding doors stay flat.
    expect(tradeOf('door-garage')).toBeNull()
    expect(tradeOf('door-stacker')).toBeNull()
  })
})

describe('windows and doors, built up', () => {
  const plan = house()
  const q = quantities(plan)
  const t = q.takeoff!.openings as OpeningsTakeoff

  it('counts each window by its kind and size, the glass adding up to the windows line', () => {
    expect(t.windows.map(w => [w.style, w.styled])).toEqual([
      ['sliding', true],
      ['sliding', true],
      ['awning', true],
      ['sliding', false],
    ])
    expect(t.windows.reduce((s, w) => s + w.area, 0)).toBeCloseTo(q.windows.area, 9)
    expect(t.external.map(d => d.style).sort()).toEqual(['double', 'hinged'])
    expect(t.internal.map(d => d.style).sort()).toEqual(['bifold', 'double', 'hinged', 'sliding'])
  })

  it('aluminium windows, worked out by hand from the plan’s own numbers and the price list', () => {
    const l = line(estimate(q, emptyCosts()), 'windows')
    // Two 1.8 × 1.2 sliding, a 0.6 × 0.6 awning and a 1.2 × 1.2 with no kind (priced as sliding).
    const glass = 2 * 1.8 * 1.2 + 0.6 * 0.6 + 1.2 * 1.2
    const edge = 2 * 2 * (1.8 + 1.2) + 2 * (0.6 + 0.6) + 2 * (1.2 + 1.2)
    const materials = 2 * 130 + 150 + 130 + glass * 205 + 4 * 50 + edge * 1.1 * (12 + 5)
    const labour = 4 * 150
    expect(l.qty).toBeCloseTo(glass, 9)
    expect(l.estimate).toBeCloseTo(materials * 1.05 + labour, 6)
    // Pinned, worked on paper: 6.12 m² of glass over four windows, $2,353.64 of materials, $600 to fit,
    // $117.68 of sundries: $3,071, about $502 a m².
    expect(Math.round(l.estimate)).toBe(3071)
    addsUp(l)
    // Like windows go together, so the fold stays short; a window with no kind says how it is priced.
    expect(l.parts!.slice(0, 3).map(c => c.label)).toEqual(['2 sliding windows, 1.8 × 1.2 m', '1 window, 1.2 × 1.2 m, kind not set: priced as sliding', '1 awning window, 0.6 × 0.6 m'])
    expect(l.parts!.find(c => c.priceId === P.reveals.id)!.label).toBe('Timber reveals round 4 windows, with 10% waste')
  })

  it('a small window isn’t priced as a share of a big one', () => {
    // Each window whole: its part per window, its glass, a flyscreen, fitting, reveals and tape.
    const whole = (each: number, w: number, h: number) => each + w * h * 205 + 50 + 150 + 2 * (w + h) * 1.1 * 17
    const small = whole(150, 0.6, 0.6) / 0.36
    const big = whole(130, 1.8, 1.2) / 2.16
    expect(small).toBeGreaterThan(3 * big)
    // As the line has them.
    const l = line(estimate(q, emptyCosts()), 'windows')
    expect(l.parts!.find(c => c.priceId === P.aluAwning.id)!.amount).toBe(150)
  })

  it('double glazed adds the glass over single; timber has its own frames', () => {
    const alu = line(estimate(q, emptyCosts()), 'windows')
    const dbl = line(estimate(q, windows('double')), 'windows')
    expect(dbl.estimate - alu.estimate).toBeCloseTo(dbl.qty * 160 * 1.05, 6)
    const timber = line(estimate(q, windows('timber')), 'windows')
    expect(timber.parts!.map(c => c.priceId)).toEqual(expect.arrayContaining([P.timberSliding.id, P.timberAwning.id, P.timberArea.id]))
    expect(timber.parts!.map(c => c.priceId)).not.toContain(P.aluArea.id)
    addsUp(dbl)
    addsUp(timber)
  })

  it('internal doors: the door, frame, hinges, handle and hanging, sliders, pairs and bifolds as what they are', () => {
    const l = line(estimate(q, emptyCosts()), 'door-internal')
    expect(l.qty).toBe(4)
    // A hinged door, a cavity slider, a pair (two doors) and a bifold.
    const materials = 4 * 165 + 110 + 180 + 9 * 6 + 3 * 45 + 30 + 260 + 45 + 260
    const labour = 3 * 160 + 320 + 180
    expect(l.estimate).toBeCloseTo(materials * 1.05 + labour, 6)
    expect(Math.round(l.estimate)).toBe(2801)
    addsUp(l)
  })

  it('external doors: the door and frame, lock set, hinges, hanging and seals', () => {
    const l = line(estimate(q, emptyCosts()), 'door-external')
    expect(l.qty).toBe(2)
    const materials = 550 + 2 * 500 + 240 + 380 + 9 * 12 + 2 * 150 + 30 + 2 * 60
    const labour = 3 * 250
    expect(l.estimate).toBeCloseTo(materials * 1.05 + labour, 6)
    addsUp(l)
  })

  it('a finish level scales the finish prices only', () => {
    const mid = line(estimate(q, emptyCosts()), 'door-internal')
    const high = line(estimate(q, { ...emptyCosts(), choices: { ...emptyCosts().choices, finish: 'high' } }), 'door-internal')
    const door = (l: CostLine) => l.parts!.find(c => c.priceId === P.intDoor.id)!
    const hanging = (l: CostLine) => l.parts!.find(c => c.priceId === P.hanging.id)!
    expect(door(high).price).toBeCloseTo(165 * 1.75, 9)
    expect(hanging(high).price).toBe(160)
    expect(high.estimate).toBeGreaterThan(mid.estimate)
  })
})

describe('electrical, built up from its points', () => {
  const plan = house()
  const q = quantities(plan)
  const t = q.takeoff!.electrical as ElectricalTakeoff

  it('reads each room as the electrician counts it, by its type or else its name', () => {
    expect(pointsRoom({ name: 'Anything', type: 'rumpus' })).toBe('living')
    expect(pointsRoom({ name: 'Bed 2' })).toBe('bedroom')
    expect(pointsRoom({ name: 'Kitchen and living' })).toBe('kitchen')
    expect(pointsRoom({ name: 'Powder room' })).toBe('toilet')
    expect(pointsRoom({ name: 'Entry' })).toBe('hall')
    expect(pointsRoom({ name: 'Walk-in robe' })).toBe('small')
    expect(pointsRoom({ name: 'Double garage' })).toBe('garage')
    expect(pointsRoom({ name: 'Room 4' })).toBe('other')
    // A bigger room gets more power points.
    expect(roomPoints('bedroom', 25).power).toBe(roomPoints('bedroom', 11).power + 1)
  })

  it('worked out by hand from the plan’s own rooms and the price list', () => {
    const rooms = levelSummaries(plan)[0].rooms
    const area = (id: string) => rooms.find(r => r.room.id === id)!.area!
    const living = area('r1')
    const bath = area('r2')
    const bed = area('r3')
    // Living: 4 power points and 1 more each 10 m² over 15, a downlight each 4 m², 2 switches, a data and a TV point.
    const power = 4 + Math.floor((living - 15) / 10) + 2 + 3
    const lights = Math.round(living / 4) + Math.max(2, Math.round(bath / 3)) + Math.max(1, Math.round(bed / 4))
    const switches = 2 + 2 + 1
    const data = 2 + 1
    const fans = 1
    // One storey with a bedroom and a living room: one alarm outside the bedroom, one for the rest.
    const smoke = 2
    // An outside light at each of the two outside doorways, and two outside power points.
    const outside = 2 + 2
    const points = power + lights + switches + data + fans + smoke + outside
    expect(t.power).toBe(power)
    expect(t.lights).toBe(lights)
    expect(t.smokeAlarms).toBe(smoke)
    // Hot water and one air conditioner (none drawn); no kitchen, so no oven or cooktop.
    expect(t.circuits).toEqual({ oven: 0, cooktop: 0, hotWater: 1, airCon: 1 })
    const materials = power * 18 + lights * 30 + switches * 14 + data * 22 + fans * 150 + smoke * 70 + 2 * 60 + 2 * 45 + points * 10 * 1.1 * 2.2 + 2 * 120 + 1000
    const labour = points * 70 + 2 * 200 + 600 + 3050
    const l = line(estimate(q, emptyCosts()), 'electrical')
    expect(l.qty).toBeCloseTo(q.floorArea, 9)
    expect(l.estimate).toBeCloseTo(materials * 1.05 + labour, 6)
    // Pinned: 46 points on a 10 x 8 m house come to $11,247, of which $4,650 is the switchboard
    // and the mains from the street, which any house has once.
    expect(points).toBe(46)
    expect(Math.round(l.estimate)).toBe(11247)
    addsUp(l)
  })

  it('a price changed for the project moves only what uses it', () => {
    const before = line(estimate(q, emptyCosts()), 'electrical')
    const after = line(estimate(q, { ...emptyCosts(), prices: { [E.point.id]: 80 } }), 'electrical')
    const points = before.parts!.find(c => c.priceId === E.point.id)!.qty
    expect(after.estimate - before.estimate).toBeCloseTo(points * 10, 6)
    expect(materialsOf(after)).toBeCloseTo(materialsOf(before), 9)
  })

  it('a flat rate the project changed keeps the line flat at it, and says so', () => {
    const l = line(estimate(q, { ...emptyCosts(), rates: { electrical: 120 } }), 'electrical')
    expect(l.parts).toBeUndefined()
    expect(l.ownRate).toBe(true)
    expect(l.estimate).toBeCloseTo(120 * l.qty, 9)
    const w = line(estimate(q, { ...emptyCosts(), rates: { 'win-aluminium': 800 } }), 'windows')
    expect(w.parts).toBeUndefined()
    expect(w.ownRate).toBe(true)
  })

  it('keeps the trade’s prices with the project', () => {
    const data: CostsData = { ...emptyCosts(), prices: { [E.mains.id]: 4000, [P.hanging.id]: 180 } }
    expect(normalizeCosts(JSON.parse(JSON.stringify(data)))).toEqual(data)
  })
})

describe('nothing else moves', () => {
  const OURS = ['windows', 'door-external', 'door-internal', 'electrical']
  /** The lines priced on the total (margin, contingency, fees on the work) follow it. */
  const ON_TOTAL = ['margin', 'contingency', 'da-fee', 'lsl', 'contribution']
  const others = (e: ReturnType<typeof estimate>) =>
    e.lines.filter(l => !OURS.includes(l.id) && !ON_TOTAL.includes(l.id)).map(({ id, qty, rate, estimate, amount, materials, labour, parts }) => ({ id, qty, rate, estimate, amount, materials, labour, parts }))

  it('on the example house and the made-up one, for every windows choice and builder', () => {
    const example = parseProjectFile(exampleProjectText())
    for (const plan of [example.plan, house()]) {
      const flat = designQuantities(plan, null, [])
      const all = { ...flat, takeoff: takeoffsFor(plan, flat) }
      // Every trade but these two, so the lines outside them are as they were.
      const without = { ...all, takeoff: { ...all.takeoff, openings: null, electrical: null } }
      for (const choice of ['aluminium', 'double', 'timber'])
        for (const who of ['builder', 'owner'] as const) {
          const data = { ...windows(choice), who }
          const a = estimate(without, data)
          const b = estimate(all, data)
          expect(others(b)).toEqual(others(a))
          for (const id of OURS) if (line(b, id).qty > 0) expect(line(b, id).parts, id).toBeDefined()
        }
    }
  })
})
