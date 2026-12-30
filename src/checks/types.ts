// The compliance checker's shared types. Each rule names its source and how sure the
// research was of it (docs/research), so the panel can show that next to the result.

import type { Vec2 } from '../lib/geom'

/** CDC: complying development under the Housing Code. DA: development application under the council's LEP and DCP. */
export type Pathway = 'cdc' | 'da'

/** A council whose LEP and DCP the checks know (src/checks/councils). */
export type CouncilId = 'wollongong' | 'kiama' | 'blue-mountains' | 'central-coast'

/**
 * How sure the research is of a rule, as marked in docs/research:
 * read = from the official text; secondary = from an official explainer or summary;
 * unverified = commonly quoted or inferred, not confirmed.
 */
export type Confidence = 'read' | 'secondary' | 'unverified'

/**
 * pass, warn, fail; unknown when the app can't tell yet (it needs an input); incomplete when the
 * design doesn't have what the check measures yet (a closed outline, a roof, rooms), so it can't
 * pass; pending for a tree marked for removal; info for something worth knowing that no rule
 * passes or fails (the winter sun on your own living areas).
 */
export type CheckStatus = 'pass' | 'warn' | 'fail' | 'unknown' | 'incomplete' | 'pending' | 'info'

export interface Source {
  /** "Housing Code cl 3.9", "Wollongong DCP B1 4.4.2(2)". */
  clause: string
  confidence: Confidence
  /** When the text was read, as the research gives it. */
  asAt: string
}

/** A row that waits for the street side: Checks puts the question in the row (and under Lot facts). */
export const NEED_FRONT = 'Pick the side that faces the street (or the lot in front), and this can be checked.'

export interface CheckResult {
  /** Stable id: `rule` or `rule:item` (for example a tree). */
  id: string
  /** What is being checked, in plain words: "Building height". */
  title: string
  status: CheckStatus
  /** The design's value: "7.42 m above existing ground". */
  value?: string
  /** What the rule allows: "8.5 m". */
  limit?: string
  /** Why, or what's assumed, in a sentence. */
  note?: string
  source: Source
  /** A tree this row is about, so the panel can offer to mark it. */
  tree?: string
  /** The tree is on this block, so it can be marked for removal (not a neighbour's). */
  removable?: boolean
  /** The retaining walls this row is about (the ones over the limit, say), so Checks can point them out on the plan. */
  walls?: string[]
  /** Where it's fixed when that isn't its topic's usual place: an earthworks row whose worst spot is a driveway's, or a retaining wall's level ground, or one put right by the floor level. */
  fixAt?: 'driveway' | 'walls' | 'place'
  /**
   * The app can't judge this row by itself (it never passes, whatever is drawn), so the person can
   * tick it as checked (./confirm.ts). Only rules set this; a row the app can judge never has it.
   */
  confirmable?: boolean
  /** What a tick on it is about, when that isn't simply what the row says: the driveway's shape, say. */
  about?: string
  /** That thing in words, for the line when a tick is cleared: "the driveway". */
  aboutWhat?: string
  /** Ticked by the person and still holding: the row counts as OK. */
  confirmed?: Confirmation
  /** Ticked once, but what it was about has changed since. */
  cleared?: Confirmation
  /** A thing in the drawing this row is about (a stair, a door, a wall), to pick on the plan. */
  pick?: DrawingPick
}

/** A stair, door, window or wall a row is about: picked by Go to fix, and pinned on the plan. */
export interface DrawingPick {
  sel: { type: 'stair' | 'opening' | 'wall'; id: string }
  level: string
  /** Its outline or line on the plan (the plan's own frame), to frame there. */
  frame: Vec2[]
  /** Where it is, in the survey's local frame, for its pin. */
  at: Vec2
  /** A copy drawn on another that can go without losing anything: the row offers to remove it. */
  copy?: boolean
}

/** A check the person ticked as checked: when ("2026-12-02"), their note, and what it was about then. */
export interface Confirmation {
  on: string
  note?: string
  about: string
}

/** Facts about the block the survey doesn't hold, kept with the plan. */
export interface CheckSettings {
  pathway: Pathway
  /**
   * Which council's rules are switched on for the DA checks. A block is in one council, so at most one is on.
   * Missing on plans saved before councils could be switched (see checkSettingsOf).
   */
  councils?: Partial<Record<CouncilId, boolean>>
  /** The lot reaches the road by an access handle that the survey boundary leaves out. */
  battleAxe: boolean
  /** Lot area on the title, handle included (m²). The LEP measures floor space ratio against it. */
  titleArea?: number
  /** Boundary edge (by index) that faces the lot in front, or the street on an ordinary lot. */
  frontEdge?: number
  /** Boundary edge (by index) along the second street of a corner lot. Missing: the block has one street, or it hasn't been picked. */
  secondEdge?: number
  /** Boundary edge (by index) at the rear. Defaults to the one opposite the front. */
  rearEdge?: number
  /** Lot width at the building line (m), as council reads it. Unset shows both edge lengths' results. */
  lotWidth?: number
  /** LEP Height of Buildings Map value (m). */
  lepHeight?: number
  /** LEP Floor Space Ratio Map value (n:1). */
  lepFsr?: number
  /** The checks the person has ticked as checked, by row id (./confirm.ts). */
  confirmed?: Record<string, Confirmation>
}

export const DEFAULT_CHECK_SETTINGS: CheckSettings = { pathway: 'cdc', battleAxe: false, councils: {} }

/** A tree as the checks see it (adapter over the site features' trees). Positions in the survey's local frame. */
export interface CheckTree {
  id: string
  label: string
  at: Vec2
  /** Trunk diameter (m), taken as measured at 1.4 m. */
  trunk: number
  height?: number
  /** Marked for removal, pending the DA or CDC. */
  remove: boolean
  /** The trunk is over the boundary: the neighbour's tree, not yours to mark for removal. */
  neighbour?: boolean
}
