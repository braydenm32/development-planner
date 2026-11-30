// Defaults instead of questions (R5, U3): room names, the street side and the floor type are said in
// one line with a Change link, and only what the user alone knows (the council's facts) waits.

import { describe, expect, it } from 'vitest'
import { NO_PREFS } from '../../guide/hints'
import { garageFloor } from '../../plan/__tests__/fixtures'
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

  it('takes the low side as the street, said in one line, and keeps the council’s facts waiting', () => {
    const qs = base({ street: true, streetGuess: 'North-east side', facts: 1 })
    expect(qs[0]).toMatchObject({ kind: 'street', title: 'Street: the north-east side for now' })
    expect(isDefault(qs[0])).toBe(true)
    expect(qs.find(q => q.kind === 'facts')).toBeTruthy()
    expect(waiting(qs)).toBe(1)
  })

  it('states the sketch block’s street side and fall in one line', () => {
    expect(startDefaults('S', FLAT)).toBe('Street to the south · flat')
    expect(startDefaults('E', { ...FLAT, way: 'back', amount: '2' })).toBe('Street to the east · falls to the back')
  })
})
