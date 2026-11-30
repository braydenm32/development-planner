// Design › Ground › Levelling › Under the floor: a line per level saying what its floor type does to the
// ground, and the depths that go with each floor type (CE-08, FL-06, CE-15).

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { setLevelFloorType } from '../../plan/floorTypes'
import { normalizePlan, type Plan } from '../../plan/model'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { levelGroundLine, UNDER_FLOOR_FOLD } from '../underFloorLines'
import { UnderTheFloor, UnderTheFloorFields } from '../UnderTheFloor'

const L = 'level_ground'
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const fresh = (): Plan => {
  const p = normalizePlan(garageFloor())
  delete p.earthworks
  return p
}

describe('Under the floor', () => {
  it('says what each level’s floor does to the ground, by its floor type', () => {
    expect(levelGroundLine(setLevelFloorType(fresh(), L, 'slab'), L)).toBe('Ground floor: slab on ground, dug 300 mm under the floor')
    expect(levelGroundLine(setLevelFloorType(fresh(), L, 'waffle'), L)).toBe('Ground floor: waffle pod slab, dug 385 mm under the floor')
    expect(levelGroundLine(setLevelFloorType(fresh(), L, 'piers'), L)).toBe('Ground floor: bearers and joists on piers, the ground kept 400 mm clear under the framing')
    expect(levelGroundLine(setLevelFloorType(fresh(), L, undefined), L)).toBe('Ground floor: slab on ground until its floor type is chosen, dug 300 mm under the floor')
  })

  it('shows the builder’s starting values, each depth its floor type’s own', () => {
    const t = text(renderToStaticMarkup(<UnderTheFloorFields plan={setLevelFloorType(fresh(), L, 'waffle')} />))
    expect(t).toContain('Ground floor: waffle pod slab, dug 385 mm under the floor')
    expect(t).toContain('Depth dug under a slab on ground')
    expect(t).toContain('Depth dug under a waffle pod slab')
    expect(t).toContain('a drain at the foot of a cut. 1000 mm unless you change it')
    expect(t).not.toContain('No floor here is a waffle pod slab yet')
    const html = renderToStaticMarkup(<UnderTheFloorFields plan={fresh()} />)
    expect(html).toMatch(/value="1000"/)
    expect(html).toMatch(/value="385"/)
  })

  it('is a fold with its own id, closed until opened', () => {
    expect(UNDER_FLOOR_FOLD).toBe('under-floor')
    const shut = renderToStaticMarkup(<UnderTheFloor plan={fresh()} />)
    expect(shut).toContain('id="under-floor"')
    expect(shut).not.toContain('Depth dug')
    expect(renderToStaticMarkup(<UnderTheFloor plan={fresh()} open />)).toContain('Depth dug under a slab on ground')
  })
})
