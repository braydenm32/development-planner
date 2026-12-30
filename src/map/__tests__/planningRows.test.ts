import { describe, expect, it } from 'vitest'
import { factsFrom } from '../planning'
import type { LayerKey } from '../services'
import { planningRows } from '../words'

const none = { middle: [], inside: [] }
const ALL: LayerKey[] = ['lep', 'zone', 'height', 'fsr', 'lotSize', 'heritage', 'bushfire', 'flood', 'landslide']
const rows = (failed: LayerKey[]) => Object.fromEntries(planningRows(factsFrom(Object.fromEntries(ALL.map(k => [k, failed.includes(k) ? null : none])))))

describe('what the planning maps say', () => {
  it('reads as clear only where the map answered', () => {
    expect(rows([])).toEqual({ Council: 'Not found', Zone: 'Not found', Heritage: 'None', 'Bushfire prone': 'No', 'Flood planning': 'No', 'Landslide risk': 'No' })
  })

  it('says a map that did not answer could not be checked, never No or None', () => {
    expect(rows(['heritage', 'bushfire'])).toMatchObject({ Heritage: 'Couldn’t be checked', 'Bushfire prone': 'Couldn’t be checked', 'Flood planning': 'No' })
    const all = rows(ALL)
    expect(Object.keys(all)).toHaveLength(9)
    expect(new Set(Object.values(all))).toEqual(new Set(['Couldn’t be checked']))
  })
})
