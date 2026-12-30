// Whether the plan is drawn on canvases where a layer has been converted (src/plancanvas), or all as
// SVG. Off for now, with no control in the app: from the browser's console,
//   localStorage.setItem('plan-canvas', 'on')
// and reload. It is on this device only, and nothing about the plan depends on it.

import { createContext, useContext } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'

const KEY = 'plan-canvas'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

/** `aside`: put back to SVG for a moment, while something reads or prints the drawing. */
const useSwitch = create<{ on: boolean; aside: boolean }>(() => ({ on: read(), aside: false }))

export function setPlanCanvas(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, 'on')
    else localStorage.removeItem(KEY)
  } catch {
    // Private windows: for this visit.
  }
  useSwitch.setState({ on })
}

/** The browser gave no canvas to draw on (a phone short of memory): the plan is all SVG again until the app is next opened. */
export const withoutCanvas = (): void => useSwitch.setState({ on: false })

/** Whether the plan is on canvases just now. */
export const isOnCanvas = (): boolean => useSwitch.getState().on && !useSwitch.getState().aside

/** Round part of the plan that is drawn as SVG whatever the switch says: what is dragged, which the top sheet carries. */
export const AsSvg = createContext(false)

/** How far along the marks of the layers in here stand from where they are written, while the plan is on canvases (planedit/paper.ts): `sheet.ts` paints them there, and the unseen copies are moved there. */
export const Along = createContext<readonly [number, number]>([0, 0])

/** Whether a layer here goes on a canvas. */
export function useOnCanvas(): boolean {
  const asSvg = useContext(AsSvg)
  return useSwitch(s => s.on && !s.aside) && !asSvg
}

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
