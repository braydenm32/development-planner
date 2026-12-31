// Whether the plan is drawn on canvases where a layer has been converted (src/plancanvas), or all as
// SVG. On, with no control in the app. The way back, from the browser's console:
//   localStorage.setItem('plan-canvas', 'off')
// and reload. It is on this device only, and nothing about the plan depends on it.

import { createContext } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'

const KEY = 'plan-canvas'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

/** `aside`: put back to SVG for a moment, while something reads or prints the drawing. */
const useSwitch = create<{ on: boolean; aside: boolean }>(() => ({ on: read(), aside: false }))

export function setPlanCanvas(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, 'off')
  } catch {
    // Private windows: for this visit.
  }
  useSwitch.setState({ on })
}

/** The browser gave no canvas to draw on (a phone short of memory): the plan is all SVG again until the app is next opened. */
export const withoutCanvas = (): void => useSwitch.setState({ on: false })

/** Whether the plan is on canvases just now. */
export const isOnCanvas = (): boolean => useSwitch.getState().on && !useSwitch.getState().aside

/** Round what is drawn on the plan's top sheet, which takes no pointer: a layer there leaves copies of itself only for the labels' sorting out. */
export const OnTop = createContext(false)

/** What the layers in here are moved or turned by from where their marks are written, as SVG writes it: the house, while it is dragged. */
export const Moved = createContext<string | undefined>(undefined)

/** How far along the marks of the layers in here stand from where they are written, while the plan is on canvases (planedit/paper.ts): `sheet.ts` paints them there, and the unseen copies are moved there. */
export const Along = createContext<readonly [number, number]>([0, 0])

/** Whether a layer goes on a canvas. */
export const useOnCanvas = (): boolean => useSwitch(s => s.on && !s.aside)

const putAside = (aside: boolean) => {
  if (useSwitch.getState().on || !aside) flushSync(() => useSwitch.setState({ aside }))
}

/** Do something with the whole plan in its SVG, as with the switch off: what reads the drawing (export/snapshot.ts) finds all of it there. */
export function drawnAsSvg<T>(work: () => T): T {
  putAside(true)
  try {
    return work()
  } finally {
    putAside(false)
  }
}

// A printed page has the drawing as sharp as the paper, not as the screen.
if (typeof window !== 'undefined') {
  window.addEventListener?.('beforeprint', () => putAside(true))
  window.addEventListener?.('afterprint', () => putAside(false))
}
