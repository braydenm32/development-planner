// Where the ground is the nearest thing on screen. The ground, and what's laid flat on it, is drawn
// after everything solid (GROUND_ORDER) and marks its pixels in the stencil; the suggested retaining
// walls then show through the ground they'd hold, but not through the house standing on it
// (src/components/SuggestedGhosts.tsx).

import * as THREE from 'three'

const GROUND = 1

/** The render order of the ground's meshes: after the house, whose pixels in front of it stay unmarked. */
export const GROUND_ORDER = 1

/** For the ground's materials: mark where it shows. */
export const MARKS_GROUND = {
  stencilWrite: true,
  stencilRef: GROUND,
  stencilZPass: THREE.ReplaceStencilOp,
} as const

/** For a second drawing of something: only the parts behind the ground, and nothing else. */
export const BEHIND_GROUND = {
  depthFunc: THREE.GreaterDepth,
  stencilWrite: true,
  stencilRef: GROUND,
  stencilFunc: THREE.EqualStencilFunc,
} as const
