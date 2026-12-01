// The 3D view, once built, is kept behind the plan so going back to it is quick (src/App.tsx). Kept
// for ever it holds the graphics card's memory (its renderer, the ground, the house, the textures)
// all the while someone drafts on the plan; so after a while unseen it is let go, and the next
// switch to 3D builds it again, with the plan and its "Building the 3D view" note meanwhile.

/** How long the 3D view may sit unseen behind the plan before it is let go (ms): five minutes. */
export const LET_GO_AFTER_MS = 5 * 60 * 1000

/**
 * When to let go of the kept 3D view, in ms from now: never while it is on screen (or when none
 * is kept), otherwise LET_GO_AFTER_MS after it was last shown.
 */
export function letGoIn(kept: boolean, onScreen: boolean): number | null {
  return kept && !onScreen ? LET_GO_AFTER_MS : null
}
