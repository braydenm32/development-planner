// The ground the pointer is over in the 3D view, for the line that reads it (GroundReadout.tsx).

import { create } from 'zustand'
import type { HoverInfo } from './SiteView'

export const usePointed = create<{ hover: HoverInfo | null }>(() => ({ hover: null }))

/** The ground (or the mark) the pointer is over in 3D, or null once it leaves. */
export const pointAtGround = (hover: HoverInfo | null) => usePointed.setState({ hover })
