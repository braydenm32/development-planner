// The plan's labels that would pile up (C20): the lower of two that overlap hides, by priority
// room > area > dimension > warning > contour number, whatever order they were drawn in.

import { describe, expect, it } from 'vitest'
import { clearRun, crowded, fitName, LABEL_PRIORITY, LABELS_OVER, nameLines, OVER, placeName, wrapWords } from '../declutter'

/** Where a label's class comes in the order. */
const rank = (sel: string) => LABEL_PRIORITY.findIndex(p => p.split(', ').includes(sel))
const box = (x: number, y: number, w = 40, h = 14) => ({ x, y, w, h })

describe('crowded plan labels', () => {
  it('keeps the higher priority of two that overlap, wherever it was drawn', () => {
    // A wall length drawn first, then a room name over it: the room name stays.
    const hidden = crowded([
      { priority: 2, box: box(100, 100) },
      { priority: 0, box: box(110, 104) },
    ])
    expect([...hidden]).toEqual([0])
  })

  it('runs down the order: room, area, dimension, warning, contour number', () => {
    expect(LABEL_PRIORITY[0]).toContain('.room-label .room-name')
    expect(LABEL_PRIORITY[1]).toBe('.room-label .room-area')
    const order = ['.room-label .room-area', '.area-label .room-name', '.area-label .room-area', 'text.dim', '.rw-flag', 'text.contour-label'].map(rank)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(order).not.toContain(-1)
    expect(LABEL_PRIORITY[LABEL_PRIORITY.length - 1]).toBe('text.contour-label')
    // "Garden beds", its 23 m², two warning flags and a 7000 all in one spot: only the area name stays.
    const labels = [
      { priority: rank('text.contour-label'), box: box(0, 0) },
      { priority: rank('.rw-flag'), box: box(5, 2, 20, 20) },
      { priority: rank('.rw-flag'), box: box(12, 2, 20, 20) },
      { priority: rank('text.dim'), box: box(0, 6) },
      { priority: rank('.area-label .room-name'), box: box(2, 4) },
    ]
    expect([...crowded(labels)].sort()).toEqual([0, 1, 2, 3])
  })

  it('never hides a room’s name, even over another room’s', () => {
    expect(crowded([{ priority: 0, box: box(0, 0) }, { priority: 0, box: box(10, 2) }]).size).toBe(0)
  })

  it('drops a room’s area and note where they would print through a neighbour’s name (PH-16)', () => {
    // The example at a phone's fitted zoom: Kitchen's area and "on piers" land on "Living" and its area.
    const kitchen = {}
    const living = {}
    const labels = [
      { priority: 0, box: box(200, 100, 110, 14), own: kitchen },
      { priority: 1, box: box(225, 114, 50, 14), own: kitchen },
      { priority: 1, box: box(228, 128, 46, 14), own: kitchen },
      { priority: 0, box: box(190, 116, 40, 14), own: living },
      { priority: 1, box: box(185, 130, 50, 14), own: living },
    ]
    // Both names stay. Kitchen's area and note would run through "Living", so they hide; Living keeps its area.
    expect([...crowded(labels)].sort()).toEqual([1, 2])
    // With the rooms apart, every line shows: a label's own lines touch one another and never hide each other.
    expect(crowded(labels.map((l, i) => (i > 2 ? { ...l, box: { ...l.box, x: l.box.x + 300 } } : l))).size).toBe(0)
  })

  it('hides "Ground meets floor" where it would run through a room’s label (HO-43)', () => {
    const ground = LABEL_PRIORITY.indexOf('text.ground-meets-label')
    expect(ground).toBeGreaterThan(LABEL_PRIORITY.indexOf('text.dim'))
    expect([...crowded([{ priority: ground, box: box(90, 90, 150, 30) }, { priority: 0, box: box(100, 100) }])]).toEqual([0])
  })

  it('keeps the sizes and markers of what is selected, and hides a wall’s length under one (overlap-12)', () => {
    expect(LABELS_OVER).toContain('text.live-dim')
    expect(LABELS_OVER).toContain('g.roof-marker')
    const dim = LABEL_PRIORITY.indexOf('text.dim')
    // A selected roof's H marker and its side's length, drawn after the wall's length they sit on.
    const labels = [
      { priority: dim, box: box(100, 100) },
      { priority: OVER, box: box(110, 96, 18, 18) },
      { priority: OVER, box: box(104, 112) },
    ]
    expect([...crowded(labels)]).toEqual([0])
    // They never hide one another, and a room's name under one still stays.
    expect(crowded([{ priority: OVER, box: box(0, 0) }, { priority: OVER, box: box(4, 2) }, { priority: 0, box: box(2, 2) }]).size).toBe(0)
  })

  it('lets a wall’s length win over a stair’s note, and never hides the note for its own UP (overlap-13)', () => {
    const note = LABEL_PRIORITY.indexOf('text.stair-dest')
    const dim = LABEL_PRIORITY.indexOf('text.dim')
    const up = LABEL_PRIORITY.indexOf('text.stair-label')
    expect(note).toBeGreaterThan(dim)
    expect([...crowded([{ priority: note, box: box(100, 100, 90, 12) }, { priority: dim, box: box(150, 96, 12, 40) }])]).toEqual([0])
    const stair = {}
    expect(crowded([{ priority: up, box: box(100, 100, 18, 12), own: stair }, { priority: note, box: box(70, 112, 90, 12), own: stair }]).size).toBe(0)
  })

  it('never hides a note or a setback over the boundary (overlap-16)', () => {
    expect(rank('.plan-note text')).toBe(0)
    expect(rank('.setback.over .setback-label')).toBe(0)
  })

  it('shows a kept measurement in place of the wall’s own length under it (draw-08)', () => {
    const labels = [
      { priority: rank('text.dim'), box: box(100, 100) },
      { priority: rank('.kept-measure-label'), box: box(104, 102) },
    ]
    expect([...crowded(labels)]).toEqual([0])
  })

  it('hides an outdoor area’s size along with its name, never the size alone left behind', () => {
    const deck = {}
    const labels = [
      { priority: 0, box: box(100, 100) },
      { priority: rank('.area-label .room-name'), box: box(110, 104), own: deck, lead: true },
      { priority: rank('.area-label .room-area'), box: box(110, 160), own: deck },
    ]
    expect([...crowded(labels)].sort()).toEqual([1, 2])
  })

  it('measures a slanted label by its own shape, not the upright box round it', () => {
    // Text running from bottom left to top right: its box is 100 square, and it is nowhere near the top left of it.
    const slant = { x: 0, y: 0, w: 100, h: 100, corners: [[0, 90], [90, 0], [100, 10], [10, 100]] as [number, number][] }
    const at = (x: number, y: number) => crowded([{ priority: 0, box: box(x, y, 20, 14) }, { priority: 5, box: slant }]).size
    expect(at(5, 5)).toBe(0)
    expect(at(40, 45)).toBe(1)
  })

  it('leaves labels apart alone, and ignores ones with nothing drawn', () => {
    expect(crowded([{ priority: 0, box: box(0, 0) }, { priority: 2, box: box(100, 0) }, { priority: 2, box: box(0, 0, 0, 0) }]).size).toBe(0)
    // Touching within a pixel counts as overlapping, so text never sits hard against text.
    expect(crowded([{ priority: 0, box: box(0, 0) }, { priority: 2, box: box(40.5, 0) }]).size).toBe(1)
  })
})

describe('a room’s name across a narrow room on a phone (PH-16)', () => {
  it('stays whole where it fits', () => {
    expect(fitName('Living', 60)).toBe('Living')
    expect(fitName('Kitchen and dining', Infinity)).toBe('Kitchen and dining')
  })

  it('is cut at a word, never at a joining word, and within its first word only where that is too wide', () => {
    expect(fitName('Kitchen and dining', 100)).toBe('Kitchen…')
    expect(fitName('Main bedroom with robe', 100)).toBe('Main bedroom…')
    expect(fitName('Kitchen and dining', 56)).toBe('Kitchen…')
    expect(fitName('Laundry', 40)).toBe('Laun…')
    // Something always shows.
    expect(fitName('Rumpus', 10)).toBe('R…')
  })
})

describe('where a room’s name goes (overlap-15, roofs-interior-21)', () => {
  const room: [number, number][] = [[0, 0], [100, 0], [100, 80], [0, 80]]

  it('wraps words, a longer word on a line of its own', () => {
    expect(wrapWords('Check with the plumber first', 12)).toEqual(['Check with', 'the plumber', 'first'])
    expect(wrapWords('a conservatorium b', 6)).toEqual(['a', 'conservatorium', 'b'])
    expect(wrapWords('', 6)).toEqual([''])
  })

  it('goes on two lines before it is cut short', () => {
    expect(nameLines('Main bedroom', 90)).toEqual(['Main bedroom'])
    expect(nameLines('Main bedroom', 60)).toEqual(['Main', 'bedroom'])
    expect(nameLines('Main bedroom', 60, 1)).toEqual(['Main…'])
    expect(nameLines('Main bedroom', 45)).toEqual(['Main…'])
  })

  it('reads the clear run across an L-shaped room from the arm the label is in', () => {
    const ell: [number, number][] = [[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]]
    expect(clearRun(ell, [20, 20])).toEqual([0, 100, 0, 100])
    expect(clearRun(ell, [20, 70])).toEqual([0, 40, 0, 100])
    expect(clearRun(ell, [70, 70])).toBeNull()
  })

  it('moves a name off the wall beside it, and leaves one that fits where it is', () => {
    expect(placeName('Hall', room, [50, 40])).toEqual({ lines: ['Hall'], x: 50 })
    expect(placeName('Hall', room, [5, 40])).toEqual({ lines: ['Hall'], x: 16 })
    // Outside the room (a label dragged there), it is left alone.
    expect(placeName('Hall', room, [150, 40])).toEqual({ lines: ['Hall'], x: 150 })
  })
})
