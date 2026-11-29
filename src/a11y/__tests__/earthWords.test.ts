// What a screen reader hears of the ground in Earthworks: the plan's name and the strip's (AP-13, AP-14).

import { describe, expect, it } from 'vitest'
import { earthSummary } from '../summary'
import { BAND_KEYS, bandName, deepestAlong, floorSaid, stripSummary } from '../../sectionStrip/words'
import { askRoom, useStripRoom } from '../../sectionStrip/store'

describe('the Earthworks plan, in words', () => {
  it('gives the cut, the fill, the batters at the boundary and the retaining walls with their heights', () => {
    const said = earthSummary({ cut: 48.81, fill: 48.4, maxCut: 1.523, maxFill: 0.8, boundarySides: 1, walls: [{ height: 0.98, engineer: true }] })
    expect(said).toBe(
      'Earthworks: cut 48.8 m³, at most 1.52 m deep; fill 48.4 m³, at most 0.80 m deep; the batters run into the boundary on 1 side; 1 retaining wall, holding back up to 0.98 m, which needs an engineer.',
    )
  })

  it('says when there is none of something', () => {
    expect(earthSummary({ cut: 0, fill: 3, maxCut: 0, maxFill: 0.3, boundarySides: 0, walls: [] })).toBe('Earthworks: no cut; fill 3.0 m³, at most 0.30 m deep; no retaining walls.')
    expect(earthSummary({ cut: 5, fill: 5, maxCut: 0.5, maxFill: 0.5, boundarySides: 2, walls: [{ height: 0.4, engineer: false }, { height: 0.9, engineer: true }] })).toContain(
      '2 retaining walls, holding back up to 0.90 m; 1 of them needs an engineer',
    )
  })
})

describe('the live section, in words', () => {
  // Natural ground falling 2 m along 20 m; the finished ground level at 45 in the middle.
  const d = {
    natural: [
      [
        [0, 46],
        [20, 44],
      ] as [number, number][],
    ],
    finished: [
      [
        [0, 46],
        [5, 45],
        [15, 45],
        [20, 44],
      ] as [number, number][],
    ],
    retaining: [{}] as never[],
    ends: ['west', 'east'] as [string, string],
  }

  it('finds the deepest cut and fill along the line', () => {
    const { cut, fill } = deepestAlong(d)
    expect(cut).toBeCloseTo(0.5, 6)
    expect(fill).toBeCloseTo(0.5, 6)
  })

  it('names the ground levels, the deepest cut and fill and the walls', () => {
    expect(stripSummary(d)).toBe('Live section through the house, west to east: ground from RL 44.00 to RL 46.00, cut up to 0.50 m deep and fill up to 0.50 m deep along it, 1 retaining wall.')
  })

  it('says what a level’s button does with keys, and where the floor went', () => {
    expect(BAND_KEYS).toMatch(/arrow keys move its floor/)
    expect(floorSaid('Living level', 45.84)).toBe('Living level floor RL 45.84')
  })
})

describe('the live section on a phone (AP-17)', () => {
  it('names a level by its first word on its band, so the tags leave the drawing room', () => {
    expect(bandName('Living level')).toBe('Living')
    expect(bandName('Ground floor')).toBe('Ground')
    expect(bandName('Bedroom wing')).toBe('Bedroom wing')
    expect(bandName('Level')).toBe('Level')
  })

  it('asks the shell to put the sheet away as it opens, each time anew', () => {
    const before = useStripRoom.getState().asks
    askRoom()
    askRoom()
    expect(useStripRoom.getState().asks).toBe(before + 2)
  })
})
