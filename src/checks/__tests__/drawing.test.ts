// Review › Checks' rows about the drawing itself: a door drawn twice, a stair nobody can walk.
// Each is to fix, pinned where it is, and Go to fix picks it on its level. Made-up house only.

import { describe, expect, it } from 'vitest'
import { garageFloor } from '../../plan/__tests__/fixtures'
import type { Plan } from '../../plan/model'
import { drawingChecks, drawingFacts } from '../drawing'
import { fixOf, targetOf } from '../targets'
import { topicOf } from '../topics'
import { checksFor } from '../useChecks'
import { PLACEMENT, site } from './sample'

const s = site()
const base = (): Plan => ({ ...garageFloor(), placement: PLACEMENT })

describe('the drawing’s own checks', () => {
  it('has none for a house drawn once, with every stair walkable', () => {
    expect(drawingFacts(base(), s.survey.origin)).toEqual([])
  })

  it('lists a door drawn twice as one to fix, under The drawing, and picks the copy', () => {
    const p = base()
    const copy = { ...p.openings.find(o => o.id === 'entry')!, id: 'entry_copy' }
    const plan = { ...p, openings: [...p.openings, copy] }
    const c = checksFor({ plan, survey: s.survey, terrain: s.terrain, earth: null })
    const r = c.results.find(x => x.id === 'twice:entry_copy')!
    expect(r).toMatchObject({ title: 'Drawn twice', status: 'fail', value: 'Two doors lie on top of each other in the same wall on Ground floor.' })
    expect(r.pick).toMatchObject({ sel: { type: 'opening', id: 'entry_copy' }, level: 'level_ground', copy: true })
    expect(topicOf(r.id)).toBe('drawing')
    expect(fixOf(r)).toMatchObject({ area: 'design', tab: 'plan', pick: { level: 'level_ground', sel: { type: 'opening', id: 'entry_copy' } } })
    expect(targetOf(r, c.measures)?.at).toEqual(r.pick!.at)
    // One more to fix than the same house drawn once.
    expect(c.counts.fail - checksFor({ plan: p, survey: s.survey, terrain: s.terrain, earth: null }).counts.fail).toBe(1)
  })

  it('lists a stair whose foot is against a wall with no way through', () => {
    // Up the study (y 0.15..3.05) from its south wall, heading north.
    const plan: Plan = {
      ...base(),
      levels: [...base().levels, { id: 'level_up', name: 'Upper level', elevation: 3, height: 2.7 }],
      stairs: [{ id: 'st', level: 'level_ground', at: [7.7, 0.4], angle: 90, width: 0.9, base: 0, rise: 3, going: 0.25, shape: 'u', turn: 'left', toLevel: 'level_up' }],
    }
    const rows = drawingChecks(drawingFacts(plan, s.survey.origin))
    const r = rows.find(x => x.id === 'stair-walk:st')!
    expect(r.value).toMatch(/^The stair on Ground floor: a wall blocks its foot/)
    expect(r.note).toMatch(/Its foot is blocked: a wall on Ground floor stands across the bottom step/)
    expect(r.pick?.copy).toBeUndefined()
  })
})
