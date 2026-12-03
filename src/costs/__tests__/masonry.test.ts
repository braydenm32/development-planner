// Walls drawn as masonry (the Wall tool's "External (masonry, 300 mm)") are priced as double brick
// whatever Materials picks for the rest of the house, on a line that says so; a house with none
// is priced exactly as before. Made-up houses only.

import { describe, expect, it } from 'vitest'
import type { Plan } from '../../plan/model'
import { designQuantities, isMasonryWall } from '../../plan/quantities'
import { box } from '../../plan/__tests__/fixtures'
import { choiceDeltas, estimate } from '../estimate'
import { emptyCosts } from '../model'
import { CHOICES, rateInfo } from '../rates'

const G = 'ground'

/** A 10 x 8 m box of brick veneer walls with a window and a door, the south wall `thickness` thick. */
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

const line = (e: ReturnType<typeof estimate>, id: string) => e.lines.find(l => l.id === id)

describe('walls drawn as masonry', () => {
  it('are the outside walls 300 mm thick or more', () => {
    expect(isMasonryWall({ kind: 'external', thickness: 0.3 })).toBe(true)
    expect(isMasonryWall({ kind: 'external', thickness: 0.27 })).toBe(false)
    expect(isMasonryWall({ kind: 'retaining', thickness: 0.3 })).toBe(false)
  })

  it('are measured apart, less the openings in them', () => {
    const none = designQuantities(house(), null, [])
    expect(none.walls.masonry).toMatchObject({ count: 0, gross: 0, net: 0 })
    const all = designQuantities(house(0.3, 0.3), null, [])
    expect(all.walls.masonry!.count).toBe(4)
    expect(all.walls.masonry!.gross).toBeCloseTo(all.walls.gross, 6)
    expect(all.walls.masonry!.net).toBeCloseTo(all.walls.net, 6)
    const one = designQuantities(house(0.3), null, [])
    expect(one.walls.masonry!.count).toBe(1)
    expect(one.walls.masonry!.ids).toEqual(['w_0'])
    // The south wall's run along the outline, 10 m and a little past each corner, by 2.7 m, less its window.
    expect(one.walls.masonry!.gross).toBeGreaterThan(10 * 2.7)
    expect(one.walls.masonry!.gross).toBeLessThan(10.6 * 2.7)
    expect(one.walls.masonry!.openings).toBeCloseTo(1.8 * 1.2, 9)
  })

  it('leave a house with none priced exactly as before: one walls line at the Materials choice', () => {
    const q = designQuantities(house(), null, [])
    const e = estimate(q, emptyCosts())
    expect(line(e, 'cladding-masonry')).toBeUndefined()
    expect(line(e, 'cladding')).toMatchObject({ rateId: 'wall-brick', qty: q.walls.net, from: 'Outside walls, less windows and doors' })
    // Without the masonry figures (quantities made before them), the same.
    const { masonry: _, ...older } = q.walls
    expect(estimate({ ...q, walls: older }, emptyCosts()).total).toBe(e.total)
  })

  it('are priced as double brick on a line of their own that says how many, whatever Materials picks', () => {
    const q = designQuantities(house(0.3), null, [])
    for (const pick of ['brick', 'weatherboard', 'fibre-cement']) {
      const e = estimate(q, { ...emptyCosts(), choices: { ...emptyCosts().choices, walls: pick } })
      const m = line(e, 'cladding-masonry')!
      expect(m.rateId).toBe('wall-double-brick')
      expect(m.label).toBe('External walls, double brick')
      expect(m.from).toBe('1 wall priced as masonry, as drawn, less windows and doors')
      expect(m.qty).toBeCloseTo(q.walls.masonry!.net, 9)
      expect(m.target).toEqual({ kind: 'walls', ids: ['w_0'] })
      const rest = line(e, 'cladding')!
      expect(rest.rateId).toBe(CHOICES.walls.options.find(o => o.id === pick)!.rate)
      expect(rest.from).toBe('The other outside walls, less windows and doors')
      expect(rest.qty + m.qty).toBeCloseTo(q.walls.net, 9)
      expect(rest.target!.ids).not.toContain('w_0')
    }
  })

  it('go on the one walls line when the whole house is double brick', () => {
    const q = designQuantities(house(0.3), null, [])
    const e = estimate(q, { ...emptyCosts(), choices: { ...emptyCosts().choices, walls: 'double-brick' } })
    expect(line(e, 'cladding-masonry')).toBeUndefined()
    expect(line(e, 'cladding')).toMatchObject({ rateId: 'wall-double-brick', label: 'External walls, double brick' })
    expect(line(e, 'cladding')!.qty).toBeCloseTo(q.walls.net, 9)
  })

  it('leave no empty line for the rest when every outside wall is masonry', () => {
    const q = designQuantities(house(0.3, 0.3), null, [])
    const e = estimate(q, emptyCosts())
    expect(line(e, 'cladding')).toBeUndefined()
    expect(line(e, 'cladding-masonry')!.from).toBe('4 walls priced as masonry, as drawn, less windows and doors')
    // Picking a cladding for the house then changes nothing.
    expect(Math.round(choiceDeltas(q, emptyCosts()).walls.weatherboard.total)).toBe(0)
  })

  it('have a rate that says where it comes from, as the others do', () => {
    const r = rateInfo('wall-double-brick')
    expect(r.group).toBe('walls')
    expect(r.unit).toBe('m²')
    expect(r.source).toMatch(/^Rough figure/)
    expect(r.rate).toBeGreaterThan(rateInfo('wall-brick').rate)
  })
})
