// The sky's light for what reflects it (glass and water), set by SceneLook while the 3D view shows.
// Only those take it: lighting everything with it would shift the finishes' colours.

import { create } from 'zustand'
import type * as THREE from 'three'

export const useSkyReflection = create<{ env: THREE.Texture | null }>(() => ({ env: null }))

export const setSkyReflection = (env: THREE.Texture | null) => useSkyReflection.setState({ env })
