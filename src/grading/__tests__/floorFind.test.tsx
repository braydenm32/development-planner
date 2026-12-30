// The button by Floor level (journey-11): what it says it found, and that using it is one undo step.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { floorRL } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { useSafety } from '../../safety/store'
import { FloorFindResult } from '../FloorFind'
import { moveFloorTo } from '../floorMove'
import type { FloorFound } from '../floorSearch'
import { boxHouse } from './boxOnSample'

const at: FloorFound = { now: { rl: 45.65, cut: 63, fill: 53 }, fine: false, best: { rl: 45.35, cut: 107, fill: 24 }, closest: null, other: [], from: 44.65, to: 46.65 }
const says = (f: Partial<FloorFound>) => renderToStaticMarkup(<FloorFindResult f={{ ...at, ...f }} sketch={false} close={() => {}} />)

describe('a floor that passes the checks, in Place', () => {
  it('says which level passes, with its cut and fill, and offers it', () => {
    const html = says({})
    expect(html).toContain('RL 45.35 passes everything.')
    expect(html).toMatch(/Cut<\/th><td>63\.0 m³<\/td><td>107\.0 m³/)
    expect(html).toMatch(/Fill<\/th><td>53\.0 m³<\/td><td>24\.0 m³/)
    expect(html).toContain('Use RL 45.35')
  })

  it('says so when none does, and offers no level', () => {
    const html = says({ best: null, closest: { rl: 46, fails: ['Fill outside the house'] } })
    expect(html).toContain('No floor level passes here: move the house or add walls.')
    expect(html).toContain('RL 46.00 comes closest, and still fails: Fill outside the house.')
    expect(html).not.toContain('Use RL')
  })

  it('owns up to a check no floor level changes', () => {
    const html = says({ other: ['Side setback'] })
    expect(html).toContain('RL 45.35 passes everything a floor level can change.')
    expect(html).toContain('Fails at every floor level tried: Side setback.')
  })

  it('moves the floor in one undo step', () => {
    const plan = boxHouse(6.5, 8, { ffl: 45.65 })
    usePlan.getState().load(plan)
    moveFloorTo(45.35, 'RL 45.35')
    expect(floorRL(usePlan.getState().plan!)).toBe(45.35)
    expect(usePlan.getState().past).toHaveLength(1)
    const toast = useSafety.getState().toast!
    expect(toast.text).toBe('Floor moved to RL 45.35.')
    toast.undo!()
    expect(usePlan.getState().plan).toBe(plan)
  })
})
