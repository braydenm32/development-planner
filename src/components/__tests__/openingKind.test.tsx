// The Window tool's Kind starts at Sliding, with no "Not set" to pick; a window saved with no kind
// keeps showing "Not set" on its own card, and is left as it was.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WINDOW_DEFAULT, type Opening } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { OpeningKindField, ToolOpeningKind } from '../OpeningKind'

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
