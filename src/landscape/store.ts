// What the landscaping tools draw next: each tool's width, paving, height and kind, as its card
// beside the rail sets them (the plan's own tools keep theirs in src/plan/store.ts). Not saved.

import { create } from 'zustand'
import { LAND_DEFAULTS, type LandDefaults } from './model'

interface LandDefaultsStore extends LandDefaults {
  set: <K extends keyof LandDefaults>(kind: K, patch: Partial<LandDefaults[K]>) => void
}

export const useLandDefaults = create<LandDefaultsStore>((setState, getState) => ({
  ...LAND_DEFAULTS,
  set: (kind, patch) => setState({ [kind]: { ...getState()[kind], ...patch } } as Partial<LandDefaultsStore>),
}))
