// The earth side of a retaining wall a house wall is put on (src/plan/earthSide.ts): worked out from
// the finished levels either side, in the same undo step, and never against a side picked by hand.

import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { parseDxf } from '../../lib/dxf'
import type { Vec2 } from '../../lib/geom'
import { analyzeLayers, buildSurvey, guessRoles, type Survey } from '../../lib/survey'
import { buildTerrain, type Terrain } from '../../lib/terrain'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { floorToFirstWalls } from '../../components/placeActions'
import { earthSideNote, otherWayNote } from '../../components/retainingWords'
import { answerFloorType, DEFAULT_SETTINGS, setFlowGround, useFlow } from '../../flow/store'
import { rectangleWalls } from '../autoRooms'
import { copySelection, pasteClip } from '../editing'
import { earthSideOf, setSideGround, sidesAsSaved, workOutSide } from '../earthSide'
import { emptyPlan, normalizePlan, type Plan, type Retain, type Wall } from '../model'
import { drawWall, moveWall } from '../ops'
import { retainingProfile } from '../retaining'
import { setEarthSide, useRetaining } from '../retainingSession'
import { usePlan } from '../store'
import { flipPlan } from '../transform'
import { earthFrom, earthInputs } from '../useEarthworks'
import { putHouseOnTop, takeHouseOffTop } from '../wallOnRetaining'

const L = 'level_ground'
const OUT = { kind: 'external', thickness: 0.27 } as const
// A 10 × 8 m ring drawn in one go, counter-clockwise, on ground rising 0.1 in 1 to the east and
// 0.2 in 1 to the north: RL 83.0 at its south-west corner, 84.0 SE, 85.6 NE, 84.6 NW. The inside is on every
// piece's left, and it's drawn holding the earth there all the way round.
const corners: Vec2[] = [
  [2, 5],
  [12, 5],
  [12, 13],
  [2, 13],
]
const NAMES = ['south', 'east', 'north', 'west']
const ring = (retain: Partial<Retain> = {}): Wall[] =>
  corners.map((a, i) => ({ id: NAMES[i], level: L, a, b: corners[(i + 1) % 4], thickness: 0.2, kind: 'retaining', retain: { high: 'left', ...retain } }))

let survey: Survey
let terrain: Terrain
beforeAll(() => {
  const doc = parseDxf(planeSurvey())
  survey = buildSurvey(doc, guessRoles(analyzeLayers(doc)))
  terrain = buildTerrain(survey)
})

/** A plan on that ground with the house pad at `pad` (a slab's floor is 300 mm above it). */
const planAt = (pad: number, walls: Wall[]): Plan => ({
  ...emptyPlan({ e: 1006, n: 1006, rotation: 0, ffl: pad + 0.3 }),
  levels: [{ id: L, name: 'Garage', elevation: 0, height: 2.7, floorType: 'slab' }],
  walls,
})

const st = () => usePlan.getState()
const now = () => st().plan!
const open = (plan: Plan) => {
  st().load(plan)
  useRetaining.setState({ newWall: null, run: [], sidePick: null })
}
const wall = (id: string, p = now()) => p.walls.find(w => w.id === id)!
/** Each piece's earth side as inside or outside the ring. */
const sides = (p = now()) => NAMES.map(n => (wall(n, p).retain?.high === 'left' ? 'in' : 'out')).join(' ')
const tickAll = () => st().commit(p => putHouseOnTop(p, NAMES, 0.27))

beforeEach(() => {
  setSideGround({ origin: survey.origin, natural: terrain.grid })
  useFlow.setState({ ask: null, offer: null, edges: null, picking: null, dismissed: new Set(), later: new Set(), settings: DEFAULT_SETTINGS })
  setFlowGround({ survey, natural: terrain.grid })
})

describe('a house wall put on retaining walls sets their earth sides', () => {
  it('a garage dug into the slope: earth outside all round where its pad is below the ground', () => {
    open(planAt(83, ring()))
    tickAll()
    expect(sides()).toBe('out out out out')
    expect(NAMES.every(n => wall(n).retain!.sideBy === 'house')).toBe(true)
    // The ground agrees: on the finished ground every wall's earth side is the higher one.
    const grid = earthFrom(terrain.grid, survey.boundary, earthInputs(now(), survey)).result.grid
    for (const n of NAMES) {
      const mid = retainingProfile(wall(n), now(), survey.origin, grid).samples.filter(x => x.s > 1.5 && x.s < 6.5)
      const lean = mid.reduce((t, x) => t + x.right - x.left, 0) / mid.length
      expect(lean, n).toBeGreaterThan(0.2)
    }
  })

  it('a platform on fill: earth inside all round where its pad is above the ground', () => {
    open(planAt(86, ring({ high: 'right' })))
    tickAll()
    expect(sides()).toBe('in in in in')
    // The house pad meets them, so they need no level of their own.
    expect(wall('south').retain).toEqual({ high: 'left', sideBy: 'house' })
  })

  it('part cut, part fill: each piece its own side, the side walls by the higher earth', () => {
    open(planAt(84.3, ring()))
    tickAll()
    // South on fill, north dug in; the east wall holds 1.3 m of bank against 0.3 m of fill, the west one the reverse.
    expect(sides()).toBe('in out out in')
  })

  it('says a side wall wants a wall of its own where the earth swaps sides by enough, and which end', () => {
    open(planAt(84.6, ring()))
    tickAll()
    const found = earthSideOf(wall('east'), now(), survey.origin, terrain.grid)
    expect(found.side).toBe('right')
    expect(found.other!.end).toBe('a')
    // The pad is up to 0.6 m above the ground at the south end and level with it 3 m along.
    expect(found.other!.height).toBeGreaterThan(0.45)
    expect(found.other!.height).toBeLessThan(0.62)
    expect(found.other!.length).toBeGreaterThan(2)
    expect(found.other!.length).toBeLessThan(3.2)
    expect(otherWayNote(found, 'south')).toMatch(/^For \d\.\d m at the south end the earth is on the other side, up to 0\.\d\d m high\./)
    expect(earthSideOf(wall('north'), now(), survey.origin, terrain.grid).other).toBeNull()
  })

  it('goes by the natural slope where the floor and the ground are level', () => {
    // Drawn along the contour under the floor's own level, a wall has nothing either side to tell by but the slope past it.
    const a: Vec2 = [10, 5]
    const b: Vec2 = [2, 9]
    const w: Wall = { id: 'rw', level: L, a, b, thickness: 0.2, kind: 'retaining', retain: { high: 'right' } }
    // Up the slope is to the wall's right looking from b to a, so its left from a to b is downhill.
    const plan = planAt(83.8, [w, { ...w, id: 'hw', kind: 'external', retain: undefined }])
    const found = earthSideOf(w, plan, survey.origin, terrain.grid)
    expect(found.by).toBe('slope')
    expect(found.side).toBe('right')
  })

  it('is one undo step with what put the wall there', () => {
    open(planAt(83, ring()))
    const before = now()
    tickAll()
    expect(st().past).toHaveLength(1)
    st().undo()
    expect(now()).toBe(before)
    st().redo()
    expect(sides()).toBe('out out out out')
  })

  it('one piece ticked at a time: the ring says which side the inside is before the house closes', () => {
    open(planAt(83, ring()))
    st().commit(p => putHouseOnTop(p, ['south'], 0.27))
    expect(sides()).toBe('out in in in')
    st().commit(p => putHouseOnTop(p, ['west'], 0.27))
    expect(sides()).toBe('out in in out')
  })

  it('drawn along them with the Wall tool, snapped on, and as a rectangle room', () => {
    open(planAt(83, ring()))
    const pts: Vec2[] = [[2.1, 5.1], [12.05, 5.1], [11.9, 13], [2, 12.9], [2, 5]]
    for (let i = 0; i < 4; i++) st().commit(p => drawWall(p, L, i ? p.walls.at(-1)!.b : pts[0], pts[i + 1], OUT))
    expect(sides()).toBe('out out out out')
    open(planAt(83, ring()))
    st().commit(p => rectangleWalls(p, L, [2, 5], [12, 13], OUT))
    expect(sides()).toBe('out out out out')
  })

  it('a wall dragged onto one, once it’s let go', () => {
    const away: Wall = { id: 'hw', level: L, a: [2, 20], b: [12, 20], ...OUT }
    open(planAt(83, [...ring(), away]))
    st().beginGesture()
    st().preview(p => moveWall(p, 'hw', [0, -7], now()))
    // Nothing turns while it's on the move.
    expect(sides()).toBe('in in in in')
    st().endGesture()
    expect(sides()).toBe('in in out in')
    expect(st().past).toHaveLength(1)
  })

  it('three sides on walls and an open front: worked out again once the front closes the house', () => {
    // On fill, but uphill of the south wall is inside too, so drop the north one: its side needs the house to say.
    open(planAt(86, ring().slice(0, 3)))
    st().commit(p => putHouseOnTop(p, ['south', 'east', 'north'], 0.27))
    // No inside yet: the north and east walls go by the slope, uphill.
    expect(wall('north').retain).toMatchObject({ high: 'right', sideBy: 'house' })
    st().commit(p => drawWall(p, L, [2, 13], [2, 5], OUT))
    expect(['south', 'east', 'north'].map(n => wall(n).retain!.high)).toEqual(['left', 'left', 'left'])
  })

  it('a wall shared by two levels holds the higher floor’s ground', () => {
    const U = 'upper'
    const base = planAt(83, [{ ...ring()[1], retain: { high: 'left' } }])
    const box = (level: string, x0: number, x1: number): Wall[] =>
      [[x0, 5], [x1, 5], [x1, 13], [x0, 13]].map((a, i, all) => ({ id: `${level}${i}`, level, a: a as Vec2, b: all[(i + 1) % 4] as Vec2, ...OUT }))
    // The garage on its west (left) is 1.5 m below the slab on its east.
    const plan: Plan = { ...base, levels: [...base.levels, { id: U, name: 'Living', elevation: 1.5, height: 2.7, floorType: 'slab' }] }
    open(plan)
    st().commit(p => ({ ...p, walls: [...p.walls, ...box(L, 2, 12), ...box(U, 12, 20)] }))
    expect(wall('east').retain!.high).toBe('right')
    const found = earthSideOf(wall('east'), now(), survey.origin, terrain.grid)
    expect(found).toMatchObject({ by: 'levels', other: null })
    // The other way up: the west floor is the higher.
    open({ ...plan, levels: [{ ...plan.levels[0], elevation: 0 }, { ...plan.levels[1], elevation: -1.5 }], placement: { ...plan.placement, ffl: 87 }, walls: [{ ...ring()[1], retain: { high: 'right' } }] })
    st().commit(p => ({ ...p, walls: [...p.walls, ...box(L, 2, 12), ...box(U, 12, 20)] }))
    expect(wall('east').retain!.high).toBe('left')
  })

  it('a floor on piers leaves the ground as it is, so the slope decides', () => {
    const plan = planAt(86, ring())
    open({ ...plan, levels: [{ ...plan.levels[0], floorType: 'piers' }] })
    tickAll()
    expect(sides()).toBe('in out out in')
  })

  it('a height typed for the other side goes with it; a typed RL, a top and slopes stay', () => {
    open(planAt(83, ring({ highLevel: 85, askedHeight: 1.2, highBench: 3, top: 86, slopes: true })))
    tickAll()
    const r = wall('north').retain!
    expect(r).toMatchObject({ high: 'right', top: 86, slopes: true })
    expect(r.askedHeight).toBeUndefined()
    expect(r.highLevel).toBeUndefined()
    expect(r.lowLevel).toBeUndefined()
    // The ground outside typed as an RL: it's the finished level there, and stays on that side.
    open(planAt(84.3, ring({ lowLevel: 82, lowBench: 2 })))
    tickAll()
    expect(sides()).toBe('in in in in')
    expect(wall('north').retain).toMatchObject({ lowLevel: 82, lowBench: 2 })
    open(planAt(83, ring({ lowLevel: 84.9, lowBench: 2 })))
    tickAll()
    expect(wall('north').retain).toMatchObject({ high: 'right', highLevel: 84.9, highBench: 2 })
  })
})

describe('a side picked by hand', () => {
  it('sticks: ticking the house on, off and on again never turns it back', () => {
    open(planAt(83, ring()))
    // It holds the inside already; pressing that side picks it.
    setEarthSide('north', 'left', survey.origin, terrain.grid)
    expect(wall('north').retain!.sideBy).toBe('hand')
    tickAll()
    expect(sides()).toBe('out out in out')
    st().commit(p => takeHouseOffTop(p, NAMES))
    tickAll()
    expect(sides()).toBe('out out in out')
    // Turned by hand after it was worked out: it's his too, and nothing around it changes.
    setEarthSide('east', 'left', survey.origin, terrain.grid)
    st().commit(p => takeHouseOffTop(p, ['east']))
    st().commit(p => putHouseOnTop(p, ['east'], 0.27))
    expect(sides()).toBe('out in in out')
  })

  it('until he asks for it to be worked out', () => {
    open(planAt(83, ring()))
    setEarthSide('north', 'left', survey.origin, terrain.grid)
    tickAll()
    st().commit(p => workOutSide(p, 'north', survey.origin, terrain.grid))
    expect(wall('north').retain).toMatchObject({ high: 'right', sideBy: 'house' })
    // Picked as the lower side, it was filled up to hold it: that fill goes with the pick.
    setEarthSide('north', 'left', survey.origin, terrain.grid, 2)
    expect(wall('north').retain).toMatchObject({ high: 'left', sideBy: 'hand', filledSide: true })
    st().commit(p => workOutSide(p, 'north', survey.origin, terrain.grid))
    expect(wall('north').retain).toEqual({ high: 'right', sideBy: 'house' })
  })

  it('one answer for a whole new run is not a pick for each piece', () => {
    open(planAt(83, ring()))
    st().select({ type: 'wall', id: 'south' })
    useRetaining.setState({ newWall: 'south', run: NAMES })
    setEarthSide('south', 'right', survey.origin, terrain.grid)
    expect(sides()).toBe('out out out out')
    expect(NAMES.some(n => wall(n).retain!.sideBy)).toBe(false)
    // Nor is the height the first piece was filled to when the run was turned a level typed for it.
    open(planAt(83, ring({ high: 'right' })))
    st().select({ type: 'wall', id: 'north' })
    useRetaining.setState({ newWall: 'north', run: NAMES })
    setEarthSide('north', 'left', survey.origin, terrain.grid, 3)
    expect(wall('north').retain!.highLevel).toBeGreaterThan(85)
    tickAll()
    expect(sides()).toBe('out out out out')
    expect(wall('north').retain!.lowLevel).toBeUndefined()
  })

  it('goes with the wall when it’s copied and when the plan is flipped', () => {
    open(planAt(83, ring()))
    setEarthSide('north', 'left', survey.origin, terrain.grid)
    tickAll()
    const p = now()
    const all = p.walls.map(w => ({ type: 'wall' as const, id: w.id }))
    st().commit(() => pasteClip(p, copySelection(p, all)!, L, [15, 0]).plan)
    const copies = now().walls.filter(w => w.kind === 'retaining' && !NAMES.includes(w.id))
    expect(copies.map(w => [w.retain!.high, w.retain!.sideBy])).toEqual(NAMES.map(n => [wall(n, p).retain!.high, wall(n, p).retain!.sideBy]))
    open(p)
    st().commit(x => flipPlan(x, 'x'))
    // Mirrored, left is right: each still holds the inside or the outside it held.
    for (const n of NAMES) {
      expect(wall(n).retain!.high).toBe(wall(n, p).retain!.high === 'left' ? 'right' : 'left')
      expect(wall(n).retain!.sideBy).toBe(wall(n, p).retain!.sideBy)
    }
  })
})

describe('nothing turns by itself', () => {
  const old = () => putHouseOnTop(planAt(83, ring()), NAMES, 0.27)

  it('opening a saved project, and changing it, leave its earth sides alone', () => {
    const saved = normalizePlan(JSON.parse(JSON.stringify(old())))
    open(saved)
    expect(sides()).toBe('in in in in')
    st().commit(p => ({ ...p, placement: { ...p.placement, ffl: 87 } }))
    // A house wall cut in two on one is the same house wall.
    st().commit(p => {
      const h = p.walls.find(w => w.kind === 'external')!
      return { ...p, walls: [...p.walls.filter(w => w !== h), { ...h, id: 'h1', b: [6, 5] as Vec2 }, { ...h, id: 'h2', a: [6, 5] as Vec2 }] }
    })
    expect(sides()).toBe('in in in in')
    expect(NAMES.some(n => wall(n).retain!.sideBy)).toBe(false)
  })

  it('a saved plan put back over the open one is as it was saved', () => {
    open(planAt(83, ring()))
    sidesAsSaved(() => st().commit(() => old()))
    expect(sides()).toBe('in in in in')
  })

  it('a floor moved later leaves them, and the card says so', () => {
    open(planAt(83, ring()))
    tickAll()
    const text = () => earthSideNote(wall('north').retain!, earthSideOf(wall('north'), now(), survey.origin, terrain.grid))
    expect(text()).toBe('Worked out from the levels. Pick the other side to change it.')
    st().commit(p => ({ ...p, placement: { ...p.placement, ffl: 87 } }))
    expect(sides()).toBe('out out out out')
    expect(text()).toMatch(/^The levels have changed/)
  })

  it('keeps out of plans with no ground to go by', () => {
    setSideGround(null)
    open(planAt(83, ring()))
    tickAll()
    expect(sides()).toBe('in in in in')
  })
})

describe('the questions that come with a new house’s walls', () => {
  it('the first floor’s level, set as the walls close, is the one they go by', () => {
    // The floor starts far below: every side would be dug in. It's then set to the ground under the walls.
    open(planAt(70, ring()))
    const before = now()
    tickAll()
    expect(sides()).toBe('out out out out')
    floorToFirstWalls(before, survey, terrain.grid)
    expect(wall('south').retain!.high).toBe('left')
    expect(wall('north').retain!.high).toBe('right')
  })

  it('a floor answered as piers goes by the slope instead of a pad', () => {
    const plan = planAt(86, ring())
    open({ ...plan, levels: [{ ...plan.levels[0], floorType: undefined }] })
    tickAll()
    expect(sides()).toBe('in in in in')
    useFlow.setState({ ask: { space: { level: L, keys: [] }, more: false } })
    answerFloorType('piers')
    expect(sides()).toBe('in out out in')
  })
})
