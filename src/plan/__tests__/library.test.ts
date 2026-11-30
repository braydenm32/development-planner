// The library pieces (kitchen run, island, vanities, showers, baths, laundry tubs, tanks, hot
// water, a split system's outdoor unit, alfresco and pergola): their settings, the Type swap, what
// a tank holds, what the estimate counts, and the stacker door. Uses the made-up garage plan only.

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { estimate } from '../../costs/estimate'
import { emptyCosts } from '../../costs/model'
import { rateInfo } from '../../costs/rates'
import { TankOffer } from '../../drainage/TankOffer'
import type { Vec2 } from '../../lib/geom'
import { CATALOG, catalogItem, familyOf, furnitureContains, furnitureSolids, furnitureSymbol, mirrored, newFurniture, optionsOf, setFurnitureKind, setFurnitureOption, usualSize } from '../furniture'
import { insideHouse, libraryQuantities, planHotWater, planTanks, tankHeightFor, tankLitres } from '../library'
import { normalizePlan, type Furniture, type Opening, type Plan } from '../model'
import { onSwing } from '../openingHit'
import { openingDetail } from '../openingDetail'
import { isGlassDoor, openingName, setOpeningStyle, slidesInWall, stackerPanels, styleSymbol } from '../openingStyles'
import { designQuantities } from '../quantities'
import { garageFloor } from './fixtures'

const L = 'level_ground'
const piece = (kind: string, at: Vec2 = [4, 4], rotation = 0): Furniture => newFurniture(kind, L, at, rotation)!
const withPieces = (...fs: Furniture[]): Plan => ({ ...normalizePlan(garageFloor()), furniture: fs })
const only = (p: Plan) => p.furniture[0]

/** Every combination of a piece's settings. */
function combos(kind: string): Record<string, string | boolean>[] {
  let out: Record<string, string | boolean>[] = [{}]
  for (const o of catalogItem(kind)!.options ?? []) out = out.flatMap(c => (o.choices ? o.choices.map(x => x.id) : [true, false]).map(v => ({ ...c, [o.key]: v })))
  return out
}

describe('the library pieces', () => {
  const KINDS = ['kitchen-run', 'island', 'vanity', 'vanity-double', 'shower', 'shower-1200', 'bath', 'bath-freestanding', 'tub', 'tub-bench', 'tank', 'tank-slimline', 'hwu-storage', 'hwu-heat-pump', 'ac-outdoor', 'alfresco', 'pergola']

  it('are all in the catalogue at their usual Australian sizes', () => {
    for (const k of KINDS) expect(catalogItem(k), k).toBeDefined()
    expect(catalogItem('kitchen-run')!.size).toEqual([3.6, 0.6, 2.1])
    expect(catalogItem('vanity-double')!.size[0]).toBe(1.5)
    expect(catalogItem('shower-1200')!.size.slice(0, 2)).toEqual([1.2, 0.9])
    expect(catalogItem('tank-slimline')!.size).toEqual([2.4, 0.8, 1.8])
    expect(catalogItem('ac-outdoor')!.size).toEqual([0.85, 0.32, 0.65])
    expect(catalogItem('alfresco')!.size).toEqual([4, 3.5, 2.85])
    // A piece's catalogue size is its usual size with nothing set.
    for (const c of CATALOG) expect(usualSize(c), c.key).toEqual(c.size)
  })

  it('draw and build inside their footprint with every setting', () => {
    for (const k of KINDS)
      for (const opts of combos(k)) {
        const f = { ...piece(k, [5, 5], 30), opts }
        const grown = { ...f, width: f.width + 0.002, depth: f.depth + 0.002 }
        for (const part of furnitureSymbol(f).parts) for (const p of part.pts) expect(furnitureContains(grown, p), `${k} ${JSON.stringify(opts)}`).toBe(true)
        for (const s of furnitureSolids(f)) {
          expect(s.z0, k).toBeGreaterThanOrEqual(0)
          expect(s.z1, k).toBeLessThanOrEqual(f.height + 1e-9)
          expect(s.z1, k).toBeGreaterThan(s.z0)
          for (const p of s.pts) expect(furnitureContains(grown, p), `${k} solid`).toBe(true)
        }
      }
  })

  it('draws what is overhead dashed: a kitchen run’s wall cupboards, an alfresco’s and a pergola’s roof', () => {
    const dashed = (f: Furniture) => furnitureSymbol(f).parts.filter(p => p.dashed).length
    expect(dashed(piece('kitchen-run'))).toBe(1)
    expect(dashed({ ...piece('kitchen-run'), opts: { overheads: false } })).toBe(0)
    expect(dashed(piece('alfresco'))).toBeGreaterThan(0)
    // A pergola's rafters, one every 600 or so, and its outline.
    expect(dashed(piece('pergola'))).toBe(Math.round(4 / 0.6) - 1 + 1)
    // Dashed parts are lines, never filled: the floor under them still shows.
    for (const k of ['kitchen-run', 'alfresco', 'pergola']) for (const p of furnitureSymbol(piece(k)).parts) if (p.dashed) expect(p.closed).toBe(false)
  })

  it('takes a piece’s settings from the catalogue until it has its own', () => {
    expect(optionsOf(catalogItem('shower'))).toEqual({ screen: 'front' })
    expect(optionsOf(catalogItem('shower'), { screen: 'nonsense' })).toEqual({ screen: 'front' })
    expect(optionsOf(catalogItem('island'), { seats: true })).toEqual({ seats: true, sink: false })
    // A corner screen is one more glass panel than a front one; none has neither.
    const glass = (screen: string) => furnitureSolids({ ...piece('shower'), opts: { screen } }).length
    expect(glass('corner') - glass('front')).toBe(1)
    expect(glass('front') - glass('none')).toBe(1)
  })

  it('puts stools under an island’s overhang when it has seats, one every 600 or so', () => {
    const f = piece('island')
    const circles = (x: Furniture) => furnitureSymbol(x).parts.filter(p => p.closed && p.pts.length === 24).length
    expect(circles(f)).toBe(0)
    expect(circles({ ...f, opts: { seats: true } })).toBe(3)
    expect(furnitureSolids({ ...f, opts: { seats: true } })).toHaveLength(2 + 3)
  })

  it('changes a setting as one step, and the size with it while it’s at the usual size', () => {
    const p = withPieces({ ...piece('kitchen-run'), id: 'k' })
    const low = setFurnitureOption(p, 'k', 'overheads', false)
    expect(only(low)).toMatchObject({ opts: { overheads: false }, height: 0.9, width: 3.6 })
    // Back to the catalogue's setting: nothing of its own is kept.
    const back = setFurnitureOption(low, 'k', 'overheads', true)
    expect(only(back).opts).toBeUndefined()
    expect(only(back).height).toBe(2.1)
    // A height that was typed stays.
    const typed = { ...p, furniture: [{ ...only(p), height: 2.4 }] }
    expect(only(setFurnitureOption(typed, 'k', 'overheads', false)).height).toBe(2.4)
    // A setting the piece hasn't got changes nothing.
    expect(setFurnitureOption(p, 'k', 'colour', 'red')).toBe(p)
  })

  it('swaps a piece for another of its family where it stands, its back kept to the wall', () => {
    expect(familyOf(catalogItem('tank')).map(c => c.key)).toEqual(['tank', 'tank-slimline'])
    expect(familyOf(catalogItem('bed-queen'))).toEqual([])
    const p = withPieces({ ...piece('tank', [12, 4]), id: 't' })
    const slim = only(setFurnitureKind(p, 't', 'tank-slimline'))
    expect(slim).toMatchObject({ kind: 'tank-slimline', width: 2.4, depth: 0.8, height: 1.8, ground: { sits: 'above' } })
    // Its back (+y at no turn) stays where it was.
    expect(slim.at[1] + slim.depth / 2).toBeCloseTo(4 + 1.85 / 2, 9)
    // A typed size stays; a mirror goes on a kind with no hands; a kind of another family is refused.
    const typed = { ...p, furniture: [{ ...only(p), width: 2, depth: 2 }] }
    expect(only(setFurnitureKind(typed, 't', 'tank-slimline'))).toMatchObject({ width: 2, depth: 2 })
    const bath = withPieces({ ...mirrored(piece('bath')), id: 'b' })
    expect(only(setFurnitureKind(bath, 'b', 'bath-freestanding')).mirrored).toBe(true)
    const vanity = withPieces({ ...piece('vanity'), id: 'v' })
    expect(setFurnitureKind(vanity, 'v', 'tank')).toBe(vanity)
    expect(only(setFurnitureKind(vanity, 'v', 'vanity-double')).width).toBe(1.5)
  })

  it('knows what a tank holds from its size, and the height that holds a given amount', () => {
    expect(tankLitres(piece('tank'))).toBe(5000)
    expect(tankLitres(piece('tank-slimline'))).toBe(3000)
    expect(tankLitres(piece('hwu-storage'))).toBe(0)
    const f = piece('tank')
    expect(tankLitres({ ...f, height: tankHeightFor(f, 3000) })).toBe(3000)
    expect(planTanks(withPieces(piece('tank'), piece('tank-slimline'), piece('bed-queen')))).toMatchObject({ count: 2, litres: 8000 })
  })

  it('offers the drawn tank’s size to Stormwater and BASIX, and says when it’s in use', () => {
    const p = withPieces(piece('tank', [12, 4]))
    expect(renderToStaticMarkup(createElement(TankOffer, { plan: p }))).toContain('Use 5,000 L')
    expect(renderToStaticMarkup(createElement(TankOffer, { plan: { ...p, stormwater: { tankLitres: 2000 } } }))).toContain('not the 2,000 L here')
    expect(renderToStaticMarkup(createElement(TankOffer, { plan: { ...p, stormwater: { tankLitres: 5000 } } }))).toContain('That’s what the plan’s tank holds')
    expect(renderToStaticMarkup(createElement(TankOffer, { plan: withPieces() }))).toBe('')
    expect(planHotWater(withPieces(piece('hwu-heat-pump')))).toBe('heat-pump')
    expect(planHotWater(withPieces(piece('hwu-storage')))).toBe('electric-storage')
    expect(planHotWater(withPieces())).toBeNull()
  })

  it('tells an outdoor unit inside the house from one outside it', () => {
    const p = withPieces()
    expect(insideHouse(p, piece('ac-outdoor', [7.7, 1.6]))).toBe(true)
    expect(insideHouse(p, piece('ac-outdoor', [11, 6]))).toBe(false)
  })

  it('prices tanks, heat pumps, air conditioners, alfrescos and pergolas, but not what a kitchen or bathroom’s rate covers', () => {
    const p = withPieces(
      piece('tank', [12, 4]),
      piece('hwu-heat-pump', [12, 8]),
      piece('hwu-storage', [12, 9]),
      piece('ac-outdoor', [11, 6]),
      piece('alfresco', [5, 14]),
      { ...piece('pergola', [3, 18]), opts: { cover: 'clear' } },
      piece('kitchen-run', [7, 2]),
      piece('vanity-double', [7, 3]),
    )
    const lib = libraryQuantities(p)
    expect(lib.tanks).toMatchObject({ count: 1, litres: 5000 })
    expect(lib.heatPumps.count).toBe(1)
    expect(lib.airCon.count).toBe(1)
    expect(lib.alfresco).toMatchObject({ count: 1, area: 14, lined: { count: 1, area: 14 } })
    expect(lib.pergola).toMatchObject({ count: 1, area: 12, clear: { count: 1, area: 12 } })
    const e = estimate(designQuantities(p, null, []), emptyCosts())
    const line = (id: string) => e.lines.find(l => l.id === id)
    const R = (id: Parameters<typeof rateInfo>[0]) => rateInfo(id).rate
    expect(line('rain-tank')).toMatchObject({ qty: 1, estimate: R('rain-tank'), from: '1 tank, 5,000 L', target: { kind: 'furniture' } })
    expect(line('hot-water-heat-pump')).toMatchObject({ qty: 1 })
    expect(line('air-con')).toMatchObject({ qty: 1, label: 'Split-system air conditioner' })
    expect(line('alfresco')).toMatchObject({ qty: 14, estimate: 14 * R('alfresco') })
    expect(line('alfresco-ceiling')).toMatchObject({ qty: 14 })
    expect(line('pergola')).toMatchObject({ qty: 12 })
    expect(line('pergola-cover')).toMatchObject({ qty: 12 })
    // Every new rate is marked as a rough figure.
    for (const id of ['rain-tank', 'hot-water-heat-pump', 'air-con', 'alfresco', 'alfresco-ceiling', 'pergola', 'pergola-cover', 'door-stacker'] as const) expect(rateInfo(id).source, id).toMatch(/^Rough figure/)
    // Nothing drawn, no lines.
    const bare = estimate(designQuantities(withPieces(), null, []), emptyCosts())
    expect(bare.lines.filter(l => ['rain-tank', 'air-con', 'alfresco', 'pergola', 'hot-water-heat-pump'].includes(l.id))).toEqual([])
  })
})

describe('a stacker door', () => {
  const stacker = (n: 2 | 3 | 4, width = 3.3): Opening => ({ id: 'st', wall: 'east', kind: 'door', offset: 7, width, height: 2.1, sill: 0, flipHinge: false, flipSwing: false, style: `stacker-${n}` })

  it('comes in 2, 3 and 4 panels, named for the schedule, glass by default', () => {
    expect([2, 3, 4].map(n => openingName(stacker(n as 2)))).toEqual(['Stacker door (2 panels)', 'Stacker door (3 panels)', 'Stacker door (4 panels)'])
    expect(isGlassDoor(stacker(3))).toBe(true)
    expect(isGlassDoor({ ...stacker(3), glazed: false })).toBe(false)
    expect(stackerPanels('stacker-4')).toBe(4)
    expect(stackerPanels('sliding')).toBe(0)
    expect(slidesInWall('stacker-2') && slidesInWall('sliding') && !slidesInWall('bifold')).toBe(true)
  })

  it('takes its usual width when the kind is picked, unless a size was typed', () => {
    const p = { ...normalizePlan(garageFloor()), openings: [{ ...stacker(3), style: 'sliding' as const, width: 2.1 }] }
    expect(setOpeningStyle(p, 'st', 'stacker-3').openings[0]).toMatchObject({ style: 'stacker-3', width: 3.3 })
    expect(setOpeningStyle(setOpeningStyle(p, 'st', 'stacker-3'), 'st', 'stacker-4').openings[0].width).toBe(4.2)
  })

  it('is drawn on the plan as its panels on their own tracks, between its jambs, and swings nowhere', () => {
    for (const n of [2, 3, 4] as const) {
      const sym = styleSymbol(stacker(n), [0, 5], [3.3, 5], [0, 1], 0.135)!
      expect(sym.lines).toHaveLength(2 + n)
      const offs = new Set(sym.lines.slice(2).map(l => l[0][1].toFixed(4)))
      expect(offs.size).toBe(n)
      for (const l of sym.lines) for (const p of l) expect(p[0]).toBeGreaterThanOrEqual(-1e-9)
    }
    const east = garageFloor().walls.find(w => w.id === 'east')!
    expect(onSwing(stacker(3), east, [9.5, 7], 0.2)).toBe(false)
  })

  it('is built in 3D as glazed panels on a track', () => {
    const parts = openingDetail(stacker(3), 0.3)
    expect(parts.filter(s => s.part === 'glass')).toHaveLength(3)
    expect(parts.some(s => s.part === 'track')).toBe(true)
  })

  it('is priced by its area, apart from the other outside doors', () => {
    const p = { ...normalizePlan(garageFloor()), openings: [...garageFloor().openings, stacker(3)] }
    const q = designQuantities(p, null, [])
    expect(q.stackers).toMatchObject({ count: 1, ids: ['st'] })
    expect(q.stackers!.area).toBeCloseTo(3.3 * 2.1, 9)
    expect(q.externalDoors.ids).not.toContain('st')
    const e = estimate(q, emptyCosts())
    expect(e.lines.find(l => l.id === 'door-stacker')).toMatchObject({ label: 'Glass sliding door', from: '1 stacker, slider or bifold in outside walls' })
  })
})
