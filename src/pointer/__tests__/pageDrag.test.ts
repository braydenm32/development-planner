// A press on a drawing never selects the page's words or picks selected ones up (src/pointer/pageDrag.ts),
// which would stop the plan hearing where the pointer goes.

import { describe, expect, it } from 'vitest'
import { noPageDrag } from '../pageDrag'

/** A window that hears a press and then what the browser makes of it, each on a piece of the page. */
function page() {
  const w = new EventTarget()
  const stop = noPageDrag(w)
  const send = (type: string, target: unknown) => {
    const e = new Event(type, { cancelable: true })
    Object.defineProperty(e, 'target', { value: target })
    w.dispatchEvent(e)
    return e.defaultPrevented
  }
  return { stop, send, stopped: (type: string, press: unknown, source: unknown = press) => (send('pointerdown', press), send(type, source)) }
}
const el = (...is: string[]) => ({ closest: (q: string) => (q.split(', ').some(s => is.includes(s)) ? {} : null) })
const words = (...of: string[]) => ({ parentElement: el(...of) })

describe.each(['dragstart', 'selectstart'])('the browser’s own %s', type => {
  it('never comes of a press on a drawing, whatever words the browser says it is of', () => {
    const { stopped, stop } = page()
    expect(stopped(type, el('svg'))).toBe(true)
    expect(stopped(type, el('canvas'), words())).toBe(true)
    expect(stopped(type, null, words('.plan-editor'))).toBe(true)
    stop()
    expect(stopped(type, el('svg'))).toBe(false)
  })

  it('is left alone in a panel, in a box typed in on the plan, and once the press is over', () => {
    const { stopped, send } = page()
    expect(stopped(type, el(), words())).toBe(false)
    expect(stopped(type, el('.plan-editor', 'input'))).toBe(false)
    send('pointerdown', el('svg'))
    send('pointerup', el('svg'))
    expect(send(type, words())).toBe(false)
  })
})
