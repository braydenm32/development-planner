// Whether a best-spot search has a result to draw on the plan. On its own, so the plan can ask
// without bringing the search with it: the search (./store.ts) says so here when it has one.

import { create } from 'zustand'

export const useSpotDrawn = create<{ any: boolean }>(() => ({ any: false }))
