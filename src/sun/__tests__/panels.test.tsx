// The sun in the panels, for a box house in Sydney with a north window in its living room: the
// room's Living area tick and winter sun, the Overview's sun group, the plan key's Shadows switch
// and Site › Sun.

import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import type { Survey } from '../../lib/survey'
import type { Terrain } from '../../lib/terrain'
import type { Opening, Plan, Wall } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { ShellContext, type ShellData } from '../../shell/context'
import { OverviewSheet } from '../../shell/OverviewSheet'
import { TAB_PANELS } from '../../shell/sections'
import type { KeyNumbers } from '../../shell/useKeyNumbers'
import { sunFacts, winterDay } from '../facts'
import { RoomSun } from '../RoomSun'
import { ShadowsKey } from '../ShadowPlan'
import { useSun } from '../store'
import { loadParts } from '../../shell/lazily'
import { fakePage, fakePages } from '../../__tests__/fakePage'

// The panels arrive when first opened (src/shell/lazily.tsx): here they are all fetched first.
beforeAll(loadParts)

const L0 = 'level_ground'
const wall = (id: string, a: Vec2, b: Vec2): Wall => ({ id, level: L0, a, b, thickness: 0.2, kind: 'external' })
const north: Opening = { id: 'win-n', wall: 'n', kind: 'window', offset: 5, width: 2, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false }
const plan: Plan = {
  version: 1,
  levels: [{ id: L0, name: 'Ground floor', elevation: 0, height: 2.7 }],
  walls: [wall('s', [0, 0], [10, 0]), wall('e', [10, 0], [10, 8]), wall('n', [10, 8], [0, 8]), wall('w', [0, 8], [0, 0])],
  openings: [north],
  rooms: [{ id: 'r', level: L0, name: 'Living', at: [5, 4] }],
  areas: [],
  roofs: [],
  stairs: [],
  furniture: [],
  placement: { e: 0, n: 0, rotation: 0, ffl: 50.3 },
}
const boundary: Vec2[] = [
  [-10, -10],
  [20, -10],
  [20, 20],
  [-10, 20],
]
// Just what the sun reads from the survey: the boundary, its origin and the ground (flat at RL 50).
const survey = { boundary, origin: [0, 0] } as unknown as Survey
const terrain = { grid: { sample: () => 50 } } as unknown as Terrain

/** Markup as the words a person reads. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&rsquo;/g, '’')
    .replace(/\s+/g, ' ')
    .trim()

function load(p: Plan) {
  usePlan.getState().load(p)
  Object.assign(usePlan.getInitialState(), usePlan.getState())
}

describe('the sun in the panels', () => {
  beforeEach(() => {
    load(plan)
    useSun.setState({ planShadows: true })
    Object.assign(useSun.getInitialState(), useSun.getState())
  })

  it('ticks a room called Living as a living area, with its winter sun', () => {
    const html = renderToStaticMarkup(<RoomSun plan={plan} room={plan.rooms[0]} survey={survey} terrain={terrain} earth={null} />)
    expect(html).toMatch(/<input type="checkbox" checked=""/)
    // The tick says what it is for (HO-41), then the hours.
    const WHY = 'Living area: check its winter sun Site › Sun works out the midwinter sun on each living area. The tick follows the room’s type until you change it.'
    expect(words(html)).toBe(`${WHY} Winter sun on its windows and glass doors: 6 h between 9 am and 3 pm on 21 June (north 6 h).`)
    const bed = { ...plan.rooms[0], name: 'Bed 1' }
    const off = renderToStaticMarkup(<RoomSun plan={{ ...plan, rooms: [bed] }} room={bed} survey={survey} terrain={terrain} earth={null} />)
    expect(off).not.toContain('checked')
    expect(words(off)).toBe(WHY)
    // A type has the say over the name: a room called Living that is a bedroom isn't ticked, and a study typed Living is.
    const typed = (name: string, type: 'bedroom' | 'living') => {
      const r = { ...plan.rooms[0], name, type }
      return renderToStaticMarkup(<RoomSun plan={{ ...plan, rooms: [r] }} room={r} survey={survey} terrain={terrain} earth={null} />)
    }
    expect(typed('Living', 'bedroom')).not.toContain('checked')
    expect(typed('Bed 1', 'living')).toContain('checked')
  })

  it('gives the Overview a sun group', () => {
    const sun = sunFacts({ plan, boundary, origin: [0, 0], ground: terrain.grid, date: winterDay() })
    const n: KeyNumbers = { levels: [], floorArea: null, ffl: 50.3, floors: [], earth: null, retaining: null, roof: null, roofs: [], roofArea: 0, batters: null, placement: null, sun }
    const text = words(renderToStaticMarkup(<OverviewSheet numbers={n} stats={null} onBalance={() => {}} onClose={() => {}} />))
    expect(text).toContain('Sun on 21 June Open Living, sun on its windows 6 h')
    expect(text).toContain('The house’s shadow stays on your block from 9 am to 3 pm.')
  })

  it('keys the shadows on the plan', () => {
    expect(words(renderToStaticMarkup(<ShadowsKey />))).toBe('Shadows, 21 June 9 am 12 pm 3 pm Over the boundary On the ground, finished where cut or filled. Times AEST.')
    useSun.setState({ planShadows: false })
    Object.assign(useSun.getInitialState(), useSun.getState())
    expect(words(renderToStaticMarkup(<ShadowsKey />))).toBe('Shadows, 21 June')
  })

  it('shows the place, the time, north, the 9, 12 and 3 shadows and the living areas in Site › Sun', () => {
    const Tab = TAB_PANELS['site/sun']
    const data = { survey, terrain, earth: null } as unknown as ShellData
    const text = words(
      renderToStaticMarkup(
        <ShellContext.Provider value={data}>
          <Tab />
        </ShellContext.Provider>,
      ),
    )
    expect(text).toContain('Where the block is Near Sydney')
    expect(text).toContain('Sydney (33.870° S, 151.210° E)')
    expect(text).toContain('Australian Eastern Standard Time (UTC+10), with no daylight saving')
    expect(text).toContain('The sun takes the survey’s north as true north.')
    expect(text).toMatch(/9 am : sun 19° up in the north-east; shadow \d+ m²/)
    expect(text).toMatch(/12 pm : sun 33° up in the north; shadow \d+ m²/)
    expect(text).toContain('The house’s shadow stays on your block from 9 am to 3 pm.')
    expect(text).toContain('Living: 6 h (north window 6 h)')
    expect(text).toContain('Shadows are estimates.')
  })

  it('labels its two ticks as the Sun button’s and the Key’s, and the empty living areas lead to the plan, not a tab that went', () => {
    const Tab = TAB_PANELS['site/sun']
    const data = { survey, terrain, earth: null } as unknown as ShellData
    const show = (p: Plan) => {
      load(p)
      return words(renderToStaticMarkup(<ShellContext.Provider value={data}><Tab /></ShellContext.Provider>))
    }
    const text = show(plan)
    expect(text).toContain('The same switch as Sun on the 3D view’s bar.')
    expect(text).toContain('The same switch as Shadows, 21 June in the plan’s Key.')
    const none = show({ ...plan, rooms: plan.rooms.map(r => ({ ...r, name: 'Bed 1', type: 'bedroom' as const })) })
    expect(none).toContain('pick a room on the plan and tick Living area on its card')
    expect(none).not.toContain('Design › Rooms')
  })
})

describe('leaving Site › Sun (SHELL-6)', () => {
  fakePages()
  const data = { survey, terrain, earth: null } as unknown as ShellData
  const visit = () => {
    const Tab = TAB_PANELS['site/sun']
    const page = fakePage()
    page.render(
      <ShellContext.Provider value={data}>
        <Tab />
      </ShellContext.Provider>,
    )
    return page
  }
  it('lights the 3D view while it is open, and puts the light back as it was after', () => {
    load(plan)
    useSun.setState({ on: false })
    const page = visit()
    expect(useSun.getState().on).toBe(true)
    page.unmount()
    expect(useSun.getState().on).toBe(false)
    // Already on: it stays on.
    useSun.setState({ on: true })
    visit().unmount()
    expect(useSun.getState().on).toBe(true)
  })
})
