// The plan editor's gentle questions, in order: when a room is made (with the Room tool, or by
// walls closing round a space) on a level that sits on the ground and has no floor type, ask how
// its floor is built, once;
// then, on a slab, offer a retaining wall where the floor cuts deep into the ground or sits high
// above it. Also the one-click "pick a contour" that sets a floor's level. Nothing here changes the
// plan until it's clicked, and every change is one undoable step.

import { create } from 'zustand'
import { pointInPolygon } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Heightfield } from '../lib/terrain'
import { floorFromContour } from '../plan/contourPick'
import { undoToastFor } from '../plan/editActions'
import { floorMoveWords } from '../plan/floorLevel'
import { levelFloorAnswer, levelOnPad, onGroundLevels, onPad, setLevelFloorType, shouldAskFloorType, floorTypeInfo, type LevelFloor } from '../plan/floorTypes'
import { groundAtPlan } from '../plan/groundOverlay'
import { faceAround, planarFaces, type Face } from '../plan/geometry'
import { earthworksOf, levelById, wallLength, type EdgeChoice, type Plan } from '../plan/model'
import { sidesAgain } from '../plan/earthSide'
import { withEdge } from '../plan/edges'
import { padId } from '../plan/platforms'
import { seatedShare } from '../plan/wallOnRetaining'
import { faceKey, newEnclosures, OFFER_GAP, OFFER_PLACEMENT, OFFER_THRESHOLD, offeredWall, retainOfferFor, type OfferPlacement, type RetainOffer } from '../plan/retainOffer'
import { placeKeptRetainingWall } from '../plan/retainingSession'
import { usePlan } from '../plan/store'

/** A room, or a space walls have just closed round, that a question is about. */
export interface Space {
  level: string
  /** The room, when there is one. */
  room?: string
  /** What "Don't ask for this room" remembers it by: the room's id, and the walls round it. */
  keys: string[]
}

/** The survey and natural ground the questions are worked out on. */
export interface FlowGround {
  survey: Pick<Survey, 'origin' | 'boundary'>
  natural: Heightfield
}

export interface OfferState {
  space: Space
  offer: RetainOffer
  placement: OfferPlacement
  gap: number
}

/** The open sides question: a space just closed that stands on retaining walls on some sides and not others. */
export interface EdgesAsk {
  space: Space
  /** Its level's pad (the earthworks' platform id), whose edge choice the answer sets. */
  pad: string
  /** Metres of its outside walls that stand on retaining walls, and that don't. */
  seated: number
  open: number
}

interface FlowState {
  /** The floor type card: the level it asks about, and the space that made it ask. */
  ask: { space: Space; more: boolean } | null
  offer: OfferState | null
  edges: EdgesAsk | null
  /** Picking a contour for this level's floor. */
  picking: { level: string } | null
  /** Levels whose floor type question was put off this visit. */
  dismissed: Set<string>
  /** Rooms and spaces whose retaining wall offer got "Not now" this visit: not offered again (C19). */
  later: Set<string>
  ground: FlowGround | null
  settings: FlowSettings
}

export interface FlowSettings {
  /** Offer a retaining wall when a slab room's floor is more than this below or above the ground (m). */
  offerAt: number
  /** Offer them at all. */
  offers: boolean
  /** Rooms (and spaces) not to offer again. */
  quiet: string[]
}

const KEY = 'design-flow-v1'
export const DEFAULT_SETTINGS: FlowSettings = { offerAt: OFFER_THRESHOLD, offers: true, quiet: [] }

function loadSettings(): FlowSettings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<FlowSettings> | null
    if (!s) return DEFAULT_SETTINGS
    return {
      offerAt: typeof s.offerAt === 'number' && s.offerAt > 0 ? s.offerAt : OFFER_THRESHOLD,
      offers: s.offers !== false,
      quiet: Array.isArray(s.quiet) ? s.quiet.filter(k => typeof k === 'string').slice(-500) : [],
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

function saveSettings(s: FlowSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // Kept for this visit only.
  }
}

export const useFlow = create<FlowState>(() => ({
  ask: null,
  offer: null,
  edges: null,
  picking: null,
  dismissed: new Set(),
  later: new Set(),
  ground: null,
  settings: loadSettings(),
}))

const get = useFlow.getState
const set = useFlow.setState
const plan = () => usePlan.getState().plan

/** The suggester's setting as this browser has it now, outside React (the earthworks worker is sent it). */
export function suggesterNow(): { offers: boolean; offerAt: number } {
  const { offers, offerAt } = useFlow.getState().settings
  return { offers, offerAt }
}

export function setFlowSettings(patch: Partial<FlowSettings>) {
  const settings = { ...get().settings, ...patch }
  set({ settings })
  saveSettings(settings)
}

/** The plan editor says which survey and ground it is drawing on. */
export function setFlowGround(ground: FlowGround | null) {
  if (get().ground?.survey !== ground?.survey || get().ground?.natural !== ground?.natural) set({ ground })
}

/** The enclosed space a space is, on its level now. */
function faceOf(p: Plan, space: Space): Face | null {
  const faces = planarFaces(p.walls.filter(w => w.level === space.level))
  if (space.room) {
    const r = p.rooms.find(x => x.id === space.room)
    return r ? faceAround(r.at, faces) : null
  }
  const key = space.keys.find(k => k.startsWith('face:'))
  return faces.find(f => f.area > 0 && faceKey(f) === key) ?? null
}

/** The levels that sit on the ground, on the ground the plan editor is drawing on (the lowest alone without it). */
function groundedLevels(p: Plan): Set<string> {
  const g = get().ground
  return onGroundLevels(p, g ? q => groundAtPlan(q, p.placement, g.survey, g.natural) : undefined)
}

/** A room or space was just made: ask its level's floor type if it hasn't one, else see whether it needs a retaining wall. */
function spaceMade(space: Space) {
  const p = plan()
  if (!p) return
  if (shouldAskFloorType(p, space.level, get().dismissed, groundedLevels(p))) {
    set({ ask: { space, more: false }, offer: null })
    // The floor type is a default said once (a slab until it's changed), not a question that
    // waits, so the open sides of a room on retaining walls are asked now, not after it.
    edgesFor(space)
    return
  }
  afterFloor(space)
}

/** Once the floor type is known: the open sides question for a room on retaining walls, else the retaining wall offer. */
function afterFloor(space: Space) {
  if (!edgesFor(space)) offerFor(space)
}

/**
 * A room just closed whose walls stand on retaining walls on some sides: ask how the ground meets
 * its other sides (slopes and fill, retaining walls, or walls where needed), once for its pad.
 * True when it asks (or there's nothing to ask because every side is on a wall).
 */
function edgesFor(space: Space): boolean {
  const p = plan()
  if (!p || !spaceOnPad(p, space)) return false
  const walls = p.walls.filter(w => w.level === space.level && w.kind === 'external')
  let seated = 0
  let total = 0
  for (const w of walls) {
    const len = wallLength(w)
    total += len
    seated += seatedShare(p, w) * len
  }
  if (seated < 0.3) return false
  const open = total - seated
  // Every side on a retaining wall: nothing is battered, so nothing to ask.
  if (open < 0.3) return true
  const pad = padId(p, space.level)
  const ew = earthworksOf(p)
  if (ew.edgesAsked?.includes(pad) || ew.edges?.[pad] !== undefined || space.keys.some(k => get().later.has(k))) return false
  set({ edges: { space, pad, seated, open }, offer: null })
  return true
}

/**
 * The open sides answered: the pad's edge choice (one undoable step), remembered as asked. Null is
 * "Slope and fill": the earthworks' usual batters.
 */
export function answerEdges(choice: EdgeChoice) {
  const e = get().edges
  if (!e) return
  set({ edges: null })
  usePlan.getState().commit(p => {
    const next = withEdge(p, e.pad, choice)
    const ew = earthworksOf(next)
    const asked = [...new Set([...(ew.edgesAsked ?? []), e.pad])]
    return { ...next, earthworks: { ...ew, edgesAsked: asked } }
  })
}

/** "Decide later": the usual slopes stay, and it isn't asked again this visit. Ground › Cut and fill changes it any time. */
export function putOffEdges() {
  const e = get().edges
  if (!e) return
  set({ edges: null, later: new Set([...get().later, ...e.space.keys]) })
}

/** The Room tool named a room. */
export function roomMade(roomId: string) {
  const p = plan()
  const r = p?.rooms.find(x => x.id === roomId)
  if (!p || !r) return
  const face = faceAround(r.at, planarFaces(p.walls.filter(w => w.level === r.level)))
  spaceMade({ level: r.level, room: r.id, keys: [r.id, ...(face ? [faceKey(face)] : [])] })
}

/** Walls were just drawn on a level: if they closed round a new space, it's a room made. */
export function wallsPlaced(before: Plan, level: string) {
  const p = plan()
  // Only where a question could follow: a level on the ground, or one built on a pad.
  if (!p || !(groundedLevels(p).has(level) || levelOnPad(p, level))) return
  const made = newEnclosures(before, p, level)
  if (!made.length) return
  // The biggest new space speaks for the rest.
  const face = made.reduce((a, b) => (b.area > a.area ? b : a))
  const room = p.rooms.find(r => r.level === level && pointInPolygon(r.at[0], r.at[1], face.pts))
  spaceMade({ level, room: room?.id, keys: [...(room ? [room.id] : []), faceKey(face)] })
}

/**
 * The floor type's answer, for a level (one undoable step). Then, when it was just asked about a
 * new room, the retaining wall question, on a slab. A level asked about earlier (or before a
 * reload) is set as it is.
 */
export function answerFloorType(type: LevelFloor, level = get().ask?.space.level) {
  const a = get().ask
  if (!level) return
  if (!a || a.space.level !== level) {
    usePlan.getState().commit(p => setLevelFloorType(p, level, type))
    return
  }
  set({ ask: null })
  // The retaining walls under the walls just placed go by the floor now it's known (piers leave the ground as it is).
  usePlan.getState().commit(p => sidesAgain(setLevelFloorType(p, a.space.level, type), a.space.level))
  if (type !== 'framed' && floorTypeInfo(type).ground === 'pad') afterFloor(a.space)
}

/** "Decide later": not asked again this visit; the floor builds as a slab until it's set, and the question list keeps it as a to-do. */
export function putOffFloorType(level = get().ask?.space.level) {
  if (!level) return
  const a = get().ask
  set({ ask: a?.space.level === level ? null : a, dismissed: new Set([...get().dismissed, level]) })
}


/** Is this space on a levelled pad (its room's own floor type, else its level's), on whichever level? */
function spaceOnPad(p: Plan, space: Space): boolean {
  const r = space.room ? p.rooms.find(x => x.id === space.room) : undefined
  if (r) return onPad(p, r)
  return levelOnPad(p, space.level)
}

/** Offer a retaining wall for a space on a slab, when one of its outside edges cuts or fills past the setting. */
export function offerFor(space: Space) {
  const p = plan()
  const { ground, settings } = get()
  if (!p || !ground || !settings.offers) return
  if (space.keys.some(k => settings.quiet.includes(k) || get().later.has(k))) return
  if (!spaceOnPad(p, space)) return
  const face = faceOf(p, space)
  if (!face) return
  const offer = retainOfferFor(p, face, space.level, ground.survey, ground.natural, settings.offerAt)
  if (!offer) return
  set({ offer: { space, offer, placement: OFFER_PLACEMENT === 'house' ? 'house' : 'gap', gap: OFFER_GAP } })
}

export const setOfferPlacement = (placement: OfferPlacement) => set(s => ({ offer: s.offer && { ...s.offer, placement } }))
export const setOfferGap = (gap: number) => set(s => ({ offer: s.offer && { ...s.offer, gap } }))

/** Place the suggested wall (one undoable step), selected so its panel shows it to change: no second Place to press. */
export function acceptOffer() {
  const o = get().offer
  if (!o) return
  set({ offer: null })
  placeKeptRetainingWall(offeredWall(o.offer, o.placement, o.gap))
}

/** "Not now": put away, and not offered again for this room this visit (it used to come straight back). */
export function dismissOffer() {
  const o = get().offer
  if (!o) return
  set({ offer: null, later: new Set([...get().later, ...o.space.keys]) })
}

/** "Don't ask for this room". */
export function quietOffer() {
  const o = get().offer
  if (!o) return
  set({ offer: null })
  setFlowSettings({ quiet: [...get().settings.quiet, ...o.space.keys] })
}

// ---------------------------------------------------------------------------
// Pick a contour

/** Start picking a contour for a level's floor (the active level when none is given). */
export function startContourPick(level = usePlan.getState().activeLevel) {
  set({ picking: { level } })
}

export const cancelContourPick = () => set({ picking: null })

/** Set the picked level's floor to a contour's RL (one undoable step), and stop picking. */
export function pickContour(rl: number) {
  const pk = get().picking
  if (!pk) return
  set({ picking: null })
  const before = usePlan.getState().plan
  usePlan.getState().commit(p => floorFromContour(p, pk.level, rl))
  // Say what moved: the whole house (the lowest level) or that level only (FL-02).
  if (before && before.levels.length > 1 && usePlan.getState().plan !== before) {
    const name = levelById(before, pk.level)?.name ?? 'The floor'
    undoToastFor(`${name}’s floor is at RL ${rl.toFixed(2)}. ${floorMoveWords(before, pk.level, true)}`)
  }
}

// A plan opened afresh (another project, an import) starts with no questions pending.
usePlan.subscribe((s, prev) => {
  if (s.fitToken !== prev.fitToken && s.plan !== prev.plan) set({ ask: null, offer: null, edges: null, picking: null, dismissed: new Set(), later: new Set() })
  // Undo can take away the space a question was about.
  const { ask, offer, edges } = get()
  if (s.plan && s.plan !== prev.plan) {
    const gone = (sp: Space) => (sp.room ? !s.plan!.rooms.some(r => r.id === sp.room) : !faceOf(s.plan!, sp))
    if (ask && (gone(ask.space) || levelFloorAnswer(s.plan, ask.space.level) !== undefined)) set({ ask: null })
    if (offer && gone(offer.space)) set({ offer: null })
    if (edges && gone(edges.space)) set({ edges: null })
  }
})
