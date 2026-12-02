// A builder's plan's outline as a house: outside walls with their outer face on the outline and
// one room; on the block as one undo step; flipped and turned where it stands, each one step.

import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { pointInPolygon, signedArea, type Vec2 } from '../../lib/geom'
import { EXT } from '../../starters/build'
import { emptyPlan, toSite, type Plan } from '../../plan/model'
import { houseBounds } from '../../plan/ops'
import { houseOutline } from '../../components/planNumbers'
import { defaultPlacement, ringsCentre } from '../../plan/placement'
import { usePlan } from '../../plan/store'
import { withStreetSide } from '../../plan/streetSide'
import { readSite } from '../../safety/files'
import { sketchSurvey } from '../../start/sketch'
import { hasHouse, placeStarter } from '../../starters/place'
import { fitHouse, flipHouse, insetRing, insidePoint, outlineInMetres, turnHouseQuarter } from '../house'
import { bestOfBoth, fitSpotName, type FitSpot } from '../spots'
import { flipFitted, turnFitted } from '../store'

/** 14 m by 10 m less a 6 m by 4 m corner: 116 m². */
const L: Vec2[] = [
  [0, 0],
  [14, 0],
  [14, 6],
  [8, 6],
  [8, 10],
  [0, 10],
]

/** A sketch block, rising 2 m to the back, street to the south, and the empty plan on it. */
function block() {
  const site = readSite(sketchSurvey({ width: 20, depth: 40, fall: 2, street: 'S' }))
  const plan = withStreetSide(emptyPlan(defaultPlacement(site.survey, site.terrain)), site.survey.boundary, 'S')
  return { site, plan }
}

/** The middle of the house's bounds on the block: flipping keeps it. */
const middle = (p: Plan, origin: Vec2 = [0, 0]): Vec2 => {
  const b = houseBounds(p)!
  return toSite([(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2], p.placement, origin)
}

/** The middle of the house's outline on the block, which a turn turns about (as Design › Place turns it). */
const centre = (p: Plan): Vec2 => toSite(ringsCentre(houseOutline(p).rings)!, p.placement, [0, 0])

describe('the outline as a house', () => {
  it('moves a ring in or out, side by side', () => {
    const sq: Vec2[] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]
    expect(insetRing(sq, 0.5)).toEqual([
      [0.5, 0.5],
      [9.5, 0.5],
      [9.5, 9.5],
      [0.5, 9.5],
    ])
    expect(Math.abs(signedArea(insetRing(L, -0.2)))).toBeCloseTo(116 + 0.2 * 48 + 0.04 * (5 - 1), 6)
    expect(pointInPolygon(...insidePoint(L), L)).toBe(true)
  })

  it('takes page points to metres, its lower left corner at nought, anticlockwise', () => {
    const pts: Vec2[] = [
      [100, 300],
      [100, 200],
      [400, 200],
      [400, 300],
    ]
    const m = outlineInMetres(pts, 0.05)
    expect(signedArea(m)).toBeGreaterThan(0)
    expect(Math.min(...m.map(p => p[0]))).toBe(0)
    expect(Math.min(...m.map(p => p[1]))).toBe(0)
    expect(Math.abs(signedArea(m))).toBeCloseTo(15 * 5, 6)
  })

  it('has outside walls whose outer face is the outline, and one room named for the plan', () => {
    const house = fitHouse([...L].reverse(), { name: 'Acacia' })!
    expect(house.walls).toHaveLength(6)
    expect(house.walls.every(w => w.kind === 'external' && w.thickness === EXT && w.level === 'level_ground')).toBe(true)
    // The walls join up, end to start.
    house.walls.forEach((w, i) => expect(w.b).toEqual(house.walls[(i + 1) % 6].a))
    const outer = insetRing(
      house.walls.map(w => w.a),
      -EXT / 2,
    )
    expect(Math.abs(signedArea(outer))).toBeCloseTo(116, 2)
    expect(house.rooms).toEqual([expect.objectContaining({ name: 'Acacia', type: 'other' })])
    expect(pointInPolygon(...house.rooms[0].at, L)).toBe(true)
    expect(hasHouse(house)).toBe(true)
    expect(fitHouse(L, { name: ' ' })!.rooms[0].name).toBe('Builder’s plan')
    expect(
      fitHouse(
        [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
        { name: 'x' },
      ),
    ).toBeNull()
  })
})

describe('on the block', () => {
  it('goes in as one undo step, every wall on the block', () => {
    const { site, plan } = block()
    const st = usePlan.getState()
    st.load(plan)
    const placed = placeStarter(plan, fitHouse(L, { name: 'Acacia' })!, site, 'replace')
    st.commit(() => placed.plan)
    const now = usePlan.getState()
    expect(now.past).toHaveLength(1)
    expect(now.plan!.walls.filter(w => w.kind === 'external')).toHaveLength(6)
    for (const w of now.plan!.walls) for (const e of [w.a, w.b]) expect(pointInPolygon(...toSite(e, now.plan!.placement, site.survey.origin), site.survey.boundary)).toBe(true)
    now.undo()
    expect(usePlan.getState().plan).toBe(plan)
  })

  it('flips left to right and turns a quarter turn clockwise about its middle, where it stands', () => {
    const { site, plan } = block()
    const placed = placeStarter(plan, fitHouse(L, { name: 'Acacia' })!, site, 'replace').plan
    const mid = middle(placed)
    const flipped = flipHouse(placed)
    expect(middle(flipped)[0]).toBeCloseTo(mid[0], 6)
    expect(middle(flipped)[1]).toBeCloseTo(mid[1], 6)
    // The missing corner moves to the other side.
    const corner = (p: Plan) => {
      const xs = p.walls.map(w => w.a[0])
      const lo = Math.min(...xs)
      const hi = Math.max(...xs)
      // The wall end at the notch is the one not at either side.
      return p.walls.some(w => Math.abs(w.a[0] - lo) > 0.5 && Math.abs(w.a[0] - hi) > 0.5 && w.a[0] - lo < (hi - lo) / 2) ? 'left' : 'right'
    }
    expect(corner(flipped)).not.toBe(corner(placed))
    const c = centre(placed)
    let turned = placed
    for (let k = 1; k <= 4; k++) {
      turned = turnHouseQuarter(turned)
      expect(centre(turned)[0]).toBeCloseTo(c[0], 3)
      expect(centre(turned)[1]).toBeCloseTo(c[1], 3)
      if (k === 1) expect(((turned.placement.rotation - placed.placement.rotation + 360) % 360) - 270).toBeCloseTo(0, 6)
    }
    expect(Math.cos(((turned.placement.rotation - placed.placement.rotation) * Math.PI) / 180)).toBeCloseTo(1, 9)
  })

  it('Flip and Rotate 90° on the card are each one undo step, and do nothing with no house', () => {
    const { site, plan } = block()
    const placed = placeStarter(plan, fitHouse(L, { name: 'Acacia' })!, site, 'replace').plan
    usePlan.getState().load(placed)
    flipFitted()
    expect(usePlan.getState().past).toHaveLength(1)
    turnFitted(site.survey)
    expect(usePlan.getState().past).toHaveLength(2)
    usePlan.getState().undo()
    usePlan.getState().undo()
    expect(usePlan.getState().plan).toBe(placed)
    usePlan.getState().load(plan)
    flipFitted()
    turnFitted(site.survey)
    expect(usePlan.getState().past).toHaveLength(0)
  })
})

describe('the best spots, as drawn and flipped', () => {
  const spot = (x: number, total: number, flipped: boolean): FitSpot => ({
    flipped,
    spot: { at: [x, 0], rotation: 0, placement: { e: x, n: 0, rotation: 0, ffl: 0 }, floor: 0, total, parts: [], cut: 0, fill: 0, fails: 0 },
  })
  it('keeps the best three, a spot as drawn and the same spot flipped both, the same spot twice once', () => {
    const top = bestOfBoth([spot(0, 70, false), spot(0, 80, true), spot(0, 69, false), spot(10, 60, false), spot(20, 50, true)], 3)
    expect(top.map(s => [s.spot.total, s.flipped])).toEqual([
      [80, true],
      [70, false],
      [60, false],
    ])
    expect(fitSpotName(0, top[0])).toBe('Best spot 1, flipped')
    expect(fitSpotName(1, top[1])).toBe('Best spot 2')
  })
})
