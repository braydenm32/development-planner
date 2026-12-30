import { describe, expect, it } from 'vitest'
import { readSite } from '../../safety/files'
import { analyzeLayers } from '../../lib/survey'
import { parseDxf } from '../../lib/dxf'
import { isLevel, slopeText } from '../../components/siteWords'
import { streetSideLabel, streetUnsetNote } from '../../phone/streetSideWords'
import { guessCount, madeBlock } from '../../site/layersSeen'
import { chipFit, aboveStreet, describeSketch, fallChoiceOf, fallNumbers, FLAT, noSize, ROUGH_SIZE, sketchDxf, readSketchSize, sketchGround, sketchName, sketchProblems, sketchSurvey, SKETCH_DATUM, starterBlock, type SketchBlock } from '../sketch'

const block = (b: Partial<SketchBlock> = {}): SketchBlock => ({ width: 15, depth: 30, fall: 0, street: 'S', ...b })

describe('a sketch block', () => {
  it('reads as a flat block of the size asked for', () => {
    const s = sketchSurvey(block())
    expect(s.fileName).toBe('Sketch block 15 × 30 m')
    expect(s.sketch).toEqual(block())
    const { survey, terrain } = readSite(s)
    // 15 × 30 = 450 m², perimeter 2 × (15 + 30) = 90 m
    expect(terrain.stats.area).toBeCloseTo(450, 6)
    expect(terrain.stats.perimeter).toBeCloseTo(90, 6)
    expect(terrain.stats.minRL).toBeCloseTo(SKETCH_DATUM, 6)
    expect(terrain.stats.maxRL).toBeCloseTo(SKETCH_DATUM, 6)
    expect(terrain.stats.maxSlopePct).toBeCloseTo(0, 6)
    expect(survey.boundaryIsGuess).toBe(false)
    expect(survey.contours).toEqual([])
  })

  it('runs the width along the street, whichever side it is on', () => {
    for (const street of ['N', 'S'] as const) {
      const { survey } = readSite(sketchSurvey(block({ street })))
      const xs = survey.boundary.map(p => p[0])
      const ys = survey.boundary.map(p => p[1])
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(15, 6)
      expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(30, 6)
    }
    for (const street of ['E', 'W'] as const) {
      const { survey } = readSite(sketchSurvey(block({ street })))
      const xs = survey.boundary.map(p => p[0])
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(30, 6)
    }
  })

  it('rises by the fall from the street to the back, as a plane', () => {
    // Street to the north, 2 m fall over 30 m: the ground drops 2 m going north, 1 in 15 (6.67%).
    const b = block({ fall: 2, street: 'N' })
    const { terrain, survey } = readSite(sketchSurvey(b))
    // The Site panel's range reads grid points inside the boundary, so it stops a grid cell short of each edge.
    expect(terrain.stats.maxRL - terrain.stats.minRL).toBeCloseTo(2, 1)
    expect(terrain.stats.minRL).toBeCloseTo(SKETCH_DATUM, 1)
    expect(terrain.stats.meanSlopePct).toBeCloseTo((2 / 30) * 100, 1)
    expect(terrain.stats.fallBearing).toBeCloseTo(0, 0) // falls towards the street, north
    // halfway back, halfway up
    const x = 7.5
    const y = 15
    expect(terrain.grid.sample(x, y)).toBeCloseTo(SKETCH_DATUM + 1, 2)
    expect(sketchGround(b, x, y)).toBeCloseTo(SKETCH_DATUM + 1, 9)
    expect(survey.contours.length).toBeGreaterThan(0)
    for (const c of survey.contours) expect(c.z).toBeGreaterThan(SKETCH_DATUM)
  })

  it('reads the start screen’s fields, or no size at all', () => {
    expect(readSketchSize('', '', '', 'S')).toEqual({ ...ROUGH_SIZE, fall: 0, street: 'S', rough: true })
    expect(sketchName(readSketchSize('', '', '', 'S'))).toBe('Sketch block (size not set)')
    expect(readSketchSize('16.5', '40', '1,5', 'E')).toEqual({ width: 16.5, depth: 40, fall: 1.5, street: 'E' })
    expect(sketchName(readSketchSize('16.5', '40', '', 'E'))).toBe('Sketch block 16.5 × 40 m')
    expect(() => readSketchSize('15', '', '', 'S')).toThrow(/both the width and the depth/)
    expect(() => readSketchSize('2', '30', '', 'S')).toThrow(/between 5 and 500/)
    expect(() => readSketchSize('15', 'abc', '', 'S')).toThrow(/depth/)
    expect(() => readSketchSize('15', '30', '45', 'S')).toThrow(/fall/)
  })

  it('says what is wrong with every box at once, not just the first (AX-17)', () => {
    expect(sketchProblems('abc', '-5', '999')).toEqual({
      width: 'The block’s width needs to be between 5 and 500 m.',
      depth: 'The block’s depth needs to be between 5 and 500 m.',
      fall: 'The fall needs to be within 30 m.',
    })
    // Only the empty one of the pair is marked, and a good set has nothing to say.
    expect(sketchProblems('15', '', '')).toEqual({ depth: 'Type both the width and the depth, or leave both empty to set them later.' })
    expect(sketchProblems('15', '30', '1,5')).toEqual({})
    expect(sketchProblems('', '', '')).toEqual({})
    // A sheet with no size still can't take an absurd fall.
    expect(sketchProblems('', '', '999')).toEqual({ fall: 'The fall needs to be within 30 m.' })
  })

  it('puts a starter house on the size typed, else the rough sheet, keeping the street and fall picked', () => {
    expect(starterBlock('15', '30', '-2', 'N', '1')).toEqual({ width: 15, depth: 30, fall: -2, cross: 1, street: 'N' })
    // A size half typed or wrong: the rough sheet, still facing the street picked and falling as picked.
    expect(starterBlock('15', '', '-2', 'N')).toEqual({ ...ROUGH_SIZE, fall: -2, street: 'N', rough: true })
    expect(starterBlock('abc', '30', '', 'E', '-1')).toEqual({ ...ROUGH_SIZE, fall: 0, cross: -1, street: 'E', rough: true })
    expect(starterBlock('', '', '', 'W')).toEqual({ ...ROUGH_SIZE, fall: 0, street: 'W', rough: true })
    // A fall that can't be read is marked on the screen, not guessed.
    expect(() => starterBlock('15', '30', '45', 'S')).toThrow(/fall/)
    expect(() => starterBlock('', '', '', 'S', 'x')).toThrow(/side to side/)
  })
})

describe('a sketch block has no survey leftovers (HO-17, CB-31, LD-16, DB-33, HO-39, HO-21)', () => {
  it('reports the fall as it was typed, right to the block’s corners', () => {
    // The cells inside the boundary stop short of its corners: 2 m read 1.98 m, 3 m read 2.97 m.
    for (const fall of [2, 3, -3, 6]) {
      const { terrain } = readSite(sketchSurvey(block({ fall, street: 'W' })))
      // As Site › Block prints them, to 10 mm.
      expect((terrain.stats.maxRL - terrain.stats.minRL).toFixed(2)).toBe(Math.abs(fall).toFixed(2))
      expect(terrain.stats.minRL.toFixed(2)).toBe(Math.min(SKETCH_DATUM, SKETCH_DATUM + fall).toFixed(2))
    }
  })

  it('has no layer guesses to check, though its own layers have uses', () => {
    const s = sketchSurvey(block({ fall: 2 }))
    const layers = analyzeLayers(parseDxf(s.dxfText))
    expect(layers.length).toBe(3)
    expect(madeBlock(s)).toBe(true)
    expect(guessCount(layers, s)).toBe(0)
    // A real survey with the same layers still asks.
    expect(guessCount(layers, { fileName: 'site.dxf', roles: s.roles })).toBe(3)
    expect(madeBlock({})).toBe(false)
  })

  it('takes a length typed with its m, and knows when no size was typed at all', () => {
    expect(readSketchSize('18m', '32.5 m', '1 M', 'S')).toEqual({ width: 18, depth: 32.5, fall: 1, street: 'S' })
    expect(sketchProblems('18mm', '30', '').width).toMatch(/between 5 and 500/)
    expect(noSize('', '  ')).toBe(true)
    expect(noSize('18', '')).toBe(false)
  })

  it('says the size it was drawn at when none was given', () => {
    expect(describeSketch(readSketchSize('', '', '', 'S'))).toBe('20 × 40 m (default size, not set yet), flat, street to the south')
    expect(describeSketch(block({ fall: -3, street: 'W' }))).toBe('15 × 30 m, 3 m down to the back, street to the west')
  })

  it('reads a level block as Level, with no ratio and no low side', () => {
    const { terrain } = readSite(sketchSurvey(block()))
    expect(slopeText(terrain.stats.meanSlopePct)).toBe('Level')
    expect(slopeText(0.4)).toBe('Level')
    expect(slopeText(4)).toBe('1 in 25.0 (4%)')
    expect(isLevel(terrain.stats)).toBe(true)
    // Until it's set it says so: the low side isn't quietly taken for the street.
    expect(streetSideLabel('auto')).toBe('Not set')
    expect(streetUnsetNote('south')).toBe('Not set yet: Street view in 3D looks from the low side (south) until it is.')
    expect(streetUnsetNote('south', true)).toBe('Not set yet: Street view in 3D looks from the south until it is.')
    expect(streetSideLabel('S')).toBe('South side')
  })

  it('gives heights above the street, not off the made-up RL 100', () => {
    expect(aboveStreet(102)).toBe('2.00 m above the street')
    expect(aboveStreet(99.25)).toBe('0.75 m below the street')
    expect(aboveStreet(100.004)).toBe('level with the street')
  })
})

describe('a sketch block that falls sideways (HO-21)', () => {
  it('turns the way picked into the fall back and the fall across, in plain words', () => {
    expect(fallNumbers(FLAT)).toEqual({ fall: '', cross: '' })
    expect(fallNumbers({ ...FLAT, way: 'front', amount: '2' })).toEqual({ fall: '2', cross: '' })
    expect(fallNumbers({ ...FLAT, way: 'back', amount: '2' })).toEqual({ fall: '-2', cross: '' })
    // A minus typed as well is the same way, not the opposite.
    expect(fallNumbers({ ...FLAT, way: 'back', amount: '-2' })).toEqual({ fall: '-2', cross: '' })
    expect(fallNumbers({ ...FLAT, way: 'left', amount: '1.5' })).toEqual({ fall: '', cross: '1.5' })
    expect(fallNumbers({ ...FLAT, way: 'right', amount: '1.5' })).toEqual({ fall: '', cross: '-1.5' })
    expect(fallNumbers({ ...FLAT, way: 'both', front: '2', frontTo: 'back', side: '1', sideTo: 'left' })).toEqual({ fall: '-2', cross: '1' })
    // And back again, for changing it under Site › Block.
    for (const c of [{ ...FLAT, way: 'front' as const, amount: '2' }, { ...FLAT, way: 'right' as const, amount: '1.5' }]) expect(fallNumbers(fallChoiceOf(readSketchSize('15', '30', fallNumbers(c).fall, 'S', fallNumbers(c).cross)))).toEqual(fallNumbers(c))
    expect(fallChoiceOf({ fall: -2, cross: 1 })).toMatchObject({ way: 'both', front: '2', frontTo: 'back', side: '1', sideTo: 'left' })
    expect(fallChoiceOf({ fall: 0 })).toEqual(FLAT)
  })

  it('falls to the left as seen from the street, whichever side the street is on', () => {
    // Falls 1.5 m to the left: the left side (standing on the street looking in) is the low one.
    const sides = {
      S: { left: [0, 10], right: [15, 10] },
      N: { left: [15, 10], right: [0, 10] },
      // Across the street's east or west side the block is 30 m east-west and 15 m north-south.
      W: { left: [10, 15], right: [10, 0] },
      E: { left: [10, 0], right: [10, 15] },
    } as const
    for (const street of ['S', 'N', 'E', 'W'] as const) {
      const b = block({ street, cross: 1.5 })
      const { left, right } = sides[street]
      expect(sketchGround(b, right[0], right[1]) - sketchGround(b, left[0], left[1])).toBeCloseTo(1.5, 9)
    }
  })

  it('builds the ground from both falls, with the street’s middle at the datum', () => {
    // Street to the south, 2 m up to the back and 1 m down to the left.
    const b = readSketchSize('15', '30', '2', 'S', '1')
    expect(b).toEqual({ width: 15, depth: 30, fall: 2, cross: 1, street: 'S' })
    expect(describeSketch(b)).toBe('15 × 30 m, 2 m up to the back and 1 m down to the left, street to the south')
    expect(describeSketch(block({ cross: -1 }))).toBe('15 × 30 m, 1 m down to the right, street to the south')
    expect(sketchGround(b, 7.5, 0)).toBeCloseTo(SKETCH_DATUM, 9)
    expect(sketchGround(b, 0, 0)).toBeCloseTo(SKETCH_DATUM - 0.5, 9)
    expect(sketchGround(b, 15, 30)).toBeCloseTo(SKETCH_DATUM + 2.5, 9)
    const { terrain, survey } = readSite(sketchSurvey(b))
    expect(terrain.grid.sample(7.5, 15)).toBeCloseTo(SKETCH_DATUM + 1, 2)
    expect(terrain.grid.sample(2, 15) - terrain.grid.sample(13, 15)).toBeCloseTo(-11 / 15, 2)
    // Contours slant across it, each at its own level, and every one is on the block.
    expect(survey.contours.length).toBeGreaterThan(4)
    for (const c of survey.contours) {
      expect(c.z).toBeGreaterThan(SKETCH_DATUM - 0.5)
      expect(c.z).toBeLessThan(SKETCH_DATUM + 2.5)
    }
    // A block that only falls sideways has its contours run front to back.
    expect(sketchDxf(block({ cross: 2 }))).toContain('SKETCH_CONTOURS')
  })

  it('keeps a block sketched before this exactly as it was', () => {
    const old = block({ fall: 2, street: 'E' })
    expect(sketchDxf(old)).toBe(sketchDxf({ ...old, cross: 0 }))
    expect(readSketchSize('15', '30', '2', 'E')).not.toHaveProperty('cross')
    expect(sketchProblems('15', '30', '', '45')).toEqual({ cross: 'The fall from side to side needs to be within 30 m.' })
  })
})

describe('where the sketch chip sits on a computer’s plan (final check 4)', () => {
  it('takes the top row whole, then short, and never drops onto the house while the selection’s card is open', () => {
    expect(chipFit(600, 580, 200, true)).toBe('row')
    expect(chipFit(300, 580, 200, true)).toBe('short')
    expect(chipFit(120, 580, 200, true)).toBe('off')
    // With no card open it may take a line under the compass, short.
    expect(chipFit(120, 580, 200, false)).toBe('drop')
  })
})
