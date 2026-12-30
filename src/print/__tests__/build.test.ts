import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseDxf } from '../../lib/dxf'
import type { Vec2 } from '../../lib/geom'
import { evaluateEarthworks, prepareEarthworks } from '../../lib/earthworks'
import { analyzeLayers, buildSurvey, guessRoles } from '../../lib/survey'
import { buildTerrain } from '../../lib/terrain'
import { dxf, lwpolyline, planeSurvey, polyline3d } from '../../lib/__tests__/fixtures'
import { garageFloor, splitLevels } from '../../plan/__tests__/fixtures'
import { earthworksOf, sortedLevels, type Plan } from '../../plan/model'
import { newFurniture } from '../../plan/furniture'
import { addFurniture, addLevelAbove, addRoof, addStair, newStair, updateRoom } from '../../plan/ops'
import { earthworksPlatforms } from '../../plan/platforms'
import { earthworksBarriers } from '../../plan/__tests__/helpers'
import { levelOutlines } from '../../plan/roof'
import { ceilingRL, matchRoofline, setEavesRL } from '../../plan/roofline'
import { BED_SLACK, buildPrintModel, DEFAULT_PRINT, fitsBed, leastWidth, longSideTurn, thinnest, type PrintModel, type PrintPart } from '../build'
import { thinSpots, thinStrips } from '../thin'
import type { SiteFeature } from '../../site/model'
import { aroundHouseVolume, partGroups, plasticOf, scaleThatFits, scaleUnder } from '../fit'

let wasm: ManifoldToplevel

// Most of these compare volumes across scales and settings, which the terrain's hollow pockets
// (whose ribs and skin don't scale) would blur: they print solid, and hollowing has its own test.
const SOLID = { ...DEFAULT_PRINT, hollow: false }

beforeAll(async () => {
  wasm = await Module()
  wasm.setup()
})

function setup() {
  const doc = parseDxf(planeSurvey())
  const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
  const terrain = buildTerrain(survey)
  // The garage house, two storeys, with a hip roof, an inside stair and the hallway on piers.
  let plan: Plan = { ...garageFloor(), placement: { e: 1006, n: 1006, rotation: 5, ffl: 84 } }
  plan = updateRoom(plan, 'r2', { foundation: 'piers' })
  plan = addLevelAbove(plan).plan
  const [ground, first] = sortedLevels(plan)
  plan = addStair(plan, { ...newStair(plan, ground.id, [1.0, 4.5], 90, { shape: 'straight', width: 0.9, turn: 'left' }) })
  plan = addRoof(plan, first.id, levelOutlines(plan.walls.filter(w => w.level === first.id))[0], { type: 'hip', pitch: 22.5, overhang: 0.45 })
  const prep = prepareEarthworks(terrain.grid, survey.boundary, earthworksPlatforms(plan, survey.origin), earthworksOf(plan))
  return { plan, survey, terrain, ground: evaluateEarthworks(prep).grid }
}

const solidOf = (p: PrintPart, dx = 0, dy = 0): Manifold => {
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: p.positions, triVerts: p.indices })
  mesh.merge()
  return new wasm.Manifold(mesh).translate([dx, dy, 0])
}

const overlap = (a: PrintPart, b: PrintPart, dx = 0, dy = 0) => {
  const ma = solidOf(a)
  const mb = solidOf(b, dx, dy)
  const i = ma.intersect(mb)
  const v = i.volume()
  ma.delete()
  mb.delete()
  i.delete()
  return v
}

describe('fitting the bed', () => {
  it('lets a part run a little over the stated bed, either way round', () => {
    const bed = { bedX: 256, bedY: 200 }
    expect(fitsBed(256 + BED_SLACK, 200, bed)).toBe(true)
    expect(fitsBed(200, 256.5, bed)).toBe(true)
    expect(fitsBed(256 + BED_SLACK + 0.1, 100, bed)).toBe(false)
  })

  it('turns a block so its long side runs along x, by the smallest turn', () => {
    const deg = (r: number) => (r * 180) / Math.PI
    expect(longSideTurn([[0, 0], [40, 0], [40, 20], [0, 20]])).toBe(0)
    expect(Math.abs(deg(longSideTurn([[0, 0], [20, 0], [20, 40], [0, 40]])))).toBeCloseTo(90, 6)
    // A 40 × 20 block at 30° comes back level.
    const c = Math.cos(Math.PI / 6)
    const s = Math.sin(Math.PI / 6)
    const ring = [[0, 0], [40, 0], [40, 20], [0, 20]].map(([x, y]) => [x * c - y * s, x * s + y * c] as Vec2)
    expect(deg(longSideTurn(ring))).toBeCloseTo(30, 6)
    expect(longSideTurn([[0, 0], [1, 1]])).toBe(0)
  })

  it('finds the largest scale that fits the bed in one piece, and the one under a litre', () => {
    const bed = { bedX: 256, bedY: 256 }
    // 600 × 300 mm at 1:100: at 1:250 it is 240 × 120, the first that fits.
    expect(scaleThatFits([600, 300], 100, bed)).toBe(250)
    // 200 × 100 mm at 1:100: 1:75 makes it 267 mm long, too long by more than the slack.
    expect(scaleThatFits([200, 100], 100, bed)).toBe(100)
    expect(scaleThatFits([100, 50], 100, bed)).toBe(50)
    expect(scaleThatFits([2000, 2000], 100, bed)).toBeNull()
    expect(scaleUnder(800, 100)).toBeNull()
    // 2 litres at 1:100: 1:150 takes (100/150)³ of it, 593 cm³.
    expect(scaleUnder(2000, 100)).toBe(150)
    expect(scaleUnder(1e6, 100)).toBeNull()
  })

  it('groups the pieces of a part cut to fit, with the whole box and the biggest piece', () => {
    const part = (id: string, name: string, min: number[], max: number[], of?: string) =>
      ({ id, name, kind: 'terrain', positions: new Float32Array(), indices: new Uint32Array(), min, max, volume: 10, ...(of ? { of } : {}) }) as PrintPart
    const groups = partGroups({
      parts: [
        part('terrain-A1', 'Terrain A1', [0, 0, 0], [100, 80, 20], 'terrain'),
        part('terrain-B1', 'Terrain B1', [100, 0, 0], [180, 80, 25], 'terrain'),
        { ...part('g', 'Ground floor', [10, 10, 0], [60, 40, 30]), kind: 'floor' },
      ],
    })
    expect(groups.map(g => [g.name, g.ids, g.pieces.map(p => p.name)])).toEqual([
      ['Terrain', ['terrain-A1', 'terrain-B1'], ['A1', 'B1']],
      ['Ground floor', ['g'], []],
    ])
    expect(groups[0].size).toEqual([180, 80, 25])
    expect(groups[0].biggest).toEqual([100, 80])
    expect(groups[0].volume).toBe(20)
    expect(plasticOf({ parts: groups.map(g => ({ volume: g.volume }) as PrintPart) })).toBe(30)
  })
})

describe('print model', () => {
  let input: ReturnType<typeof setup>
  let model100: PrintModel
  let model200: PrintModel

  beforeAll(() => {
    input = setup()
    model100 = buildPrintModel(wasm, input, { ...SOLID, tiles: false })
    model200 = buildPrintModel(wasm, input, { ...SOLID, scale: 200, tiles: false })
  })

  it('makes the ground, each floor and the roof as separate closed solids', () => {
    expect(model100.parts.map(p => p.name)).toEqual(['Terrain', 'Ground floor', 'First floor', 'Roof'])
    for (const p of model100.parts) {
      const m = solidOf(p)
      expect(m.status()).toBe('NoError')
      expect(m.volume()).toBeGreaterThan(100)
      expect(Math.abs(m.volume() - p.volume * 1000) / m.volume()).toBeLessThan(0.001)
      m.delete()
    }
  })

  it('is to scale, with the block turned so its long side runs along x', () => {
    // The block's long side, (19, 0) to (25, 31), is 31.6 m and runs at 79° to east: turned that
    // much, the terrain is a little over 316 mm long at 1:100 and about 190 mm across.
    expect(model100.turn).toBeCloseTo(79.05, 1)
    const [terrain, floor] = model100.parts
    expect(terrain.max[0] - terrain.min[0]).toBeGreaterThan(316)
    expect(terrain.max[0] - terrain.min[0]).toBeLessThan(330)
    expect(terrain.max[1] - terrain.min[1]).toBeGreaterThan(185)
    expect(terrain.max[1] - terrain.min[1]).toBeLessThan(200)
    expect(model100.terrainSize).toEqual([terrain.max[0] - terrain.min[0], terrain.max[1] - terrain.min[1]])
    const w = floor.max[0] - floor.min[0]
    const half = model200.parts[1]
    expect((half.max[0] - half.min[0]) * 2).toBeCloseTo(w, 0)
    expect(model100.notes.join(' ')).toMatch(/turned 79° so the block’s long side runs along the bed/)
  })

  it('hollows the terrain underneath, keeping it one closed solid with the same top', () => {
    const hollow = buildPrintModel(wasm, input, { ...DEFAULT_PRINT, tiles: false })
    expect(DEFAULT_PRINT.hollow).toBe(true)
    const [t, solid] = [hollow.parts[0], model100.parts[0]]
    // Far less plastic, and the same outside box: the pockets are all underneath.
    expect(t.volume).toBeLessThan(solid.volume * 0.6)
    for (const i of [0, 1, 2]) {
      expect(t.min[i]).toBeCloseTo(solid.min[i], 1)
      expect(t.max[i]).toBeCloseTo(solid.max[i], 1)
    }
    const m = solidOf(t)
    expect(m.status()).toBe('NoError')
    m.delete()
    // The house still keys into it, and nothing else changes.
    expect(overlap(t, hollow.parts[1], 1, 0)).toBeGreaterThan(1)
    for (let i = 1; i < hollow.parts.length; i++) expect(hollow.parts[i].volume).toBeCloseTo(model100.parts[i].volume, 3)
    expect(hollow.notes.join(' ')).toMatch(/hollow underneath/)
  })

  it('prints only the ground around the house when asked, inside the block', () => {
    const near = buildPrintModel(wasm, input, { ...SOLID, tiles: false, terrain: 'house', margin: 3 })
    const [t] = near.parts
    const [whole] = model100.parts
    expect((t.max[0] - t.min[0]) * (t.max[1] - t.min[1])).toBeLessThan((whole.max[0] - whole.min[0]) * (whole.max[1] - whole.min[1]) * 0.6)
    expect(t.volume).toBeLessThan(whole.volume * 0.6)
    // The house still stands wholly on the ground around it.
    const f = near.parts[1]
    for (const i of [0, 1]) {
      expect(t.min[i]).toBeLessThan(f.min[i])
      expect(t.max[i]).toBeGreaterThan(f.max[i])
    }
    const m = solidOf(t)
    expect(m.status()).toBe('NoError')
    m.delete()
    for (let i = 1; i < near.parts.length; i++) expect(near.parts[i].volume).toBeCloseTo(model100.parts[i].volume, 3)
    // The panel's estimate of this, made from the whole-block model, lands close to it.
    const guess = aroundHouseVolume(model100, input, { ...SOLID, margin: 3 })!
    expect(Math.abs(guess - plasticOf(near)) / plasticOf(near)).toBeLessThan(0.05)
  })

  it('says from the whole-block model about what printing only the ground around the house takes', () => {
    // The hint beside "over a litre" quotes this figure, so it has to land near the real build
    // (hollow, as the panel starts; the solid case is checked with the test above).
    const s = { ...DEFAULT_PRINT, tiles: false, margin: 3 }
    const whole = buildPrintModel(wasm, input, s)
    const real = plasticOf(buildPrintModel(wasm, input, { ...s, terrain: 'house' }))
    const guess = aroundHouseVolume(whole, input, s)!
    expect(guess).toBeLessThan(plasticOf(whole))
    expect(Math.abs(guess - real) / real).toBeLessThan(0.05)
    // A margin wider than the block saves nothing; a model with no terrain has nothing to crop.
    expect(aroundHouseVolume(model100, input, { ...SOLID, margin: 500 })).toBeCloseTo(plasticOf(model100), 6)
    expect(aroundHouseVolume({ parts: model100.parts.slice(1) }, input, SOLID)).toBeNull()
  })

  it('stacks without the parts running into each other', () => {
    for (const model of [model100, model200]) {
      const ps = model.parts
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) expect(overlap(ps[i], ps[j])).toBeLessThan(0.5)
    }
  })

  it('keys each part onto the one below so it cannot slide', () => {
    for (const model of [model100, model200]) {
      const [terrain, ground, first, roof] = model.parts
      for (const [a, b] of [
        [terrain, ground],
        [ground, first],
        [first, roof],
      ]) {
        expect(overlap(a, b, 1, 0)).toBeGreaterThan(1)
        expect(overlap(a, b, 0, -1)).toBeGreaterThan(1)
      }
    }
  })

  it('thickens walls too thin to print, and says so', () => {
    expect(model100.notes.join(' ')).toMatch(/printed 1.2 mm thick/)
  })

  it('stands retaining walls on the terrain, and leaves them out of the floors', () => {
    const wall = { id: 'rw', level: sortedLevels(input.plan)[0].id, a: [-1, 17] as Vec2, b: [10, 17] as Vec2, thickness: 0.2, kind: 'retaining' as const }
    const plan: Plan = { ...input.plan, walls: [...input.plan.walls, wall] }
    const prep = prepareEarthworks(
      input.terrain.grid,
      input.survey.boundary,
      earthworksPlatforms(plan, input.survey.origin),
      earthworksOf(plan),
      earthworksBarriers(plan, input.survey.origin),
    )
    const walled = buildPrintModel(wasm, { plan, survey: input.survey, ground: evaluateEarthworks(prep).grid }, { ...SOLID, tiles: false })
    expect(walled.parts.map(p => p.name)).toEqual(model100.parts.map(p => p.name))
    // The wall is about 11 m long, 0.2 m thick and 1 to 2 m tall, so a few cm³ at 1:100, and the ground behind it is no longer cut.
    expect(walled.parts[0].volume - model100.parts[0].volume).toBeGreaterThan(3)
    for (let i = 1; i < walled.parts.length; i++) expect(walled.parts[i].volume).toBeCloseTo(model100.parts[i].volume, 3)
    const m = solidOf(walled.parts[0])
    expect(m.status()).toBe('NoError')
    m.delete()
  })

  it('leaves furniture out unless asked, then stands it on its floor', () => {
    const ground = sortedLevels(input.plan)[0].id
    let plan = addFurniture(input.plan, newFurniture('car', ground, [2.5, 7])!)
    plan = addFurniture(plan, newFurniture('bed-queen', ground, [5.5, 7])!)
    plan = addFurniture(plan, newFurniture('bbq', ground, [3, 13])!) // out in the open area
    const furnished = { ...input, plan }
    const without = buildPrintModel(wasm, furnished, { ...SOLID, tiles: false })
    expect(DEFAULT_PRINT.furniture).toBe(false)
    without.parts.forEach((p, i) => expect(p.volume).toBeCloseTo(model100.parts[i].volume, 6))
    expect(without.notes.join(' ')).not.toMatch(/furniture/)

    const withIt = buildPrintModel(wasm, furnished, { ...SOLID, tiles: false, furniture: true })
    expect(withIt.parts.map(p => p.name)).toEqual(model100.parts.map(p => p.name))
    // A car is 1.9 x 4.9 x up to 1.5 m, so several cm³ at 1:100; the bed adds more.
    expect(withIt.parts[1].volume - model100.parts[1].volume).toBeGreaterThan(8)
    for (const i of [0, 2, 3]) expect(withIt.parts[i].volume).toBeCloseTo(model100.parts[i].volume, 6)
    const m = solidOf(withIt.parts[1])
    expect(m.status()).toBe('NoError')
    m.delete()
    // It still lifts off the floor above, and the bed's thin headboard is thickened to print.
    expect(overlap(withIt.parts[1], withIt.parts[2])).toBeLessThan(0.5)
    expect(withIt.notes.join(' ')).toMatch(/Thin parts of the furniture are printed 1.2 mm thick/)
    expect(withIt.notes.join(' ')).toMatch(/1 piece of furniture outside the house is left out/)
  })

  it('prints at 1:75 four thirds the size of 1:100 each way, about 2.4 times the plastic', () => {
    const model75 = buildPrintModel(wasm, input, { ...SOLID, scale: 75, tiles: false })
    const width = (m: PrintModel) => m.parts[1].max[0] - m.parts[1].min[0]
    expect(width(model75)).toBeCloseTo((width(model100) * 4) / 3, 0)
    expect(model75.parts.map(p => p.name)).toEqual(model100.parts.map(p => p.name))
    const vol = (m: PrintModel) => m.parts.reduce((t, p) => t + p.volume, 0)
    // (100 / 75)³ ≈ 2.37; the base and the thinnest walls don't scale, so allow a little.
    expect(vol(model75) / vol(model100)).toBeGreaterThan(2.2)
    expect(vol(model75) / vol(model100)).toBeLessThan(2.5)
  })

  it('prints at 1:50 twice the size of 1:100, with every terrain tile on the bed', () => {
    const model50 = buildPrintModel(wasm, input, { ...SOLID, scale: 50, tiles: false })
    const width = (m: PrintModel) => m.parts[1].max[0] - m.parts[1].min[0]
    expect(width(model50)).toBeCloseTo(width(model100) * 2, 0)
    expect(model50.parts.map(p => p.name)).toEqual(model100.parts.map(p => p.name))
    const tiled = buildPrintModel(wasm, input, { ...SOLID, scale: 50 })
    const tiles = tiled.parts.filter(p => p.kind === 'terrain')
    expect(tiles.length).toBeGreaterThan(1)
    for (const t of tiles) expect(fitsBed(t.max[0] - t.min[0], t.max[1] - t.min[1], DEFAULT_PRINT)).toBe(true)
  })

  it('cuts a terrain bigger than the bed into tiles that fit', () => {
    const tiled = buildPrintModel(wasm, input, { ...SOLID, bedX: 180, bedY: 200 })
    const tiles = tiled.parts.filter(p => p.kind === 'terrain')
    expect(tiles.length).toBeGreaterThan(1)
    for (const t of tiles) expect(fitsBed(t.max[0] - t.min[0], t.max[1] - t.min[1], { bedX: 180, bedY: 200 })).toBe(true)
    const whole = model100.parts[0].volume
    expect(tiles.reduce((v, t) => v + t.volume, 0)).toBeCloseTo(whole, 0)
    expect(tiled.notes.join(' ')).toMatch(/cut into \d+ tiles/)
  })

  it('cuts a floor or roof bigger than the bed into pieces that fit, which glue back into the whole', () => {
    // The ground floor is about 92 × 64 mm at 1:100: a 70 mm bed takes it in two pieces.
    const bed = { bedX: 70, bedY: 70 }
    const cut = buildPrintModel(wasm, input, { ...SOLID, ...bed })
    for (const p of cut.parts) expect(fitsBed(p.max[0] - p.min[0], p.max[1] - p.min[1], bed), p.name).toBe(true)
    const whole = model100.parts.find(p => p.name === 'Ground floor')!
    const pieces = cut.parts.filter(p => p.name.startsWith('Ground floor '))
    expect(pieces.length).toBeGreaterThan(1)
    expect(pieces.map(p => p.name).every(n => /^Ground floor [A-H]\d$/.test(n))).toBe(true)
    expect(new Set(pieces.map(p => p.of)).size).toBe(1)
    expect(pieces.reduce((v, p) => v + p.volume, 0)).toBeCloseTo(whole.volume, 0)
    // Together they fill the whole floor's box.
    for (const i of [0, 1, 2]) {
      expect(Math.min(...pieces.map(p => p.min[i]))).toBeCloseTo(whole.min[i], 1)
      expect(Math.max(...pieces.map(p => p.max[i]))).toBeCloseTo(whole.max[i], 1)
    }
    expect(cut.notes.join(' ')).toMatch(/Ground floor is \d+ × \d+ mm, so it is cut into \d+ pieces \(A1, /)
    // With cutting off, it stays whole (and the panel says it doesn't fit).
    const uncut = buildPrintModel(wasm, input, { ...SOLID, ...bed, tiles: false })
    expect(uncut.parts.map(p => p.name)).toEqual(['Terrain', 'Ground floor', 'First floor', 'Roof'])
    expect(uncut.parts.every(p => p.of === undefined)).toBe(true)
  })
})

describe('cutting an odd-shaped block to fit', () => {
  it('lists and counts only the tiles that have ground in them', () => {
    // A made-up right-angled triangular block, 40 × 40 m on the tilted plane: at 1:100 it is cut
    // 2 × 2 to fit a 225 mm bed, and the corner past the long side has no ground in it.
    const ents: string[] = []
    for (let c = 78; c <= 92; c += 0.5) {
      const pts: [number, number, number][] = []
      for (let x = -5; x <= 45; x += 2.5) {
        const y = (c - 80 - 0.1 * x) / 0.2
        if (y >= -5 && y <= 45) pts.push([1000 + x, 1000 + y, c])
      }
      if (pts.length >= 2) ents.push(polyline3d(c % 1 === 0 ? 'CONTOUR_MAJOR' : 'CONTOUR_MINOR', pts))
    }
    ents.push(lwpolyline('LOT_BOUNDARY', [[1000, 1000], [1040, 1000], [1000, 1040], [1000, 1000]]))
    const doc = parseDxf(dxf(ents))
    const survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
    const terrain = buildTerrain(survey)
    const plan: Plan = { ...garageFloor(), placement: { e: 1004, n: 1004, rotation: 0, ffl: 83 } }
    const model = buildPrintModel(wasm, { plan, survey, ground: terrain.grid }, SOLID)
    const tiles = model.parts.filter(p => p.kind === 'terrain').map(p => p.name)
    expect(tiles).toEqual(['Terrain A1', 'Terrain B1', 'Terrain A2'])
    expect(model.notes.join(' ')).toMatch(/The terrain is 400 × 400 mm, so it is cut into 3 tiles to fit a 225 × 225 mm bed/)
  })
})

describe('outdoor areas in the print', () => {
  /** The made-up split level without its top storey, with a slab out past the middle wing: none, going with the middle level, or with the site. */
  function withSlab(how: 'none' | 'level' | 'site') {
    const base = setup()
    const sp = splitLevels()
    const yard = { id: 'yard', level: 'level_mid', name: 'Courtyard', kind: 'slab' as const, rl: 85, pts: [[0, 14], [6, 14], [6, 18], [0, 18]] as [number, number][] }
    const plan: Plan = {
      ...sp,
      levels: sp.levels.filter(l => l.id !== 'level_top'),
      walls: sp.walls.filter(w => w.level !== 'level_top'),
      rooms: sp.rooms.filter(r => r.level !== 'level_top'),
      placement: { e: 1006, n: 1006, rotation: 5, ffl: 84 },
      areas: [...sp.areas, ...(how === 'none' ? [] : [{ ...yard, ...(how === 'site' ? { site: true as const } : {}) }])],
    }
    return buildPrintModel(wasm, { plan, survey: base.survey, ground: base.ground }, { ...SOLID, tiles: false })
  }

  it('puts an area that goes with the site in the ground’s part, never in a level’s', () => {
    const part = (m: PrintModel, name: string) => m.parts.find(p => p.name === name)!
    const box = (m: PrintModel, name: string) => [...part(m, name).min, ...part(m, name).max].map(v => Math.round(v * 10) / 10)
    const none = withSlab('none')
    const onLevel = withSlab('level')
    const onSite = withSlab('site')
    expect(onSite.parts.map(p => p.name)).toEqual(['Terrain', 'Lower level', 'Middle level'])
    // With the site, the middle level's part is just the wing; the slab adds to the ground's.
    expect(box(onSite, 'Middle level')).toEqual(box(none, 'Middle level'))
    expect(part(onSite, 'Terrain').volume).toBeGreaterThan(part(none, 'Terrain').volume + 1)
    // Going with the middle level (as an older area drawn there does), it's in that level's part.
    expect(part(onLevel, 'Middle level').volume).toBeGreaterThan(part(none, 'Middle level').volume + 1)
  })
})

describe('roofs on their eaves line', () => {
  /** The made-up split level without its top storey, on the plane survey, with a roof over each wing. */
  function split(match: boolean) {
    const base = setup()
    const sp = splitLevels()
    let plan: Plan = {
      ...sp,
      levels: sp.levels.filter(l => l.id !== 'level_top'),
      walls: sp.walls.filter(w => w.level !== 'level_top'),
      rooms: sp.rooms.filter(r => r.level !== 'level_top'),
      placement: { e: 1006, n: 1006, rotation: 5, ffl: 84 },
    }
    for (const level of ['level_low', 'level_mid']) {
      plan = addRoof(plan, level, levelOutlines(plan.walls.filter(w => w.level === level))[0], { type: 'hip', pitch: 22.5, overhang: 0.3 })
    }
    // Lined up with the middle wing's ceiling, the lower wing's walls rise 1.2 m to meet its roof.
    if (match) plan = matchRoofline(plan, plan.roofs.find(r => r.level === 'level_low')!.id, 'level:level_mid')
    return buildPrintModel(wasm, { plan, survey: base.survey, ground: base.ground }, { ...SOLID, tiles: false })
  }

  it('prints a roofline shared across levels as one roof, keyed onto the walls of both', () => {
    const own = split(false)
    expect(own.parts.map(p => p.name)).toEqual(['Terrain', 'Lower level', 'Middle level', 'Roof over lower level', 'Roof over middle level'])
    const shared = split(true)
    expect(shared.parts.map(p => p.name)).toEqual(['Terrain', 'Lower level', 'Middle level', 'Roof'])
    const [, low, mid, roof] = shared.parts
    // The lower wing’s walls rise 1.2 m (12 mm at 1:100), and the roof over it sits up with the other.
    expect(low.max[2] - own.parts[1].max[2]).toBeCloseTo(12, 1)
    expect(roof.min[2]).toBeCloseTo(own.parts[4].min[2], 1)
    for (const p of shared.parts) {
      const m = solidOf(p)
      expect(m.status()).toBe('NoError')
      m.delete()
    }
    const ps = shared.parts
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) expect(overlap(ps[i], ps[j])).toBeLessThan(0.5)
    for (const level of [low, mid]) {
      expect(overlap(level, roof, 1, 0)).toBeGreaterThan(1)
      expect(overlap(level, roof, 0, -1)).toBeGreaterThan(1)
    }
  })

  it('sits a roof on its own eaves RL', () => {
    const input = setup()
    const first = sortedLevels(input.plan)[1]
    const roof = input.plan.roofs.find(r => r.level === first.id)!
    const before = buildPrintModel(wasm, input, { ...SOLID, tiles: false })
    const raised = buildPrintModel(wasm, { ...input, plan: setEavesRL(input.plan, roof.id, ceilingRL(input.plan, first.id) + 0.5) }, { ...SOLID, tiles: false })
    const [, , floor0, roof0] = before.parts
    const [, , floor1, roof1] = raised.parts
    // 0.5 m higher is 5 mm at 1:100: the roof lifts and the first floor's walls rise to meet it.
    expect(roof1.min[2] - roof0.min[2]).toBeCloseTo(5, 1)
    expect(floor1.max[2] - floor0.max[2]).toBeCloseTo(5, 1)
    expect(overlap(floor1, roof1)).toBeLessThan(0.5)
    expect(overlap(floor1, roof1, 1, 0)).toBeGreaterThan(1)
    // Set lower than the ceiling, the roof comes down over the wall tops, which stand up into it.
    const lowered = buildPrintModel(wasm, { ...input, plan: setEavesRL(input.plan, roof.id, ceilingRL(input.plan, first.id) - 0.3) }, { ...SOLID, tiles: false })
    const [, , floor2, roof2] = lowered.parts
    expect(roof0.min[2] - roof2.min[2]).toBeCloseTo(3, 1)
    expect(floor2.max[2]).toBeLessThan(floor0.max[2])
    expect(overlap(floor2, roof2)).toBeLessThan(0.5)
    expect(overlap(floor2, roof2, 1, 0)).toBeGreaterThan(1)
  })
})


describe('nothing too thin to print', () => {
  // Checked more finely than the app does: three times as many levels of every part. (On the
  // build's own solids: reading a part's mesh back in welds the 0.01 mm steps parts are cut with.)
  const fine = { checkLevels: 120 }

  it('takes two lines of plastic as the least width, and never a thinner wall than that', () => {
    // New projects start at the usual 0.4 mm nozzle (share-29).
    expect(DEFAULT_PRINT.line).toBe(0.4)
    expect(leastWidth(DEFAULT_PRINT)).toBeCloseTo(0.8)
    expect(thinnest({ line: 0.2, minFeature: 1.2 })).toBe(1.2)
    expect(thinnest({ line: 0.2, minFeature: 0.1 })).toBeCloseTo(0.4)
    expect(thinnest({ line: 0.4, minFeature: 0.5 })).toBeCloseTo(0.8)
    // Settings saved before there was a line width read as 0.2 mm.
    expect(leastWidth({ line: undefined as unknown as number })).toBeCloseTo(0.4)
  })

  it('finds a strip narrower than the least width, and not a tip that tapers away', () => {
    const { CrossSection } = wasm
    // A 10 x 10 block with a 0.3 mm fin 5 mm long on one side, and a sharp corner on another.
    const block = new CrossSection([[[0, 0], [10, 0], [10, 10], [0, 10]], [[10, 4], [15, 4], [15, 4.3], [10, 4.3]], [[0, 10], [10, 10], [5, 14]]], 'NonZero')
    const strips = thinStrips(block, 0.4)
    expect(strips.length).toBe(1)
    const b = strips[0].bounds()
    expect(b.min[0]).toBeGreaterThan(9.9)
    expect(b.max[0]).toBeCloseTo(15, 1)
    expect(thinStrips(block, 0.2).length).toBe(0)
    strips.forEach(x => x.delete())
    block.delete()
    // The same fin as a solid 3 mm tall is found; a wedge that tapers to an edge is not.
    const fin = wasm.Manifold.union([wasm.Manifold.cube([10, 10, 3]), wasm.Manifold.cube([5, 0.3, 3]).translate([10, 4, 0])])
    expect(thinSpots(fin, 0.4).length).toBeGreaterThan(0)
    const wedge = wasm.Manifold.extrude(new CrossSection([[[0, 0], [10, 0], [5, 4]]], 'NonZero'), 20).rotate([90, 0, 0])
    expect(thinSpots(wedge, 0.4).length).toBe(0)
  })

  it('leaves no strip narrower than two lines of plastic in any part, at every scale, tiled and hollow, with furniture and site features', () => {
    const { plan, survey, ground } = setup()
    const b = survey.boundary
    const cx = b.reduce((a, p) => a + p[0], 0) / b.length
    const cy = b.reduce((a, p) => a + p[1], 0) / b.length
    const features = [
      { id: 't1', type: 'tree', geom: { kind: 'point', at: [b[0][0] * 0.8 + cx * 0.2, b[0][1] * 0.8 + cy * 0.2] } },
      { id: 'f1', type: 'fence', geom: { kind: 'line', pts: [b[0], b[1]] } },
    ] as unknown as SiteFeature[]
    for (const scale of [50, 75, 100, 200]) {
      // The usual nozzle with the usual walls, and a fine one with the thinnest it can do.
      for (const { line, minFeature } of [{ line: DEFAULT_PRINT.line, minFeature: 1.2 }, { line: 0.2, minFeature: 0.4 }]) {
        const model = buildPrintModel(wasm, { plan, survey, ground, features }, { ...DEFAULT_PRINT, line, scale, minFeature, furniture: true, siteFeatures: true }, fine)
        // At 1:200 the usual nozzle can't make every strip of the floor, and the app says so rather than pass it.
        const tooFine = scale === 200 && line === DEFAULT_PRINT.line
        expect(model.printable, `1:${scale}, ${minFeature} mm`).toEqual({ least: 2 * line, thin: tooFine ? ['Ground floor'] : [] })
        expect(model.notes.some(n => /couldn’t be thickened/.test(n))).toBe(tooFine)
      }
    }
  }, 120000)

  it('widens the strip of wall between two windows, and says so', () => {
    const { plan, survey, ground } = setup()
    // Two windows 30 mm apart on the east wall: 0.3 mm of wall between them at 1:100.
    const twin = {
      ...plan,
      openings: [
        ...plan.openings.filter(o => o.id !== 'office_window'),
        { id: 'w_a', wall: 'east', kind: 'window' as const, offset: 1.0, width: 0.9, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false },
        { id: 'w_b', wall: 'east', kind: 'window' as const, offset: 1.93, width: 0.9, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false },
      ],
    }
    for (const line of [DEFAULT_PRINT.line, 0.2]) {
      const model = buildPrintModel(wasm, { plan: twin, survey, ground }, { ...DEFAULT_PRINT, line, minFeature: 0.4 }, fine)
      expect(model.notes.some(n => n.includes(`between and around doors and windows are printed ${2 * line} mm wide`))).toBe(true)
      expect(model.printable.thin).toEqual([])
    }
    // With nothing narrow, it says nothing.
    const plain = buildPrintModel(wasm, { plan, survey, ground }, DEFAULT_PRINT)
    expect(plain.notes.some(n => /doors and windows/.test(n))).toBe(false)
  })

  it('gives a tree a trunk that can carry its canopy, and says when it was thickened', () => {
    const { plan, survey, ground } = setup()
    const b = survey.boundary
    const cx = b.reduce((a, p) => a + p[0], 0) / b.length
    const cy = b.reduce((a, p) => a + p[1], 0) / b.length
    const at: Vec2 = [b[0][0] * 0.8 + cx * 0.2, b[0][1] * 0.8 + cy * 0.2]
    const tree = (extra: object) => [{ id: 't1', type: 'tree', geom: { kind: 'point', at }, ...extra }] as unknown as SiteFeature[]
    const settings = { ...SOLID, siteFeatures: true, tiles: false }
    const bare = buildPrintModel(wasm, { plan, survey, ground }, settings).parts.find(p => p.id === 'terrain')!
    // A 6 m canopy on a 0.3 m trunk, 8 m tall: 60 mm of canopy at 1:100.
    const thin = buildPrintModel(wasm, { plan, survey, ground, features: tree({ trunk: 0.3, canopy: 6, height: 8 }) }, settings)
    expect(thin.notes.some(n => /trunk is printed thicker than drawn/.test(n))).toBe(true)
    const withTree = thin.parts.find(p => p.id === 'terrain')!
    // The trunk alone, between the ground and the cup under the canopy: at least a sixth of the canopy across.
    const m = solidOf(withTree)
    const base = solidOf(bare)
    const only = m.subtract(base)
    const top = only.boundingBox().max[2]
    // What a level of the tree alone is across (the widest piece of it, past any speck left by the subtraction).
    const across = (z: number) => {
      const level = only.slice(z)
      let best = 0
      for (const piece of level.decompose()) {
        const b = piece.bounds()
        if (piece.area() > 5) best = Math.max(best, Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1]))
        piece.delete()
      }
      level.delete()
      return best
    }
    // 80 mm tall; the canopy is the top 48 mm. Low on the trunk it's a sixth of the canopy across, not the 3 mm drawn.
    const trunk = across(top - 70)
    expect(trunk).toBeGreaterThanOrEqual(60 / 6 - 0.5)
    expect(trunk).toBeLessThan(14)
    // Just under the canopy it has widened into a cup, and the canopy is its full width.
    expect(across(top - 26)).toBeGreaterThan(trunk + 6)
    expect(across(top - 24)).toBeGreaterThan(45)
    ;[m, base, only].forEach(x => x.delete())
    // A trunk drawn thick enough is left as drawn.
    const stout = buildPrintModel(wasm, { plan, survey, ground, features: tree({ trunk: 2.2, canopy: 6, height: 8 }) }, settings)
    expect(stout.notes.some(n => /printed thicker than drawn/.test(n))).toBe(false)
  })
})

describe('a floor on piers with its framing shown', () => {
  it('prints its bearers and joists as their own part, between the piers and the floor', () => {
    const { plan: base, survey, terrain } = setup()
    // Just the ground floor, all of it on piers, framing shown.
    const lowest = sortedLevels(base)[0]
    const one: Plan = { ...base, levels: [{ ...lowest, floorType: 'piers', framing: { show: true } }], walls: base.walls.filter(w => w.level === lowest.id), stairs: [], roofs: [], rooms: base.rooms.filter(r => r.level === lowest.id).map(r => ({ ...r, foundation: undefined })) }
    const prep = prepareEarthworks(terrain.grid, survey.boundary, earthworksPlatforms(one, survey.origin), earthworksOf(one))
    const ground = evaluateEarthworks(prep).grid
    const framed = buildPrintModel(wasm, { plan: one, survey, ground }, { ...SOLID, tiles: false, scale: 50 })
    const frame = framed.parts.find(p => p.name === `${lowest.name} framing`)!
    const floor = framed.parts.find(p => p.name === lowest.name)!
    expect(frame).toBeTruthy()
    expect(framed.parts.indexOf(frame)).toBe(framed.parts.indexOf(floor) - 1)
    // The frame sits under the floor and doesn't run into it.
    expect(frame.max[2]).toBeLessThanOrEqual(floor.min[2] + 0.02)
    expect(overlap(frame, floor)).toBeLessThan(0.01)
    // At 1:50 the frame is 280 mm deep less the flooring's thickening: a few mm.
    expect(frame.max[2] - frame.min[2]).toBeGreaterThan(3)
    expect(framed.notes.some(n => n.includes('bearers and joists print as a part of their own'))).toBe(true)
    // Unticked, no frame part, as before.
    const plain = buildPrintModel(wasm, { plan: { ...one, levels: [{ ...one.levels[0], framing: undefined }] }, survey, ground }, { ...SOLID, tiles: false, scale: 50 })
    expect(plain.parts.some(p => p.name.endsWith('framing'))).toBe(false)
  })
})

describe('a framed floor that runs out past the floor below', () => {
  it('prints the piers under its open part with the ground, up to its underside', () => {
    const { plan: base, survey, terrain } = setup()
    const [low, up] = sortedLevels(base)
    // The upper floor moved 3 m east, so part of it has no floor under it; no roof or stair.
    const shift = (p: Vec2): Vec2 => [p[0] + 3, p[1]]
    const plan: Plan = {
      ...base,
      walls: base.walls.map(w => (w.level === up.id ? { ...w, a: shift(w.a), b: shift(w.b) } : w)),
      rooms: base.rooms.map(r => (r.level === up.id ? { ...r, at: shift(r.at) } : r)),
      stairs: [],
      roofs: [],
    }
    const prep = prepareEarthworks(terrain.grid, survey.boundary, earthworksPlatforms(plan, survey.origin), earthworksOf(plan))
    const ground = evaluateEarthworks(prep).grid
    const m = buildPrintModel(wasm, { plan, survey, ground }, { ...SOLID, tiles: false, scale: 50 })
    expect(m.notes.some(n => n.includes(`The piers under ${up.name} print with the ground`))).toBe(true)
    const terrainPart = m.parts.find(p => p.kind === 'terrain')!
    const upper = m.parts.find(p => p.name === up.name)!
    // The piers reach the upper floor's underside, and don't run into it.
    expect(terrainPart.max[2]).toBeGreaterThan(m.parts.find(p => p.name === low.name)!.min[2] + 20)
    expect(overlap(terrainPart, upper)).toBeLessThan(0.01)
    // Cantilevered, no piers.
    const out = buildPrintModel(wasm, { plan: { ...plan, levels: plan.levels.map(l => (l.id === up.id ? { ...l, framing: { open: 'cantilever' as const } } : l)) }, survey, ground }, { ...SOLID, tiles: false, scale: 50 })
    expect(out.notes.some(n => n.includes('print with the ground'))).toBe(false)
  })
})
