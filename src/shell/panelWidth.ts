// How wide the tab panel and inspector are on a desktop, as shell.css sets them, so
// the plan and the 3D view frame what they show clear of them.

export const PANEL_W = 332
export const INSPECTOR_W = 300

/** Check everything's list down the right of the canvas (src/steps; steps.css sets it from --steps-w). */
export const STEPS_W = 340

/** Site › Existing features, a retaining wall's card and the sections' drawings have the most to read: they get a wider panel (px). */
export const WIDE_W = 440

/** The tabs whose panel is wide. A retaining wall's card is wide in the inspector too. */
export const WIDE_TABS: ReadonlySet<string> = new Set(['site/features', 'design/ground', 'design/driveway', 'design/sections'])

/**
 * Whether a tab's panel is wide: one of WIDE_TABS. Ground (its Retaining walls list the widest) and
 * Driveway are both, so the plan doesn't jump sideways going from one to the other (TI-14).
 */
export const panelIsWide = (tabKey: string) => WIDE_TABS.has(tabKey)

/** Review's cost tabs are wider still: an estimate line has its quantity, rate and amount side by side (px). */
export const COSTS_W = 560

/**
 * A window this narrow (px) has no room for a wide panel and a retaining wall's card side by side:
 * with the nav and the tool rail the two would cover each other and all of the plan (ground-08).
 */
export const WIDE_PAIR_MIN = 1100

/** The materials card beside the plan on Review › Costs (px). */
export const COSTS_ASIDE_W = 360
