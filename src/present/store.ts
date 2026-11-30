// Present: the 3D view full screen for showing people. Nothing to edit and no costs, just the
// house, stepping through a few camera spots (./spots.ts) with a slow orbit at each.
// AppShell (and a shared view) shows it while `on` and the 3D view is open; going elsewhere ends it.

import { create } from 'zustand'
import { leavePhotoView, usePhotoView } from '../photoview/store'
import { useWalk } from '../walk/walkStore'
import { SPOTS, stepSpot } from './spots'

interface PresentState {
  on: boolean
  /** Which of SPOTS the camera is at. */
  spot: number
  /** Counts moves, so going to the spot already shown still moves the camera back to it. */
  n: number
  start: () => void
  stop: () => void
  step: (by: 1 | -1) => void
  goTo: (i: number) => void
}

export const usePresent = create<PresentState>((set, get) => ({
  on: false,
  spot: 0,
  n: 0,
  start: () => {
    // Walking through or matching a photo has the camera: Present takes it back.
    if (useWalk.getState().active) useWalk.getState().leave()
    if (usePhotoView.getState().active) leavePhotoView()
    set({ on: true, spot: 0, n: get().n + 1 })
  },
  stop: () => {
    if (get().on) set({ on: false })
  },
  step: by => set({ spot: stepSpot(get().spot, by), n: get().n + 1 }),
  goTo: i => set({ spot: Math.max(0, Math.min(SPOTS.length - 1, i)), n: get().n + 1 }),
}))
