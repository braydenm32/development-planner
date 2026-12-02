// The Window tool's Kind starts at Sliding, with no "Not set" to pick; a window saved with no kind
// keeps showing "Not set" on its own card, and is left as it was. A door changed to a window on its
// card takes a window's size while it's still a door's usual one, and its head stays under the wall.

import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { normalizePlan, WINDOW_DEFAULT, type Opening } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { OpeningKindField, ToolOpeningKind } from '../OpeningKind'
import { SelectionPanel } from '../PlanSections'

const selected = (html: string) => html.match(/<option value="([^"]*)" selected="">/)?.[1]
const win = (patch: Partial<Opening> = {}): Opening => ({ id: 'w', wall: 'south', kind: 'window', offset: 2, ...WINDOW_DEFAULT, flipHinge: false, flipSwing: false, ...patch })

describe('the kind of window', () => {
  it('is Sliding on the Window tool, with no Not set', () => {
    const html = renderToStaticMarkup(<ToolOpeningKind kind="window" />)
    expect(selected(html)).toBe('sliding')
    expect(html).not.toContain('Not set')
  })

  it('is Sliding on a tool whose settings were saved with no kind', () => {
    const was = usePlan.getState().openingDefaults.window
    usePlan.getState().setOpeningDefaults('window', { ...WINDOW_DEFAULT })
    expect(selected(renderToStaticMarkup(<ToolOpeningKind kind="window" />))).toBe('sliding')
    usePlan.getState().setOpeningDefaults('window', was)
  })

  it('shows Not set on an older window with none, and only there', () => {
    const old = renderToStaticMarkup(<OpeningKindField opening={win()} />)
    expect(selected(old)).toBe('')
    expect(old).toContain('Not set')
    const sliding = renderToStaticMarkup(<OpeningKindField opening={win({ style: 'awning' })} />)
    expect(selected(sliding)).toBe('awning')
    expect(sliding).not.toContain('Not set')
  })
})

describe('changing a door to a window on its card (panels-07)', () => {
  fakePages()
  /** The door's card, mounted as the inspector has it, and its Type list's change as React last handed it. */
  function card(id: string) {
    const st = usePlan.getState()
    st.load(normalizePlan({ ...garageFloor(), name: 'Sample house' }))
    st.select({ type: 'opening', id })
    const page = fakePage()
    page.render(<SelectionPanel plan={usePlan.getState().plan!} survey={{ origin: [0, 0] } as never} terrain={{} as never} earth={null} />)
    const type = page.box.all().find(n => n.nodeName === 'SELECT' && n.options.some(o => o.attributes.value === 'garage'))!
    const key = Object.keys(type).find(k => k.startsWith('__reactProps$'))!
    return (kind: string) => act(() => (type as unknown as Record<string, { onChange: (e: object) => void }>)[key].onChange({ target: { value: kind } }))
  }
  const opening = (id: string) => usePlan.getState().plan!.openings.find(o => o.id === id)!

  it('a door still at the usual 820 x 2040 becomes a window at the Window tool’s size', () => {
    card('office_door')('window')
    const { width, height, sill } = usePlan.getState().openingDefaults.window
    expect(opening('office_door')).toMatchObject({ kind: 'window', width, height, sill })
  })

  it('a typed size stays, on a sill low enough for its head to stay under the 2.7 m wall', () => {
    card('entry')('window')
    expect(opening('entry')).toMatchObject({ kind: 'window', width: 0.92, height: 2.04, sill: 0.66 })
  })
})
