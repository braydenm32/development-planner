// The street side from what the survey shows (a kerb, road or footpath along a side, a driveway
// crossing, a battle-axe handle), and the moment it's first needed: taken and said where the survey
// shows it, else asked once. The low side is never taken for the street without asking.

import 'fake-indexeddb/auto'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { ensureProjects, projectActions, projectsNow } from '../../projects/session'
import { useSafety } from '../../safety/store'
import { askStreetSide, settleStreetSide, streetAsked, streetLines, useStreetAsk } from '../../start/streetQuestion'
import { garageFloor } from './fixtures'
import { usePlan } from '../store'
import { streetFromSurvey, type StreetLine } from '../streetFromSurvey'
import { frontEdgeOf } from '../streetSide'

// 20 m wide, 40 m deep, anticlockwise from the south-west corner: side 0 south, 1 east, 2 north, 3 west.
const RECT: Vec2[] = [
  [0, 0],
  [20, 0],
  [20, 40],
  [0, 40],
]
const kerb = (pts: Vec2[], kind: StreetLine['kind'] = 'kerb'): StreetLine => ({ kind, pts })

describe('the street side the survey shows', () => {
  it('is the side a kerb runs along, just outside it', () => {
    expect(streetFromSurvey(RECT, [kerb([[-5, -4], [25, -4]])])).toEqual({ edge: 0, from: 'kerb' })
    expect(streetFromSurvey(RECT, [kerb([[24, -5], [24, 45]], 'road')])).toEqual({ edge: 1, from: 'road' })
    // Both kerbs of the road out front, and a footpath, all say the same side.
    expect(streetFromSurvey(RECT, [kerb([[0, 44], [20, 44]], 'footpath'), kerb([[0, 46], [20, 46]]), kerb([[0, 54], [20, 54]])])?.edge).toBe(2)
  })

  it('reads the block whichever way round its corners run', () => {
    expect(streetFromSurvey([...RECT].reverse(), [kerb([[-5, -4], [25, -4]])])?.edge).toBe(RECT.length - 1 - 0 - 1)
  })

  it('takes nothing from a kerb inside the block, far off or across a side', () => {
    expect(streetFromSurvey(RECT, [kerb([[2, 5], [18, 5]])])).toBeNull()
    expect(streetFromSurvey(RECT, [kerb([[0, -60], [20, -60]])])).toBeNull()
    expect(streetFromSurvey(RECT, [kerb([[10, -10], [10, -2]])])).toBeNull()
    expect(streetFromSurvey(RECT, [])).toBeNull()
  })

  it('asks on a corner block with a road along two sides, unless a crossing says which', () => {
    const corner = [kerb([[-5, -4], [25, -4]]), kerb([[24, -5], [24, 45]])]
    expect(streetFromSurvey(RECT, corner)).toBeNull()
    const crossing = kerb([[13, -3], [17, -3], [17, 0], [13, 0]], 'crossing')
    expect(streetFromSurvey(RECT, [...corner, crossing])).toEqual({ edge: 0, from: 'crossing' })
    // A crossing alone says it too.
    expect(streetFromSurvey(RECT, [crossing])).toEqual({ edge: 0, from: 'crossing' })
  })

  it('is the end of a battle-axe handle, where the boundary has one', () => {
    // A 20 × 25 m lot at the back, reached by a 4 m wide handle running 30 m south to the street.
    const axe: Vec2[] = [
      [8, 0],
      [12, 0],
      [12, 30],
      [20, 30],
      [20, 55],
      [0, 55],
      [0, 30],
      [8, 30],
    ]
    expect(streetFromSurvey(axe, [])).toEqual({ edge: 0, from: 'handle' })
    // A plain block has no handle.
    expect(streetFromSurvey(RECT, [])).toBeNull()
  })

  it('isn’t the back of a narrow lot with an extra point on its front, and asks', () => {
    // 7.5 m wide and 40 m deep, a slight kink in its front: the back used to be taken for the street.
    expect(streetFromSurvey([[0, 0], [3.75, -0.2], [7.5, 0], [7.5, 40], [0, 40]], [])).toBeNull()
    // The kink at the back instead: the front was taken, but only by luck.
    expect(streetFromSurvey([[0, 0], [7.5, 0], [7.5, 40], [3.75, 40.2], [0, 40]], [])).toBeNull()
    expect(streetFromSurvey([[0, 0], [3, -0.2], [6, 0], [6, 35], [0, 35]], [])).toBeNull()
  })

  it('reads kerbs, road edges, footpaths and crossings from the site features, and nothing else', () => {
    const lines = streetLines([
      { type: 'kerb', geom: { kind: 'line', pts: [[0, -4], [20, -4]] } },
      { type: 'kerb', edge: 'footpath', geom: { kind: 'line', pts: [[0, -2], [20, -2]] } },
      { type: 'paving', layer: 'CROSSOVER', geom: { kind: 'area', pts: [[1, -1], [4, -1], [4, 0]] } },
      { type: 'paving', layer: 'DRIVEWAY', geom: { kind: 'area', pts: [[1, 1], [4, 1], [4, 5]] } },
      { type: 'tree', geom: { kind: 'point', at: [5, 5] } },
    ])
    expect(lines.map(l => l.kind)).toEqual(['kerb', 'footpath', 'crossing'])
  })
})

describe('the first time the street side is needed', () => {
  beforeAll(async () => {
    await ensureProjects()
    await projectActions.create({ survey: { fileName: 'block.dxf', dxfText: '', roles: {} } })
  })
  beforeEach(() => {
    useSafety.setState({ toast: null })
    streetAsked()
    useStreetAsk.setState({ shown: [] })
    usePlan.getState().load(garageFloor())
  })
  const survey = { boundary: RECT, origin: [0, 0] as Vec2 }
  const kerbFeature = { type: 'kerb' as const, geom: { kind: 'line' as const, pts: [[-5, -4], [25, -4]] as Vec2[] } }

  it('takes the side the survey shows, as one undo step, says so, and isn’t put again', () => {
    askStreetSide(projectsNow().currentId)
    const steps = usePlan.getState().past.length
    expect(settleStreetSide(survey, [kerbFeature])).toBe('set')
    expect(frontEdgeOf(usePlan.getState().plan, RECT)).toBe(0)
    expect(usePlan.getState().past).toHaveLength(steps + 1)
    expect(useSafety.getState().toast?.text).toMatch(/^The street is taken as the .+, from the kerb the survey shows\. Change it any time in Site › Block\.$/)
    expect(useStreetAsk.getState().waiting).not.toContain(projectsNow().currentId)
    // Undone: it waits in the plan's question list again, and isn't taken again by itself.
    useSafety.getState().toast!.undo!()
    expect(frontEdgeOf(usePlan.getState().plan, RECT)).toBeUndefined()
    expect(useStreetAsk.getState().waiting).toContain(projectsNow().currentId)
    expect(settleStreetSide(survey, [kerbFeature])).toBeNull()
  })

  it('asks once where the survey doesn’t show it, and never takes the low side', () => {
    askStreetSide(projectsNow().currentId)
    expect(settleStreetSide(survey, [])).toBe('ask')
    expect(frontEdgeOf(usePlan.getState().plan, RECT)).toBeUndefined()
    expect(settleStreetSide(survey, [])).toBeNull()
    // It still waits, in the list, until it's answered or put off.
    expect(useStreetAsk.getState().waiting).toContain(projectsNow().currentId)
  })

  it('leaves alone a project that isn’t waiting on it (an older one), or one whose side is set', () => {
    expect(settleStreetSide(survey, [kerbFeature])).toBeNull()
    expect(frontEdgeOf(usePlan.getState().plan, RECT)).toBeUndefined()
    askStreetSide(projectsNow().currentId)
    usePlan.getState().commit(p => ({ ...p, checks: { pathway: 'cdc', battleAxe: false, frontEdge: 2 } }))
    expect(settleStreetSide(survey, [kerbFeature])).toBeNull()
    expect(frontEdgeOf(usePlan.getState().plan, RECT)).toBe(2)
  })
})
