// An outdoor area's card: Belongs with, its top level from what the ground and the house offer,
// and Level this area for a lawn.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Survey } from '../../lib/survey'
import type { Terrain } from '../../lib/terrain'
import { garageFloor } from '../../plan/__tests__/fixtures'
import type { Area, Plan } from '../../plan/model'
import { AreaLevelFields } from '../AreaFields'

const survey = { origin: [1000, 1000] } as unknown as Survey
const terrain = { grid: { sample: (_x: number, y: number) => 80 + 0.1 * y } } as unknown as Terrain

const card = (area: Area) => {
  const plan: Plan = { ...garageFloor(), areas: [area] }
  return renderToStaticMarkup(<AreaLevelFields plan={plan} area={area} survey={survey} terrain={terrain} earth={null} />)
}

const yard: Area['pts'] = [
  [20, 30],
  [23, 30],
  [23, 33],
  [20, 33],
]

describe('an outdoor area’s card', () => {
  it('says a yard slab goes with the site, at the level where its cut and fill balance', () => {
    const html = card({ id: 'a', level: 'level_ground', site: true, name: 'Paving', kind: 'slab', rl: 83.25, pts: yard })
    expect(html).toContain('Belongs with')
    expect(html).toMatch(/<option value="" selected="">The site<\/option>/)
    expect(html).toContain('in a 3D print it’s part of the ground')
    expect(html).toMatch(/<option value="balance" selected="">Its cut and fill balance \(RL 83\.25\)<\/option>/)
    expect(html).toContain('Edges')
  })

  it('names the level an older area goes with, and what that means', () => {
    const html = card({ id: 'a', level: 'level_ground', name: 'Patio', kind: 'slab', top: 0, pts: yard })
    expect(html).toMatch(/<option value="level_ground" selected="">Ground floor<\/option>/)
    expect(html).toContain('on the site plan and the Ground floor plan, and in a 3D print it goes with Ground floor')
    // Its top is the floor, which none of the choices out here is: shown as its own level.
    expect(html).toMatch(/<option value="own" selected="">Your own level \(RL 84\.00\)<\/option>/)
  })

  it('offers Level this area for a lawn, and its level and edges once it’s levelled', () => {
    const lawn: Area = { id: 'a', level: 'level_ground', site: true, name: 'Lawn', kind: 'garden', pts: yard }
    const ground = card(lawn)
    expect(ground).toMatch(/<option value="ground" selected="">Follows the ground<\/option>/)
    expect(ground).toContain('Level this area')
    expect(ground).not.toContain('Edges')
    const flat = card({ ...lawn, rl: 83.15 })
    expect(flat).toMatch(/<option value="level" selected="">Level this area<\/option>/)
    expect(flat).toMatch(/<option value="balance" selected="">Its cut and fill balance \(RL 83\.15\)<\/option>/)
    expect(flat).toContain('Edges')
  })
})
