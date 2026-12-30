// Painted ground on the plan (TI-11): picked through the plan's own selection, on every level, and
// Delete takes it away as one Undo. And levelled by typing (AP-02): an outdoor area or a rectangle
// painted to a level, as a stroke would.

import { describe, expect, it } from 'vitest'
import { deleteSelected } from '../../plan/editActions'
import { selectionName } from '../../plan/editing'
import { emptyPlan, type Plan } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { findSelection } from '../../shell/selection'
import { selectionPeek } from '../../phone/selectionPeek'
import { areaM2, paintedAt, paintPlan, strokeCells } from '../model'
import { cellsInRing, levelByTyping, onBlock, shapeRing } from '../typedLevel'

const base = (): Plan => emptyPlan({ e: 1000, n: 2000, rotation: 0, ffl: 80 })
const painted = (): Plan => paintPlan(base(), { mode: 'cut', rl: 79.5, cells: strokeCells([[1010, 2010]], 1) })

describe('painted ground on the plan', () => {
  it('finds the area under a point', () => {
    const p = painted()
    const id = p.grading!.areas[0].id
    expect(paintedAt(p.grading!, [1010.1, 2009.9])).toBe(id)
    expect(paintedAt(p.grading!, [1020, 2020])).toBeNull()
  })

  it('is picked on any level, named, and deleted with Undo', () => {
    const p = painted()
    const id = p.grading!.areas[0].id
    expect(findSelection(p, id)?.sel).toEqual({ type: 'grade', id })
    expect(selectionName(p, [{ type: 'grade', id }])).toBe('Painted ground')
    expect(selectionPeek(p, { type: 'grade', id })?.name).toBe('Cut to RL 79.50')
    usePlan.getState().load(p)
    usePlan.getState().select({ type: 'grade', id })
    expect(deleteSelected()).toBe(true)
    expect(usePlan.getState().plan!.grading).toBeUndefined()
    expect(usePlan.getState().selection).toBeNull()
    usePlan.getState().undo()
    expect(usePlan.getState().plan!.grading!.areas[0].id).toBe(id)
  })
})

describe('levelling an area by typing', () => {
  it('paints a rectangle by its middle from the house’s and its size', () => {
    const p = levelByTyping(base(), { kind: 'rect', east: 10, north: -5, width: 4, depth: 2 }, 'fill', 80.2)
    const a = p.grading!.areas[0]
    expect(a).toMatchObject({ mode: 'fill', rl: 80.2 })
    expect(areaM2(a, p.grading!.cell)).toBeCloseTo(8, 6)
    // No walls: the house's middle is where it's placed.
    expect(shapeRing(base(), { kind: 'rect', east: 10, north: -5, width: 4, depth: 2 })![0]).toEqual([1008, 1994])
  })

  it('paints a drawn outdoor area, and nothing for one that isn’t there', () => {
    const b = base()
    const withArea: Plan = { ...b, areas: [{ id: 'a1', level: b.levels[0].id, name: 'Lawn', kind: 'garden', pts: [[0, 0], [3, 0], [3, 3], [0, 3]] }] }
    const p = levelByTyping(withArea, { kind: 'area', id: 'a1' }, 'cut', 79)
    expect(areaM2(p.grading!.areas[0], p.grading!.cell)).toBeCloseTo(9, 6)
    expect(levelByTyping(withArea, { kind: 'area', id: 'gone' }, 'cut', 79)).toBe(withArea)
  })

  it('knows a shape off the block, where nothing is levelled', () => {
    const block = { origin: [900, 1900] as [number, number], boundary: [[80, 80], [120, 80], [120, 120], [80, 120]] as [number, number][] }
    const at = (east: number) => onBlock(base(), { kind: 'rect', east, north: 0, width: 4, depth: 4 }, block)
    expect(at(0)).toBe(true)
    expect(at(21)).toBe(true)
    expect(at(60)).toBe(false)
  })

  it('takes the squares whose middles are inside', () => {
    expect(cellsInRing([[0, 0], [1, 0], [1, 1], [0, 1]], 0.5).size).toBe(4)
  })
})
