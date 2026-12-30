// Whether the plan is drawn on canvases where a layer has been converted (src/plancanvas), or all as
// SVG. Off for now, with no control in the app: from the browser's console,
//   localStorage.setItem('plan-canvas', 'on')
// and reload. It is on this device only, and nothing about the plan depends on it.

import { create } from 'zustand'

const KEY = 'plan-canvas'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

export const usePlanCanvas = create<{ on: boolean }>(() => ({ on: read() }))

export function setPlanCanvas(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, 'on')
    else localStorage.removeItem(KEY)
  } catch {
    // Private windows: for this visit.
  }
  usePlanCanvas.setState({ on })
}
