// A press on a drawing never becomes the browser's own drag of selected text (src/pointer/pageDrag.ts), which
// would stop the plan hearing where the pointer goes.

import { describe, expect, it } from 'vitest'
import { noPageDrag } from '../pageDrag'

/** A window that hears a press and then the browser's drag, each on a piece of the page. */
function page() {
  const w = new EventTarget()
  const stop = noPageDrag(w)
  const send = (type: string, target: unknown) => {
    const e = new Event(type, { cancelable: true })
    Object.defineProperty(e, 'target', { value: target })
    w.dispatchEvent(e)
    return e.defaultPrevented
  }
  return { stop, dragged: (press: unknown, source: unknown = press) => (send('pointerdown', press), send('dragstart', source)) }
}
const el = (inDrawing: boolean) => ({ closest: () => (inDrawing ? {} : null) })
const words = (inDrawing: boolean) => ({ parentElement: el(inDrawing) })

describe('the browser’s own drag', () => {
  it('never starts from a press on a drawing, whatever text the browser says is being dragged', () => {
    const { dragged, stop } = page()
    expect(dragged(el(true))).toBe(true)
    expect(dragged(el(true), words(false))).toBe(true)
    expect(dragged(null, words(true))).toBe(true)
    stop()
    expect(dragged(el(true))).toBe(false)
  })

  it('is left alone from a press on a panel’s text', () => {
    expect(page().dragged(el(false), words(false))).toBe(false)
  })
})
