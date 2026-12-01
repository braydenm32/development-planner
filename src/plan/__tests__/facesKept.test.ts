// The rooms' and outline's faces, kept for the same walls: asked again with the same wall
// objects, in the same order, the answer is the one found before; a moved wall finds them afresh,
// the same as for a copy of the walls. The example project.

import { describe, expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { parseProjectFile } from '../../share/project'
import { planarFaces } from '../geometry'
import type { Wall } from '../model'

const plan = parseProjectFile(exampleProjectText()).plan
const level = plan.levels[0].id
const walls = () => plan.walls.filter(w => w.level === level)

describe('faces, kept by their walls', () => {
  it('are the same answer for the same walls, and the same as found afresh', () => {
    const first = planarFaces(walls())
    expect(first.some(f => f.area > 0)).toBe(true)
    expect(planarFaces(walls())).toBe(first)
    expect(planarFaces(structuredClone(walls()))).toEqual(first)
  })

  it('are found afresh when a wall moves, or the walls come in another order', () => {
    const first = planarFaces(walls())
    const ws = walls()
    const moved: Wall[] = ws.map((w, i) => (i === 1 ? { ...w, a: [w.a[0] + 0.5, w.a[1]], b: [w.b[0] + 0.5, w.b[1]] } : w))
    const got = planarFaces(moved)
    expect(got).not.toBe(first)
    expect(got).toEqual(planarFaces(structuredClone(moved)))
    const turned = [...ws].reverse()
    expect(planarFaces(turned)).not.toBe(first)
    expect(planarFaces(turned)).toEqual(planarFaces(structuredClone(turned)))
    // And the walls as they were still give the answer kept for them.
    expect(planarFaces(walls())).toBe(first)
  })

  it('no walls, no faces', () => {
    expect(planarFaces([])).toEqual([])
  })
})
