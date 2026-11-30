// The plan's landscaping list: kept only when there's some, anything malformed left out when a
// plan is opened, and changes as one step each. Plans saved before landscaping open as they were.

import { describe, expect, it } from 'vitest'
import { normalizePlan, type Plan } from '../../plan/model'
import { inspectorHead } from '../../components/inspector'
import { deleteSelection } from '../../plan/ops'
import { findSelection } from '../../shell/selection'
import { selectionPeek } from '../../phone/selectionPeek'
import { addLand, landscapeField, landSize, moveLand, normalizeLandPiece, removeLand, updateLand, type LandPiece } from '../model'

const base = (): Plan =>
  ({
    version: 1,
    levels: [{ id: 'level_ground', name: 'Ground floor', elevation: 0, height: 2.7 }],
    walls: [],
    openings: [],
    rooms: [],
    areas: [],
    roofs: [],
    stairs: [],
    furniture: [],
    placement: { e: 0, n: 0, rotation: 0, ffl: 100 },
  }) as unknown as Plan

const fence: LandPiece = { id: 'fence_1', kind: 'fence', pts: [[300000, 6200000], [300010, 6200000]], height: 1.8, type: 'colorbond' }

describe('the landscaping list', () => {
  it('an older plan opens without one', () => {
    const p = normalizePlan(base())
    expect('landscape' in p).toBe(false)
    expect(JSON.stringify(p)).toBe(JSON.stringify(normalizePlan(JSON.parse(JSON.stringify(base())))))
  })

  it('keeps good pieces, drops broken ones, and an empty list goes', () => {
    const p = normalizePlan({ ...base(), landscape: [fence, { id: 'x', kind: 'path', pts: [[0, 0]] }, { kind: 'bed' }, null] as unknown as LandPiece[] })
    expect(p.landscape).toEqual([fence])
    const none = normalizePlan({ ...base(), landscape: [] })
    expect(JSON.parse(JSON.stringify(none)).landscape).toBeUndefined()
    expect(landscapeField('nonsense').landscape).toBeUndefined()
  })

  it('fills in what a hand-edited piece leaves out, within sensible limits', () => {
    const p = normalizeLandPiece({ id: 'p', kind: 'path', pts: [[0, 0], [1, 1]], width: 99, paving: 'marble', fall: 0.5 })
    expect(p).toEqual({ id: 'p', kind: 'path', pts: [[0, 0], [1, 1]], width: 10, paving: 'pavers' })
    const s = normalizeLandPiece({ id: 's', kind: 'steps', pts: [[0, 0], [1, 0]], at: { a: 'high' } })
    expect(s).toEqual({ id: 's', kind: 'steps', pts: [[0, 0], [1, 0]], width: 1.2, material: 'concrete' })
    expect(normalizeLandPiece({ id: 's', kind: 'steps', pts: [[0, 0], [1, 0], [2, 0]] })).toBeNull()
  })

  it('add, change and remove: the list goes with its last piece', () => {
    const one = addLand(base(), fence)
    expect(one.landscape).toHaveLength(1)
    const tall = updateLand(one, 'fence_1', { height: 2.1, raked: true })
    expect(tall.landscape![0]).toMatchObject({ height: 2.1, raked: true })
    const back = updateLand(tall, 'fence_1', { raked: undefined })
    expect('raked' in back.landscape![0]).toBe(false)
    expect(updateLand(one, 'nope', { height: 3 })).toBe(one)
    expect('landscape' in removeLand(one, 'fence_1')).toBe(false)
    expect(moveLand(fence, [1, 2]).pts[0]).toEqual([300001, 6200002])
  })

  it('a piece is found, named, peeked at and deleted like anything picked', () => {
    const p = addLand(base(), fence)
    expect(findSelection(p, 'fence_1')).toEqual({ sel: { type: 'land', id: 'fence_1' }, level: '' })
    expect(inspectorHead(p, { type: 'land', id: 'fence_1' })).toEqual({ kind: 'Fence', name: 'Fence' })
    expect(inspectorHead(updateLand(p, 'fence_1', { name: 'Back fence' }), { type: 'land', id: 'fence_1' })).toEqual({ kind: 'Fence', name: 'Back fence' })
    expect(selectionPeek(p, { type: 'land', id: 'fence_1' })).toEqual({ name: 'Fence', size: '10.0 m long' })
    expect('landscape' in deleteSelection(p, { type: 'land', id: 'fence_1' })).toBe(false)
    expect(landSize({ id: 'b', kind: 'bed', pts: [[0, 0], [2, 0], [2, 3], [0, 3]], height: 0.4, edge: 'none' })).toBe('6.0 m²')
  })
})
