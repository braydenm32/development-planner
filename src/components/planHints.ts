// What the plan says where it is only for looking at (Site, Approvals, Share), and where it leads.

/**
 * Outside Design and Earthworks the plan is for looking at: a plain drag pans, and nothing moves
 * until it has been selected with a click first. Each area says so in its own words.
 */
export const AREA_HINTS: Record<string, string> = {
  site: 'Drag to pan, scroll to zoom. This is the block as surveyed; the house is drawn in Design.',
  share: 'Click a room, wall or roof to read it. The house is changed in Design.',
  approvals: 'The pins are the checks to fix or confirm. The house is changed in Design, the ground and its retaining walls in Earthworks.',
}

/** Areas whose note also leads to Earthworks, where their pins are as often fixed as in Design (FL-20). */
export const ALSO_EARTHWORKS: ReadonlySet<string> = new Set(['approvals'])
