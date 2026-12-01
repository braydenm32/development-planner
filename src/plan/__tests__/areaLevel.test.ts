import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { allOnLevel, pasteClip, type Clip } from '../editing'
import { belongsWith, chosenTop, clearTop, kindPatch, newAreaFields, topChoices, touchedLevel, typedTop, AREA_STEP } from '../areaLevel'
import { areaGoesWith, areaTopRL, DECK_DEPTH, normalizePlan, SLAB_THICKNESS, type Area, type Plan } from '../model'
import { addArea, addLevelAbove, deleteLevel, updateArea } from '../ops'
import { earthworksPlatforms, slabPlatformId } from '../platforms'
import { planPages } from '../../share/pages'
import { garageFloor, splitLevels } from './fixtures'

const origin: Vec2 = [1000, 1000]
const L = 'level_ground'

/** Natural ground rising 0.1 m for each metre north, in the survey's frame. */
const slope = (base: number) => ({ sample: (_x: number, y: number) => base + 0.1 * y })
const flat = (z: number) => ({ sample: () => z })

/** The garage house (floor RL 84, frame = site + (5, 0)) without its patio. */
const house = (): Plan => ({ ...garageFloor(), areas: [] })

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

/** Out in the yard, well clear of the house: 3 x 3 m, centred 31.5 m north. */
const yard = rect(20, 30, 23, 33)
/** Against the entry's north wall (its outside face at y 14.0). */
const atEntry = rect(8.2, 14.0, 9.9, 16)

const add = (plan: Plan, kind: Area['kind'] & string, pts: Vec2[], place: ReturnType<typeof newAreaFields>) => {
  const next = addArea(plan, L, pts, 'Test', kind, place)
  return { plan: next, area: next.areas.at(-1)! }
}

describe('a new area starts at the ground', () => {
  it('puts a slab out in the yard where its own cut and fill balance, with the site', () => {
    const f = newAreaFields(house(), 'slab', yard, L, origin, slope(80))
    // Mean ground 80 + 3.15 = 83.15, plus the slab: its bed sits at the mean ground.
    expect(f).toMatchObject({ site: true, level: L, rl: 83.25 })
    expect(f.top).toBeUndefined()
    expect(f.said).toMatch(/RL 83\.25, where its own cut and fill balance/)
    // Never the house's floor (RL 84) for an area out in the yard.
    expect(areaTopRL(house(), { level: f.level, rl: f.rl })).not.toBe(84)
  })

  it('levels the slab’s bed at that level, and so balances cut and fill under it', () => {
    const { plan, area } = add(house(), 'slab', yard, newAreaFields(house(), 'slab', yard, L, origin, slope(80)))
    const p = earthworksPlatforms(plan, origin).find(x => x.id === slabPlatformId(area.id))!
    expect(p.level).toBeCloseTo(83.25 - SLAB_THICKNESS, 9)
  })

  it('puts a deck in the yard just clear of the highest ground under it', () => {
    const f = newAreaFields(house(), 'deck', yard, L, origin, slope(80))
    // Highest ground 83.3 at its north edge, then the frame and a gap.
    expect(f.rl).toBeCloseTo(83.3 + DECK_DEPTH + 0.15, 9)
    expect(f.rl).toBe(clearTop({ max: 83.3 }))
    expect(f.site).toBe(true)
  })

  it('leaves a lawn or garden bed on the ground, with no cut or fill', () => {
    const f = newAreaFields(house(), 'garden', yard, L, origin, slope(80))
    expect(f).toEqual({ level: L, site: true, said: null })
    const { plan } = add(house(), 'garden', yard, f)
    expect(earthworksPlatforms(plan, origin)).toHaveLength(1)
  })

  it('offers a step below the floor of the room it touches, with that room’s level', () => {
    const f = newAreaFields(house(), 'slab', atEntry, L, origin, flat(83.7))
    expect(f).toMatchObject({ level: L, top: -AREA_STEP })
    expect(f.site).toBeUndefined()
    expect(f.rl).toBeUndefined()
    expect(f.said).toBe('Its top is a step (150 mm) below the Entry floor, at RL 83.85. Change it on its card.')
  })

  it('doesn’t step a slab down from an upper floor over the ground, but a deck can', () => {
    const plan = splitLevels()
    const below = rect(0, -3, 8, -0.135)
    // The top level is showing, and stands over the lower wing, whose wall the slab is against.
    expect(touchedLevel(plan, below, 'level_top')?.level).toBe('level_top')
    const slab = newAreaFields(plan, 'slab', below, 'level_top', origin, flat(81.9))
    expect(slab).toMatchObject({ level: 'level_low', top: -AREA_STEP })
    const deck = newAreaFields(plan, 'deck', below, 'level_top', origin, flat(81.9))
    expect(deck).toMatchObject({ level: 'level_top', top: -AREA_STEP })
  })

  it('gives a driveway the level it touches, or the site, and leaves its levels to it', () => {
    expect(newAreaFields(house(), 'driveway', atEntry, L, origin, flat(83.7))).toEqual({ level: L, top: 0, said: null })
    expect(newAreaFields(house(), 'driveway', yard, L, origin, flat(83.7))).toEqual({ level: L, site: true, top: 0, said: null })
  })

  it('keeps to the floor with no ground under it, still with the site', () => {
    expect(newAreaFields(house(), 'slab', yard, L, origin, null)).toEqual({ level: L, site: true, top: 0, said: null })
  })
})

describe('the top level on the card', () => {
  it('shows which choice the top is at, and a typed level as its own', () => {
    const ground = slope(80)
    const { plan, area } = add(house(), 'slab', yard, newAreaFields(house(), 'slab', yard, L, origin, ground))
    const choices = topChoices(plan, area, origin, ground)
    expect(choices.map(c => c.id)).toEqual(['balance'])
    expect(chosenTop(plan, area, choices)?.id).toBe('balance')
    // Typed: an area with the site keeps an RL of its own, which no floor moves.
    const typed = updateArea(plan, area.id, typedTop(plan, area, 83.6))
    const a2 = typed.areas.at(-1)!
    expect(a2.rl).toBe(83.6)
    expect(chosenTop(typed, a2, choices)).toBeNull()
    const raised = { ...typed, placement: { ...typed.placement, ffl: 85 } }
    expect(areaTopRL(raised, a2)).toBe(83.6)
  })

  it('offers the step and the balance for a slab against the house', () => {
    const ground = flat(83.7)
    const { plan, area } = add(house(), 'slab', atEntry, newAreaFields(house(), 'slab', atEntry, L, origin, ground))
    const choices = topChoices(plan, area, origin, ground)
    expect(choices.map(c => [c.id, c.rl])).toEqual([
      ['step', 84 - AREA_STEP],
      ['floor', 84],
      ['balance', 83.8],
    ])
    expect(chosenTop(plan, area, choices)?.id).toBe('step')
    // A step below the floor follows the floor.
    const raised = { ...plan, placement: { ...plan.placement, ffl: 84.5 } }
    expect(areaTopRL(raised, area)).toBeCloseTo(84.5 - AREA_STEP, 9)
    // An older deck or slab at its floor shows as that choice.
    const level = updateArea(plan, area.id, choices[1].patch)
    expect(level.areas.at(-1)!.top).toBe(0)
    expect(chosenTop(level, level.areas.at(-1)!, choices)?.id).toBe('floor')
    const balanced = updateArea(plan, area.id, choices[2].patch).areas.at(-1)!
    expect(balanced.rl).toBe(83.8)
  })

  it('makes a lawn flat at a level, levelled as a slab is (Level this area)', () => {
    const ground = slope(80)
    const { plan, area } = add(house(), 'garden', yard, newAreaFields(house(), 'garden', yard, L, origin, ground))
    expect('rl' in area).toBe(false)
    const levelled = updateArea(plan, area.id, { rl: 83.15 })
    const lawn = levelled.areas.at(-1)!
    expect(topChoices(levelled, lawn, origin, ground).map(c => [c.id, c.rl])).toEqual([['balance', 83.15]])
    const p = earthworksPlatforms(levelled, origin).find(x => x.id === slabPlatformId(lawn.id))!
    expect(p).toMatchObject({ level: 83.15, fill: true })
    // Back to following the ground: no levelled ground at all.
    const back = updateArea(levelled, area.id, { rl: undefined })
    expect('rl' in back.areas.at(-1)!).toBe(false)
    expect(earthworksPlatforms(back, origin)).toHaveLength(1)
  })

  it('starts the top again for a new type, keeping what it goes with', () => {
    const ground = slope(80)
    const { plan, area } = add(house(), 'slab', yard, newAreaFields(house(), 'slab', yard, L, origin, ground))
    expect(kindPatch(plan, area, 'garden', origin, ground)).toEqual({ kind: 'garden', rl: undefined })
    expect(kindPatch(plan, area, 'deck', origin, ground)).toEqual({ kind: 'deck', rl: clearTop({ max: 83.3 }) })
    expect(kindPatch(plan, area, 'driveway', origin, ground)).toEqual({ kind: 'driveway' })
  })
})

describe('areas belong to the site, not a level', () => {
  /** The garage house with a first floor; its patio was drawn while the first floor showed. */
  const twoStoreys = () => {
    const plan = addLevelAbove(garageFloor()).plan
    const first = plan.levels.find(l => l.id !== L)!.id
    return { plan: { ...plan, areas: plan.areas.map(a => ({ ...a, level: first })) }, first }
  }

  it('keeps an older area with the level it had, and the same top and earthworks', () => {
    const { plan, first } = twoStoreys()
    const before = earthworksPlatforms(plan, origin)
    const loaded = normalizePlan(JSON.parse(JSON.stringify(plan)))
    expect(loaded.areas[0]).toEqual(plan.areas[0])
    expect(areaGoesWith(loaded.areas[0], first)).toBe(true)
    expect(earthworksPlatforms(loaded, origin)).toEqual(before)
  })

  it('moves to the site or another level without moving its top', () => {
    const { plan, first } = twoStoreys()
    const a = plan.areas[0]
    const top = areaTopRL(plan, a)
    const site = updateArea(plan, a.id, belongsWith(plan, a, null))
    expect(site.areas[0].site).toBe(true)
    expect(areaGoesWith(site.areas[0], first)).toBe(false)
    expect(areaTopRL(site, site.areas[0])).toBeCloseTo(top, 9)
    const ground = updateArea(site, a.id, belongsWith(site, site.areas[0], L))
    expect(ground.areas[0]).toMatchObject({ level: L })
    expect('site' in ground.areas[0]).toBe(false)
    expect(areaTopRL(ground, ground.areas[0])).toBeCloseTo(top, 9)
    expect(earthworksPlatforms(ground, origin)).toEqual(earthworksPlatforms(plan, origin))
  })

  it('reads a saved Belongs with and top RL back, and drops ones that make no sense', () => {
    const { plan } = twoStoreys()
    const good = { ...plan, areas: [{ ...plan.areas[0], site: true as const, rl: 83.5 }] }
    expect(normalizePlan(JSON.parse(JSON.stringify(good))).areas[0]).toEqual(good.areas[0])
    const bad = JSON.parse(JSON.stringify(plan))
    bad.areas[0].site = 'yes'
    bad.areas[0].rl = 'high'
    expect(normalizePlan(bad).areas[0]).toEqual(plan.areas[0])
  })

  it('is picked on every level, and pasted with the site when it goes with it', () => {
    const { plan, first } = twoStoreys()
    expect(allOnLevel(plan, L).filter(s => s.type === 'area')).toHaveLength(1)
    expect(allOnLevel(plan, first).filter(s => s.type === 'area')).toHaveLength(1)
    const site = { ...plan.areas[0], site: true as const, level: L }
    const clip = { walls: [], openings: [], rooms: [], areas: [site], roofs: [], stairs: [], furniture: [], sketch: [] } as unknown as Clip
    const pasted = pasteClip(plan, clip, first, [1, 0]).plan.areas.at(-1)!
    expect(pasted).toMatchObject({ site: true, level: L })
  })

  it('stays when a level goes, unless it goes with that level', () => {
    const { plan, first } = twoStoreys()
    const withSite = addArea(plan, first, yard, 'Lawn', 'garden', { level: first, site: true })
    const gone = deleteLevel(withSite, first)
    expect(gone.areas.map(a => a.name)).toEqual(['Lawn'])
    expect(gone.areas[0]).toMatchObject({ level: L, site: true })
    expect('rl' in gone.areas[0]).toBe(false)
  })

  it('puts a level’s plan page in the set only for areas that go with it', () => {
    const plan = { ...addLevelAbove(house()).plan }
    const first = plan.levels.find(l => l.id !== L)!.id
    const onlyWalls = { ...plan, walls: plan.walls.filter(w => w.level !== first) }
    const lawn = addArea(onlyWalls, first, yard, 'Lawn', 'garden', { level: L, site: true })
    expect(planPages(lawn).find(p => p.key === `floor:${first}`)?.drawn).toBe(false)
    const deck = addArea(onlyWalls, first, yard, 'Deck', 'deck', { level: first, top: 0 })
    expect(planPages(deck).find(p => p.key === `floor:${first}`)?.drawn).toBe(true)
  })
})
