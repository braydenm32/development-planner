// Design › Levels › Under the floor: what a level's floor type does to the ground, and only the depths
// that floor type uses (CE-08, FL-06, CE-15); Design › Ground › Cut and fill keeps a line per level.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { setLevelFloorType } from '../../plan/floorTypes'
import { normalizePlan, type Plan } from '../../plan/model'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { levelGroundLine, UNDER_FLOOR_FOLD } from '../underFloorLines'
import { depthsFor, UnderFloorResult, UnderTheFloor, UnderTheFloorFields } from '../UnderTheFloor'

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

  it('shows only the depths this level’s floor type uses, each at the builder’s starting value', () => {
    const waffle = text(renderToStaticMarkup(<UnderTheFloorFields plan={setLevelFloorType(fresh(), L, 'waffle')} level={L} />))
    expect(waffle).toContain('Ground floor: waffle pod slab, dug 385 mm under the floor')
    expect(waffle).toContain('Depth dug under a waffle pod slab')
    expect(waffle).not.toContain('Depth dug under a slab on ground')
    expect(waffle).not.toContain('Gap under floors on piers')
    expect(waffle).toContain('a drain at the foot of a cut. 1000 mm unless you change it')
    // A slab on ground: no waffle depth and no gap (GROUND-2).
    const slab = renderToStaticMarkup(<UnderTheFloorFields plan={setLevelFloorType(fresh(), L, 'slab')} level={L} />)
    expect(text(slab)).toContain('Depth dug under a slab on ground')
    expect(text(slab)).not.toContain('waffle pod slab')
    expect(text(slab)).not.toContain('Gap under floors on piers')
    expect(slab).toMatch(/value="300"/)
    expect(slab).toMatch(/value="1000"/)
    // On piers: the gap alone, with no level area past a slab.
    const piers = renderToStaticMarkup(<UnderTheFloorFields plan={setLevelFloorType(fresh(), L, 'piers')} level={L} />)
    expect(text(piers)).toContain('Gap under floors on piers and framed floors')
    expect(text(piers)).not.toContain('Depth dug')
    expect(text(piers)).not.toContain('Level area past slab edges')
    expect(piers).toMatch(/value="400"/)
    expect(depthsFor(setLevelFloorType(fresh(), L, 'piers'), L)).toEqual({ slab: false, waffle: false, gap: true, margin: false })
  })

  it('is a fold under the floor type with its own id, closed until opened', () => {
    expect(UNDER_FLOOR_FOLD).toBe('under-floor')
    const shut = renderToStaticMarkup(<UnderTheFloor plan={fresh()} level={L} />)
    expect(shut).toContain('id="under-floor"')
    expect(shut).not.toContain('Depth dug')
    expect(renderToStaticMarkup(<UnderTheFloor plan={setLevelFloorType(fresh(), L, 'slab')} level={L} open />)).toContain('Depth dug under a slab on ground')
  })

  it('leaves Cut and fill a line per level and a link to Design › Levels', () => {
    const t = text(renderToStaticMarkup(<UnderFloorResult plan={setLevelFloorType(fresh(), L, 'slab')} />))
    expect(t).toContain('Ground floor: slab on ground, dug 300 mm under the floor')
    expect(t).toContain('Depths dug under each floor are set in Design › Levels')
    expect(t).not.toContain('Depth dug under')
  })
})
