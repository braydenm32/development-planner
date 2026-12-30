// What the plan says where it is only for looking at (Site, Review, Share), and where it leads.

/**
 * Outside Design the plan is for looking at: a plain drag pans, and nothing moves
 * until it has been selected with a click first. Each area says so in its own words.
 */
export const AREA_HINTS: Record<string, string> = {
  site: 'Drag to pan, scroll to zoom. This is the block as surveyed; the house is drawn in Design.',
  share: 'Click a room, wall or roof to read it. The house is changed in Design.',
  review: 'The pins are the checks to fix or confirm. The house is changed in Design, the ground and its retaining walls in Design › Ground.',
}

/**
 * The note for the tab that's open: only Checks puts pins on the plan, so Review's other tabs leave
 * them out. A block with no survey (sketched, or from the State's height data) isn't called surveyed (site-31).
 */
export function areaHint(area: string, tab: string | null, surveyed = true): string | undefined {
  const hint = AREA_HINTS[area]
  if (area === 'site' && !surveyed) return hint.replace('This is the block as surveyed;', 'This is the block, with no survey yet;')
  return area === 'review' && tab !== 'checks' ? hint.replace(/^The pins [^.]*\. /, '') : hint
}

/** Areas whose note also leads to Design › Ground, where their pins are as often fixed as anywhere in Design (FL-20). */
export const ALSO_EARTHWORKS: ReadonlySet<string> = new Set(['review'])
