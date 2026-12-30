// Defaults instead of questions (R5, U3): room names and the floor type are said in one line with a
// Change link, and only what the user alone knows (the street side, the council's facts) waits.

import { describe, expect, it } from 'vitest'
import { NO_PREFS, type HintId } from '../../guide/hints'
import { garageFloor, splitLevels } from '../../plan/__tests__/fixtures'
import { FLAT, startDefaults } from '../../start/sketch'
import { isDefault, questionsFor, waiting } from '../questions'

const base = (over: Partial<Parameters<typeof questionsFor>[0]> = {}) => {
  const plan = garageFloor()
  return questionsFor({ plan, level: plan.levels[0].id, street: false, ask: null, dismissed: new Set(), offer: null, hints: NO_PREFS, facts: 0, ...over })
}

describe('defaults instead of questions', () => {
  it('says the rooms’ names are Room 1, Room 2 for now, not a tip to name them', () => {
    const plan = garageFloor()
    plan.rooms = plan.rooms.map((r, i) => ({ ...r, name: `Room ${i + 1}`, type: undefined }))
    plan.openings = []
    const qs = questionsFor({ plan, level: plan.levels[0].id, street: false, ask: null, dismissed: new Set(), offer: null, hints: NO_PREFS, facts: 0 })
    const names = qs.find(q => q.kind === 'room-names')
    expect(names?.title).toBe('Rooms are called Room 1, Room 2… for now')
    expect(isDefault(names!)).toBe(true)
    expect(qs.some(q => q.title === 'Name the rooms')).toBe(false)
    // The tip after it still shows.
    expect(qs.some(q => q.hint === 'openings')).toBe(true)
    expect(waiting(qs)).toBe(0)
  })

  it('names both floors when it suggests a stair, and starts it on the lower one (journey-21)', () => {
    const plan = splitLevels()
    const ask = (hidden: HintId[]) => questionsFor({ plan, level: 'level_top', street: false, ask: null, dismissed: new Set(), offer: null, hints: { hidden, off: false }, facts: 0 })
    const q = ask([]).find(x => x.kind === 'next-step')
    expect(q).toMatchObject({ hint: 'stair', title: 'Add a stair to Top level', detail: 'No stair joins it to Middle level yet.', level: 'level_mid' })
    // A suggestion: it doesn't wait for an answer.
    expect(waiting(ask([]).filter(x => x === q || x.hint === 'stair'))).toBe(0)
    expect(ask(['stair']).find(x => x.kind === 'next-step')?.hint).toBe('openings')
  })

  it('asks which side is the street, rather than taking the low side, and keeps the council’s facts waiting', () => {
    const qs = base({ street: true, facts: 1 })
    expect(qs[0]).toMatchObject({ kind: 'street', title: 'Which side is the street?' })
    expect(isDefault(qs[0])).toBe(false)
    expect(qs.find(q => q.kind === 'facts')).toBeTruthy()
    expect(waiting(qs)).toBe(2)
  })

  it('states the sketch block’s street side and fall in one line', () => {
    expect(startDefaults('S', FLAT)).toBe('Street to the south · flat')
    expect(startDefaults('E', { ...FLAT, way: 'back', amount: '2' })).toBe('Street to the east · falls to the back')
  })
})
