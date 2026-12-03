// Pocket (cavity sliding) doors: the wall their leaves slide into, their plan symbol and 3D leaf,
// and what's said when the wall beside them can't take the pocket.

import { describe, expect, it } from 'vitest'
import { DOOR_DEFAULT, emptyPlan, type Opening, type Plan } from '../model'
import { openingDetail } from '../openingDetail'
import { isGlassDoor, openingName, pocketClash, pocketLeaves, pocketSpans, setOpeningStyle, slidesInWall, styleSymbol } from '../openingStyles'
import { onSwing } from '../openingHit'

const door = (patch: Partial<Opening> = {}): Opening => ({ id: 'd', wall: 'w', kind: 'door', offset: 2, ...DOOR_DEFAULT, style: 'pocket', flipHinge: false, flipSwing: false, ...patch })
const plan = (...openings: Opening[]): Plan => ({
  ...emptyPlan({ e: 0, n: 0, rotation: 0, ffl: 100 }),
  walls: [{ id: 'w', level: 'level_ground', a: [0, 0], b: [4, 0], thickness: 0.11, kind: 'internal' }],
  openings,
})

describe('pocket doors', () => {
  it('are named, slide in the wall, and are not glass', () => {
    expect(openingName(door())).toBe('Pocket door')
    expect(openingName(door({ style: 'pocket-double' }))).toBe('Pocket door (pair)')
    expect(pocketLeaves('pocket-double')).toBe(2)
    expect(slidesInWall('pocket')).toBe(true)
    expect(isGlassDoor(door())).toBe(false)
    expect(onSwing(door(), plan().walls[0], [2, 0.5], 0.05)).toBe(false)
  })

  it('take their usual size when picked', () => {
    const p = plan(door({ style: undefined }))
    const o = setOpeningStyle(p, 'd', 'pocket-double').openings[0]
    expect(o.width).toBeCloseTo(1.64)
  })

  it('slide into the wall on the start side, the far side when flipped, or both for a pair', () => {
    expect(pocketSpans(door())).toEqual([[2 - 0.41 - 0.82, 2 - 0.41]])
    expect(pocketSpans(door({ flipHinge: true }))).toEqual([[2 + 0.41, 2 + 0.41 + 0.82]])
    expect(pocketSpans(door({ style: 'pocket-double', width: 1.64 }))).toEqual([
      [2 - 0.82 - 0.82, 2 - 0.82],
      [2 + 0.82, 2 + 0.82 + 0.82],
    ])
    expect(pocketSpans(door({ style: 'sliding' }))).toEqual([])
  })

  it('say when the wall ends before the pocket, or another opening is in the way', () => {
    expect(pocketClash(plan(door()), door())).toBeNull()
    const near = door({ offset: 0.8 })
    expect(pocketClash(plan(near), near)).toMatch(/^Its wall ends 430 mm before the pocket does/)
    expect(pocketClash(plan(near), { ...near, flipHinge: true })).toBeNull()
    const other: Opening = { ...door({ id: 'x', style: undefined, offset: 0.6 }) }
    expect(pocketClash(plan(door(), other), door())).toMatch(/^The door beside it is where its leaf slides to/)
  })

  it('draw the leaf shut across the opening and the cavity beside it', () => {
    const sym = styleSymbol(door(), [0, 0], [0.82, 0], [0, 1], 0.055)!
    expect(sym.lines).toHaveLength(3)
    expect(sym.light).toHaveLength(1)
    const xs = sym.light[0].map(p => p[0])
    expect(Math.min(...xs)).toBeCloseTo(-0.82)
    expect(Math.max(...xs)).toBeCloseTo(0)
    expect(styleSymbol(door({ style: 'pocket-double', width: 1.64 }), [0, 0], [1.64, 0], [0, 1], 0.055)!.light).toHaveLength(2)
  })

  it('show their leaf, or a pair, in 3D', () => {
    expect(openingDetail(door(), 0.11).filter(x => x.part === 'leaf')).toHaveLength(1)
    expect(openingDetail(door({ style: 'pocket-double', width: 1.64 }), 0.11).filter(x => x.part === 'leaf')).toHaveLength(2)
  })
})
