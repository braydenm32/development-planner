import { describe, expect, it } from 'vitest'
import { pointInPolygon, signedArea, type Vec2 } from '../../lib/geom'
import { isWatertight } from '../../lib/terrainMesh'
import { normalizePlan, type Plan, type Roof } from '../model'
import { addLevelAbove, addRoof } from '../ops'
import { growRing, levelOutlines, roofGeometry } from '../roof'
import { houseRoofPieces, madeByRoofTool, reshapedByHand, roofTheHouse } from '../roofHouse'
import { ceilingRL, roofCoveredBy, roofEavesRL, roofName } from '../roofline'
import { usePlan } from '../store'
import { box, garageFloor, partUpper, splitLevels } from './fixtures'

const D = { type: 'hip' as const, pitch: 22.5, overhang: 0.45 }
const G = 'level_ground'
const UP = 'level_up'
const TYPES = ['hip', 'gable', 'skillion', 'flat', 'dutch'] as const

/** Points across a ring, on a grid, a little inside it. */
const samples = (ring: Vec2[], step = 0.25): Vec2[] => {
  const xs = ring.map(p => p[0])
  const ys = ring.map(p => p[1])
  const out: Vec2[] = []
  for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step)
    for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step) if (pointInPolygon(x, y, ring)) out.push([x, y])
  return out
}

describe('Roof the house (U16)', () => {
  it('puts one roof over a one-room house', () => {
    const plan = garageFloor()
    expect(plan.roofs).toHaveLength(0)
    const out = roofTheHouse(plan, D)
    expect(out.roofs).toHaveLength(1)
    expect(out.roofs[0]).toMatchObject({ type: 'hip', pitch: 22.5 })
  })

  it('gives each building one roof however many rooms it has, and is a no-op once roofed', () => {
    const plan = garageFloor()
    const two = { ...plan, rooms: [...plan.rooms, ...plan.rooms.map(r => ({ ...r, id: `${r.id}-b` }))] }
    const out = roofTheHouse(two, D)
    expect(out.roofs).toHaveLength(1)
    expect(roofTheHouse(out, D)).toBe(out)
  })

  it('leaves a plan with no rooms as it is', () => {
    const plan = { ...garageFloor(), rooms: [] }
    expect(roofTheHouse(plan, D)).toBe(plan)
  })

  it('makes a one-storey house the very roof it always did', () => {
    const plan = garageFloor()
    const [roof] = roofTheHouse(plan, D).roofs
    const [before] = addRoof(plan, G, levelOutlines(plan.walls)[0], D).roofs
    const { id: _a, auto: _b, ...now } = roof
    const { id: _c, ...then } = before
    expect(now).toEqual(then)
    expect(roofGeometry(roof).area).toBeCloseTo(roofGeometry(before).area, 9)
  })
})

describe('Roof this building with a smaller upper floor', () => {
  const plan = normalizePlan(partUpper())
  const out = roofTheHouse(plan, D)
  const upper = out.roofs.find(r => r.level === UP)!
  const lower = out.roofs.find(r => r.level === G)!

  it('roofs the upper floor, and the part of the ground floor that sticks out from under it', () => {
    expect(out.roofs).toHaveLength(2)
    // The upper roof is the upper floor's outline, as a roof over a level always was.
    expect(signedArea(upper.pts)).toBeCloseTo(12.27 * 7.27, 6)
    expect(upper.sides).toBeUndefined()
    // The lower roof covers the garage strip only: 12.27 × 3 m, from the front wall to the upper floor's wall.
    expect(signedArea(lower.pts)).toBeCloseTo(12.27 * 3, 6)
    expect(Math.max(...lower.pts.map(p => p[1]))).toBeCloseTo(2.865, 9)
  })

  it('puts nothing of the lower roof inside the upper floor', () => {
    const upperFloor = levelOutlines(out.walls.filter(w => w.level === UP))[0]
    const g = roofGeometry(lower)
    // Not even its overhang: on the side against the upper floor's wall it has none.
    for (const p of g.outline) expect(pointInPolygon(p[0], p[1], growRing(upperFloor, -0.001))).toBe(false)
    expect(roofCoveredBy(out, lower)).toBeUndefined()
    // And it stays below the upper floor's ceiling where it meets that wall.
    expect(roofEavesRL(out, lower) + g.height).toBeLessThan(ceilingRL(out, UP))
  })

  it('leaves no part of the house unroofed', () => {
    const roofed = out.roofs.map(r => roofGeometry(r).outline)
    const ground = levelOutlines(out.walls.filter(w => w.level === G))[0]
    for (const p of samples(ground)) expect(roofed.some(o => pointInPolygon(p[0], p[1], o))).toBe(true)
  })

  it('has the lower roof rise to the upper wall and stop there (a hip that dies into the wall)', () => {
    expect(lower.type).toBe('hip')
    const back = lower.pts.findIndex((p, i) => {
      const q = lower.pts[(i + 1) % lower.pts.length]
      return Math.abs(p[1] - 2.865) < 1e-9 && Math.abs(q[1] - 2.865) < 1e-9
    })
    expect(lower.sides?.[back]).toBe('wall')
    expect(lower.sides?.filter(s => s !== 'eaves')).toEqual(['wall'])
    // A skillion's low side is the front, across from that wall.
    const skillion = roofTheHouse(plan, { ...D, type: 'skillion' }).roofs.find(r => r.level === G)!
    expect(skillion.pts[skillion.lowEdge][1]).toBeCloseTo(-0.135, 9)
  })

  it('takes each roof’s eaves from its own level’s floor and ceiling height', () => {
    expect(roofEavesRL(out, upper)).toBeCloseTo(84 + 3.0 + 2.55, 9)
    expect(roofEavesRL(out, lower)).toBeCloseTo(84 + 2.7, 9)
  })

  it('names each roof by what it covers', () => {
    expect(roofName(out, upper)).toBe('Roof over Upper level')
    expect(roofName(out, lower)).toBe('Lower roof over Garage')
  })

  it('builds every roof type as a closed solid', () => {
    for (const type of TYPES) {
      const made = roofTheHouse(plan, { ...D, type })
      for (const r of made.roofs) {
        const g = roofGeometry(r)
        expect(g.error, `${type} ${roofName(made, r)}`).toBeNull()
        expect(isWatertight(g.mesh.tris), `${type} ${roofName(made, r)}`).toBe(true)
      }
    }
  })

  it('is one undo step', () => {
    const st = usePlan.getState()
    st.load(plan)
    st.commit(p => roofTheHouse(p, D))
    expect(usePlan.getState().plan!.roofs).toHaveLength(2)
    usePlan.getState().undo()
    expect(usePlan.getState().plan!.roofs).toHaveLength(0)
  })

  it('run again, replaces the roofs it made and keeps those drawn by hand', () => {
    expect(roofTheHouse(out, D)).toBe(out)
    // An old full hip over the whole ground floor, as it used to make: replaced by the lower roof.
    const old = addRoof(plan, G, levelOutlines(plan.walls.filter(w => w.level === G))[0], D)
    expect(madeByRoofTool(old, old.roofs[0])).toBe(true)
    const fixed = roofTheHouse(old, D)
    expect(fixed.roofs.map(r => roofName(fixed, r)).sort()).toEqual(['Lower roof over Garage', 'Roof over Upper level'])
    expect(fixed.roofs.some(r => r.id === old.roofs[0].id)).toBe(false)
    // A porch roof drawn by hand stays, and a part it already covers gets no second roof.
    const drawn = addRoof(plan, G, [
      [-0.135, -0.135],
      [11.865, -0.135],
      [11.865, 2.865],
      [-0.135, 2.865],
    ], { type: 'skillion', pitch: 5, overhang: 0.3 })
    const again = roofTheHouse(drawn, D)
    expect(again.roofs).toHaveLength(2)
    expect(again.roofs[0]).toBe(drawn.roofs[0])
    // A roof it made and then reshaped by hand is the person's own.
    const lowerId = lower.id
    const reshaped: Plan = { ...out, roofs: out.roofs.map(r => (r.id === lowerId ? reshapedByHand(r, r.pts.map(p => [p[0], p[1] - 0.5] as Vec2)) : r)) }
    const kept = roofTheHouse(reshaped, D)
    expect(kept.roofs.find(r => r.id === lowerId)).toBe(reshaped.roofs.find(r => r.id === lowerId))
  })

  it('keeps the type and pitch of a roof it made when nothing about it changes', () => {
    const changed: Plan = { ...out, roofs: out.roofs.map(r => (r.id === upper.id ? { ...r, type: 'gable', pitch: 30 } : r)) }
    expect(roofTheHouse(changed, D)).toBe(changed)
  })

  it('roofs just the building clicked, on each of its levels', () => {
    const shed = box(G, 'shed', 20, 0, 23, 3)
    const two = normalizePlan({ ...partUpper(), walls: [...partUpper().walls, ...shed], rooms: [...partUpper().rooms, { id: 'r_shed', level: G, name: 'Shed', at: [21.5, 1.5] }] })
    const clicked = roofTheHouse(two, D, { level: G, at: [6, 1.5] })
    expect(clicked.roofs.map(r => roofName(clicked, r)).sort()).toEqual(['Lower roof over Garage', 'Roof over Upper level'])
    const shedOnly = roofTheHouse(two, D, { level: G, at: [21.5, 1.5] })
    expect(shedOnly.roofs).toHaveLength(1)
    expect(roofTheHouse(two, D, { level: G, at: [50, 50] })).toBe(two)
  })
})

describe('Roof this building over other kinds of house', () => {
  it('gives a plain two-storey box the one roof it always did', () => {
    const one: Plan = normalizePlan({ ...garageFloor(), walls: box(G, 'b', 0, 0, 10, 8), rooms: [{ id: 'r', level: G, name: 'Living', at: [5, 4] }], areas: [] })
    const up = addLevelAbove(one).plan
    const top = up.levels.find(l => l.id !== G)!.id
    const out = roofTheHouse(up, D)
    expect(out.roofs).toHaveLength(1)
    expect(out.roofs[0].level).toBe(top)
    expect(out.roofs[0].sides).toBeUndefined()
    expect(out.roofs[0].name).toBeUndefined()
    expect(roofName(out, out.roofs[0])).toBe(`Roof over ${up.levels.find(l => l.id === top)!.name}`)
  })

  it('gives a level wholly under another no roof, and one beside a higher level no overhang into it', () => {
    const s = normalizePlan(splitLevels())
    const out = roofTheHouse(s, D)
    expect(out.roofs.map(r => r.level).sort()).toEqual(['level_mid', 'level_top'])
    const mid = out.roofs.find(r => r.level === 'level_mid')!
    // The middle level meets the top level's wall (which stands where its eaves are) along y = 6.
    const i = mid.pts.findIndex((p, k) => Math.abs(p[1] - 5.865) < 1e-9 && Math.abs(mid.pts[(k + 1) % mid.pts.length][1] - 5.865) < 1e-9)
    expect(mid.sides?.[i]).toBe('gutter')
    expect(Math.min(...roofGeometry(mid).outline.map(p => p[1]))).toBeCloseTo(5.865, 9)
    // The top level's own roof overhangs the middle level's roof, which is lower: open eaves.
    expect(out.roofs.find(r => r.level === 'level_top')!.sides).toBeUndefined()
    for (const r of out.roofs) expect(isWatertight(roofGeometry(r).mesh.tris)).toBe(true)
  })

  it('cuts a lower roof all round a smaller upper floor into pieces it can build, covering the rest of the ground floor', () => {
    const p: Plan = normalizePlan({
      ...partUpper(),
      walls: [...box(G, 'g', 0, 0, 14, 12), ...box(UP, 'u', 3, 3, 11, 9)],
      rooms: [
        { id: 'r_g', level: G, name: 'Living', at: [1, 1] },
        { id: 'r_u', level: UP, name: 'Bedroom', at: [7, 6] },
      ],
    })
    const pieces = houseRoofPieces(p).filter(x => x.level === G)
    expect(pieces.length).toBeGreaterThanOrEqual(2)
    const ground = signedArea(levelOutlines(p.walls.filter(w => w.level === G))[0])
    const upper = signedArea(levelOutlines(p.walls.filter(w => w.level === UP))[0])
    expect(pieces.reduce((t, x) => t + signedArea(x.pts), 0)).toBeCloseTo(ground - upper, 6)
    const out = roofTheHouse(p, D)
    for (const r of out.roofs) {
      const g = roofGeometry(r)
      expect(g.error).toBeNull()
      expect(isWatertight(g.mesh.tris)).toBe(true)
      if (r.level === G) expect(roofEavesRL(out, r) + g.height).toBeLessThan(ceilingRL(out, UP))
    }
  })

  it('leaves out a strip a wall’s width wide where a level above shares a wall line', () => {
    // The upper floor drawn 20 mm off the ground floor's side wall: no sliver of roof beside it.
    const p: Plan = normalizePlan({ ...partUpper(), walls: [...box(G, 'g', 0, 0, 12, 10), ...box(UP, 'u', 0.02, 3, 12, 10)] })
    const out = roofTheHouse(p, D)
    const lower = out.roofs.find(r => r.level === G)!
    expect(lower.pts).toHaveLength(4)
    expect(signedArea(lower.pts)).toBeCloseTo(12.27 * 3, 6)
  })

  it('takes the sides of roofs it made along when they follow moved walls or are flipped', async () => {
    const { refitRoof } = await import('../roofFollow')
    const lower = roofTheHouse(normalizePlan(partUpper()), D).roofs.find(r => r.level === G)! as Roof
    const back = lower.sides!.indexOf('wall')
    const moved = lower.pts.map(p => [p[0], p[1] < 0 ? p[1] - 1 : p[1]] as Vec2)
    expect(refitRoof(lower, moved).sides![back]).toBe('wall')
  })
})
