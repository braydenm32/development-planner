// panels-01: a value typed in the selection card, then a press on the plan instead of Enter or
// Tab. The press leaves the box first (src/nav/keys.ts endTyping, called by the plan's press), so
// the value goes to the thing it was typed for; and the card is keyed by what is picked, so a box
// can never carry its text over to another thing's box. Made-up block and house only.

import { act } from 'react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages, type FakeNode } from '../../__tests__/fakePage'
import { endTyping } from '../../nav/keys'
import { house, loadBlock, shellData } from '../../phone/__tests__/block'
import type { Plan } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { Inspector } from '../CanvasChrome'
import { loadParts } from '../lazily'

const { survey, terrain } = loadBlock()

/** The test house with a window in its south wall; every wall is 300 mm thick. */
const withWindow = (): Plan =>
  house({ openings: [{ id: 'win', wall: 's', kind: 'window', offset: 3, width: 1.2, height: 1.2, sill: 0.9, flipHinge: false, flipSwing: false }] })

/** The card as the app shows it beside the plan. */
function Card() {
  const plan = usePlan(s => s.plan)!
  return <Inspector d={{ ...shellData(survey, terrain, null), plan, survey, terrain }} />
}

type Box = FakeNode & { blur: () => void }
type On = { onFocus: () => void; onBlur: () => void; onChange: (e: object) => void }

/** A box's handlers, as React last handed them to it. */
const on = (n: FakeNode): On => {
  const key = Object.keys(n).find(k => k.startsWith('__reactProps$'))!
  return (n as unknown as Record<string, On>)[key]
}
const focused = () => (document as unknown as { activeElement: FakeNode | null }).activeElement
const focus = (n: FakeNode | null) => ((document as unknown as { activeElement: FakeNode | null }).activeElement = n)

/** The card's number box with this label. */
function box(page: ReturnType<typeof fakePage>, label: string): Box {
  const row = page.box.all().find(n => n.nodeName === 'LABEL' && n.childNodes[0]?.textContent === label)
  const input = row?.all().find(n => n.nodeName === 'INPUT') as Box | undefined
  if (!input) throw new Error(`no ${label} box`)
  // Leaving the box, as the browser does it: React hears it only while the box is still on the page.
  input.blur = () => {
    if (focused() === input) focus(null)
    if (page.box.contains(input)) act(() => on(input).onBlur())
  }
  return input
}

/** What a box shows. */
const shows = (n: FakeNode) => (n as unknown as { value?: string }).value ?? n.attributes.value

/** Type into a box, without pressing Enter or Tab. */
function type(input: Box, text: string) {
  focus(input)
  act(() => on(input).onFocus())
  act(() => on(input).onChange({ target: { value: text } }))
}

const wall = (id: string) => usePlan.getState().plan!.walls.find(w => w.id === id)!
const opening = (id: string) => usePlan.getState().plan!.openings.find(o => o.id === id)!
const pick = (sel: { type: 'wall' | 'opening'; id: string } | null) => act(() => usePlan.getState().select(sel))

describe('a value typed in the selection card, then a press on the plan (panels-01)', () => {
  fakePages()
  beforeAll(() => loadParts())
  beforeEach(() => {
    // The card hands focus back to the plan a frame after it closes: not needed here.
    vi.stubGlobal('requestAnimationFrame', () => 0)
    usePlan.getState().load(withWindow())
    usePlan.getState().select({ type: 'opening', id: 'win' })
  })

  it('keeps a window’s Height for the window when a wall is pressed next', () => {
    const page = fakePage()
    page.render(<Card />)
    const height = box(page, 'Height')
    type(height, '900')
    // The press on the wall: the plan leaves the box first, then picks.
    endTyping()
    pick({ type: 'wall', id: 's' })
    expect(opening('win').height).toBeCloseTo(0.9, 9)
    expect(wall('s').thickness).toBe(0.3)
    expect(shows(box(page, 'Thickness'))).toBe('300')
  })

  it('never puts it in the wall’s Thickness, even if the box is left only after the pick', () => {
    const page = fakePage()
    page.render(<Card />)
    const height = box(page, 'Height')
    type(height, '900')
    // A press that picks before the box is left (the browser moves focus after the plan's press).
    pick({ type: 'wall', id: 's' })
    height.blur()
    expect(wall('s').thickness).toBe(0.3)
    expect(opening('win').height).toBe(1.2)
    // The wall's card has a box of its own, showing the wall's own thickness.
    const thickness = box(page, 'Thickness')
    expect(thickness).not.toBe(height)
    expect(shows(thickness)).toBe('300')
  })

  it('never puts one wall’s Thickness on the next wall pressed', () => {
    usePlan.getState().select({ type: 'wall', id: 's' })
    const page = fakePage()
    page.render(<Card />)
    const thickness = box(page, 'Thickness')
    type(thickness, '200')
    // Picked before the box is left: what was typed is dropped, never put on the wall picked.
    pick({ type: 'wall', id: 'e' })
    thickness.blur()
    expect(wall('e').thickness).toBe(0.3)
    expect(wall('s').thickness).toBe(0.3)
  })
})
