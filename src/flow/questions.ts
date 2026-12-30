// The questions the plan has for you, as one list of data (C19): which side faces the street, how
// a floor is built, a retaining wall where a slab room cuts deep, the next step (name the rooms…),
// and facts the checks need. They used to pop up over the plan while you drew and take the clicks
// meant for it; now they wait in a list beside it, one answered at a time, and nothing opens by
// itself. Any panel can show the same list (the inspector's foot, a later to-do list): it's
// worked out here from the plan and the flow's state, with nothing drawn.

import { create } from 'zustand'
import { nextHint, TIPS, type HintId, type HintPrefs } from '../guide/hints'
import { isLowestLevel, levelFloorAnswer } from '../plan/floorTypes'
import { planarFaces } from '../plan/geometry'
import { sortedLevels, type Plan } from '../plan/model'
import { stairMissing } from '../plan/stairs'
import type { EdgesAsk, OfferState } from './store'

export type QuestionKind = 'street' | 'floor-type' | 'room-names' | 'retain-offer' | 'edges' | 'next-step' | 'facts'

export interface Question {
  /** Unique in the list, and the same from one moment to the next. */
  id: string
  kind: QuestionKind
  /** What's asked, short: "Which side faces the street?". */
  title: string
  /** A line under it. */
  detail?: string
  /** The level it's about: a floor type's, or the one a stair starts on. */
  level?: string
  /** The next-step tip it is. */
  hint?: HintId
  /** Just asked, by something you did: the list says so, without opening. */
  fresh?: boolean
}

export interface QuestionInput {
  plan: Plan
  /** The level being drawn on. */
  level: string
  /** The street side is still to answer for this project. */
  street: boolean
  /** The flow's floor type question (just asked), and levels whose question was put off. */
  ask: { level: string } | null
  dismissed: ReadonlySet<string>
  /** The levels that sit on the ground (see onGroundLevels): each is asked its floor type. Without it, the lowest alone. */
  onGround?: ReadonlySet<string>
  offer: OfferState | null
  /** A room on retaining walls, asking how the ground meets its other sides. */
  edges?: EdgesAsk | null
  hints: HintPrefs
  /** Facts the checks can't work out from the plan (Review › Checks' "Add a fact"). */
  facts: number
}

/** Every open question, most pressing first. */
export function questionsFor(q: QuestionInput): Question[] {
  const out: Question[] = []
  const { plan } = q
  // A question that waits: the survey doesn't show the street, and the low side is often the wrong
  // side to take (the blocks it was tried on had the street on another side).
  if (q.street)
    out.push({
      id: 'street',
      kind: 'street',
      title: 'Which side is the street?',
      detail: 'The survey doesn’t show it. The checks measure the front setback from it.',
    })
  // Floor types: every ground level with walls round a space and no type yet, whether or not
  // it was put off: "Floor type not chosen" stays until it is, through a reload too.
  for (const l of sortedLevels(plan)) {
    // A split level near the ground is asked too (the flow's own question), and stays once put off.
    const grounded = isLowestLevel(plan, l.id) || q.ask?.level === l.id || q.dismissed.has(l.id) || !!q.onGround?.has(l.id)
    if (!grounded || levelFloorAnswer(plan, l.id) !== undefined) continue
    const walls = plan.walls.filter(w => w.level === l.id && w.kind !== 'retaining')
    const enclosed = planarFaces(walls).some(f => f.area > 0) || plan.rooms.some(r => r.level === l.id)
    if (!enclosed) continue
    // A default, said once, not a question that waits (R5): the floor builds as a slab (a framed
    // floor above the lowest level) until it's changed, and the list offers the change.
    out.push({
      id: `floor-type:${l.id}`,
      kind: 'floor-type',
      level: l.id,
      title: `${l.name}: ${isLowestLevel(plan, l.id) ? 'slab on ground' : 'framed floor'} for now`,
      detail: 'Assumed until you choose. Piers or a suspended floor change the earthworks.',
    })
  }
  if (q.edges) {
    const room = q.edges.space.room ? plan.rooms.find(r => r.id === q.edges!.space.room) : undefined
    out.push({
      id: `edges:${q.edges.pad}`,
      kind: 'edges',
      title: `${room ? room.name : 'The room'}: slope and fill its open sides?`,
      detail: `${q.edges.seated.toFixed(1)} m of its walls stand on retaining walls; ${q.edges.open.toFixed(1)} m don’t.`,
      fresh: true,
    })
  }
  if (q.offer) {
    const room = q.offer.space.room ? plan.rooms.find(r => r.id === q.offer!.space.room) : undefined
    const o = q.offer.offer
    out.push({
      id: `retain-offer:${q.offer.space.keys.join(',')}`,
      kind: 'retain-offer',
      title: `A retaining wall on the ${o.facing} side?`,
      detail: `${room ? `${room.name}’s floor` : 'The floor'} is ${o.depth.toFixed(2)} m ${o.kind === 'cut' ? 'below' : 'above'} the ground there.`,
      fresh: true,
    })
  }
  // The next step's tip, once there are walls: an empty floor keeps its own tip on the plan.
  let hint = nextHint(plan, q.level, q.hints)
  // Rooms already have names (Room 1, Room 2…): said once as a default, with the way to change
  // them, rather than a tip that nags to name them (U3). The next tip after it still shows.
  if (hint === 'rooms') {
    out.push({ id: 'room-names', kind: 'room-names', title: 'Rooms are called Room 1, Room 2… for now', detail: 'Rename one any time: double-click it and type.' })
    hint = nextHint(plan, q.level, { ...q.hints, hidden: [...q.hints.hidden, 'rooms'] })
  }
  const stair = hint === 'stair' ? stairMissing(plan) : null
  if (stair)
    out.push({ id: 'next:stair', kind: 'next-step', hint: 'stair', level: stair.from.id, title: `Add a stair to ${stair.to.name}`, detail: `No stair joins it to ${stair.from.name} yet.` })
  else if (hint && hint !== 'walls') out.push({ id: `next:${hint}`, kind: 'next-step', hint, title: TIPS[hint].title, detail: TIPS[hint].desk })
  if (q.facts > 0) out.push({ id: 'facts', kind: 'facts', title: `${q.facts} fact${q.facts > 1 ? 's' : ''} the checks need`, detail: 'Things the plan can’t say, such as the zone or the street’s kerb level.' })
  return out
}

/** What has a default the app states in one line with a Change link (R5): it never waits for an answer. */
const DEFAULT_KINDS = new Set<QuestionKind>(['floor-type', 'room-names'])
export const isDefault = (q: Pick<Question, 'kind'>) => DEFAULT_KINDS.has(q.kind)

/** How many of them want an answer (a tip is only a suggestion, and a default is already answered). */
export const waiting = (qs: Question[]) => qs.filter(x => x.kind !== 'next-step' && !isDefault(x)).length

// ---------------------------------------------------------------------------
// What the list knows from outside the plan: the checks' facts, which the shell works out; and a
// question another list (Check everything, src/steps) asked it to open, to answer.

interface QuestionContext {
  facts: number
  /** Open the list at this question; bumped each time it's asked. */
  asked: { id: string; n: number } | null
  /** How much of the plan's foot the open list covers on a phone (px), so the block fits above it; 0 elsewhere. */
  covers: number
}

export const useQuestionContext = create<QuestionContext>(() => ({ facts: 0, asked: null, covers: 0 }))

/** The open list's height on a phone, or 0 when it folds away. */
export function setQuestionsCover(covers: number) {
  if (useQuestionContext.getState().covers !== covers) useQuestionContext.setState({ covers })
}

/** Open the question list at a question, to answer it (once the plan shows the list). */
export const askQuestion = (id: string) => useQuestionContext.setState(s => ({ asked: { id, n: (s.asked?.n ?? 0) + 1 } }))

/** The list has opened at the question asked. */
export const questionOpened = () => useQuestionContext.setState({ asked: null })

export function setQuestionFacts(facts: number) {
  if (useQuestionContext.getState().facts !== facts) useQuestionContext.setState({ facts })
}

/** The questions answered in the list's place, with their own card. */
const ANSWERED_HERE = new Set<Question['kind']>(['street', 'floor-type', 'retain-offer', 'edges'])

/**
 * Where the list opens. On a phone with one question waiting that is answered here, straight at
 * its choices: the list of one, with an Answer button to tap, only stood between (PH-15).
 */
export function openAt(qs: Pick<Question, 'id' | 'kind'>[], phone: boolean): string | null {
  return phone && qs.length === 1 && ANSWERED_HERE.has(qs[0].kind) ? qs[0].id : null
}

/** Whether a phone in View can answer what waits without switching to Edit: only the street question does. */
export const staysInView = (qs: Pick<Question, 'kind'>[]) => qs.length > 0 && qs.every(q => q.kind === 'street')

/**
 * How high the questions' pill keeps above the plan's hint: the tallest the hint has been since
 * `tallest` was made (one per tool). The hint shrinks while the pointer is on the plan and grows
 * when it leaves; a pill that followed it moved from under a pointer on its way to it. Returns the
 * height to keep, or null while that hasn't changed.
 */
export function tallestSoFar(): (h: number) => number | null {
  let most = 0
  return h => {
    if (h <= most) return null
    most = h
    return h
  }
}
