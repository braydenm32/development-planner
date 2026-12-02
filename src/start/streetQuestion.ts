// The one question after a survey import: which side of the block faces the street. Both the
// checks and the 3D Street view need it. Where the survey shows it (a kerb, road or footpath drawn
// along a side, a driveway crossing, a battle-axe handle: src/plan/streetFromSurvey.ts) that side
// is taken, and said; where it doesn't, the plan asks, once, when the first wall is drawn or the
// Site area is first opened, and never again once answered or put off. The low side is never
// taken for the street without asking.

import { create } from 'zustand'
import type { Survey } from '../lib/survey'
import { streetBearing } from '../phone/camera'
import { sideLabel } from '../plan/keyNumbers'
import type { Placement, Plan } from '../plan/model'
import { boundaryClearances } from '../plan/placement'
import { edgeFacing, frontEdgeOf, withFrontEdge } from '../plan/streetSide'
import { STREET_CLUE_WORDS, streetFromSurvey, type StreetLine } from '../plan/streetFromSurvey'
import { usePlan } from '../plan/store'
import { projectsNow } from '../projects/session'
import { showToast } from '../safety/store'
import type { SiteFeature } from '../site/model'

interface StreetAsk {
  /** The project to ask about, until it's answered or put off. */
  project: string | null
  /** The side (its boundary index) picked on the card or the plan, before it's confirmed: none to start. */
  chosen: number | null
  /** The side the pointer is over, on the card or the plan, shown on the plan. */
  hover: number | null
  /**
   * The question is open in the plan's question list (src/flow/QuestionTray.tsx). Only then do
   * clicks on the block's sides answer it: before, they belong to the plan (C19).
   */
  answering: boolean
  /**
   * The projects still waiting on the question, kept in this browser so it's still there after a
   * reload (or another day) until it's answered or put off with "Not sure yet".
   */
  waiting: string[]
  /**
   * The projects it has been put to already (its card opened by itself, or the survey's side
   * taken), kept in this browser: it's put once, then waits in the plan's question list.
   */
  shown: string[]
  /** The project whose question the Site area's plan put (src/start/StreetAsk.tsx): it stays there, this visit, until answered or put off. */
  siteAsk: string | null
}

const KEY = 'street-ask-v1'
const SHOWN_KEY = 'street-ask-shown-v1'

function loadIds(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-50) : []
  } catch {
    return []
  }
}

function keepIds(key: string, ids: string[]): string[] {
  const kept = ids.slice(-50)
  try {
    if (kept.length) localStorage.setItem(key, JSON.stringify(kept))
    else localStorage.removeItem(key)
  } catch {
    // Kept for this visit only.
  }
  return kept
}

const keepWaiting = (ids: string[]) => keepIds(KEY, ids)

export const useStreetAsk = create<StreetAsk>(() => ({ project: null, chosen: null, hover: null, answering: false, waiting: loadIds(KEY), shown: loadIds(SHOWN_KEY), siteAsk: null }))

export const askStreetSide = (project: string | null) => {
  const was = useStreetAsk.getState().waiting
  const waiting = project ? keepWaiting([...was.filter(id => id !== project), project]) : was
  useStreetAsk.setState({ project, chosen: null, hover: null, answering: false, waiting })
}

/** The question has been put to this project (its card opened by itself, or the survey's side taken): not again. */
function markShown(project: string) {
  const was = useStreetAsk.getState().shown
  if (!was.includes(project)) useStreetAsk.setState({ shown: keepIds(SHOWN_KEY, [...was, project]) })
}
/** Answered, or put off: the question goes for the project it was asked about, and the one open. */
export const streetAsked = () => {
  const st = useStreetAsk.getState()
  const done = [st.project, projectsNow().currentId]
  const waiting = st.waiting.some(id => done.includes(id)) ? keepWaiting(st.waiting.filter(id => !done.includes(id))) : st.waiting
  useStreetAsk.setState({ project: null, chosen: null, hover: null, answering: false, waiting, siteAsk: null })
}
/** Open or close the question in the list. */
export const answerStreet = (answering: boolean) => useStreetAsk.setState({ answering, ...(answering ? {} : { hover: null }) })
/** Pick a side, on the card or by clicking it on the plan. */
export const chooseStreetEdge = (edge: number) => useStreetAsk.setState({ chosen: edge })
export const hoverStreetEdge = (edge: number | null) => {
  if (useStreetAsk.getState().hover !== edge) useStreetAsk.setState({ hover: edge })
}

/** The side of a boundary (in screen pixels) within `tol` of a point, nearest first; null when none is. */
export function edgeNear(pts: [number, number][], x: number, y: number, tol: number): number | null {
  let best: number | null = null
  let bestD = tol
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l2 = dx * dx + dy * dy
    if (l2 < 1e-9) return
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2))
    const d = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y)
    if (d < bestD) {
      bestD = d
      best = i
    }
  })
  return best
}

/** Whether the question waits on this plan: asked for the project open, and not yet answered. */
export function useStreetPending(plan: Plan | null, boundary: Survey['boundary']) {
  const project = useStreetAsk(s => s.project)
  const waiting = useStreetAsk(s => s.waiting)
  const current = projectsNow().currentId
  return !!plan && !!current && (project === current || waiting.includes(current)) && frontEdgeOf(plan, boundary) === undefined
}

/** Whether the question is open now, in the question list, so the block's sides can be clicked to answer it. */
export function useStreetAskOpen(plan: Plan | null, boundary: Survey['boundary']) {
  const answering = useStreetAsk(s => s.answering)
  return useStreetPending(plan, boundary) && answering
}

/** The block's sides as the checks name them, longest first, with the low one marked. */
export function streetChoices(survey: Pick<Survey, 'boundary' | 'origin'>, placement: Placement, fallBearing: number) {
  // boundaryClearances names every side even for a house of one tiny line, as the checks do.
  const sides = boundaryClearances([[[0, 0], [0.001, 0]]], placement, survey as Survey)
  const low = edgeFacing(survey.boundary, streetBearing(survey.boundary, fallBearing, 'auto'))
  return sides
    .map((s, i) => {
      const a = survey.boundary[i]
      const b = survey.boundary[(i + 1) % survey.boundary.length]
      return { index: i, label: sideLabel(sides, s), length: Math.hypot(b[0] - a[0], b[1] - a[1]), low: i === low }
    })
    .filter(c => c.length >= 0.5)
    .sort((x, y) => y.length - x.length)
}

/** The survey's kerbs, road edges, footpaths and driveway crossings, as lines to read the street side from. */
export function streetLines(features: Pick<SiteFeature, 'type' | 'geom' | 'edge' | 'layer' | 'label'>[]): StreetLine[] {
  return features.flatMap((f): StreetLine[] => {
    if (f.geom.kind === 'point') return []
    if (f.type === 'kerb') return [{ kind: f.edge ?? 'kerb', pts: f.geom.pts }]
    // A crossing (crossover, vehicle crossing) drawn as paving.
    if (f.type === 'paving' && /cross/i.test(`${f.layer ?? ''} ${f.label ?? ''}`)) return [{ kind: 'crossing', pts: f.geom.pts }]
    return []
  })
}

/**
 * The moment the street side is first needed (the first wall is drawn, or the Site area opened):
 * once for a project that waits on it. Where the survey shows the side, it's taken, as one undo
 * step, and said ('set'); where it doesn't, the question is to open ('ask'). Null when it isn't
 * waiting, or has been put already.
 */
export function settleStreetSide(survey: Pick<Survey, 'boundary' | 'origin'>, features: Pick<SiteFeature, 'type' | 'geom' | 'edge' | 'layer' | 'label'>[]): 'set' | 'ask' | null {
  const plan = usePlan.getState().plan
  const project = projectsNow().currentId
  const st = useStreetAsk.getState()
  if (!plan || !project || frontEdgeOf(plan, survey.boundary) !== undefined) return null
  if (!(st.project === project || st.waiting.includes(project)) || st.shown.includes(project)) return null
  markShown(project)
  const found = streetFromSurvey(survey.boundary, streetLines(features))
  if (!found) return 'ask'
  usePlan.getState().commit(p => withFrontEdge(p, found.edge))
  const after = usePlan.getState().plan
  streetAsked()
  const side = streetChoices(survey, plan.placement, 0).find(c => c.index === found.edge)?.label.toLowerCase() ?? 'that side'
  showToast({
    text: `The street is taken as the ${side}, from ${STREET_CLUE_WORDS[found.from]}. Change it any time in Site › Block.`,
    undo: () => {
      if (usePlan.getState().plan !== after) return
      usePlan.getState().undo()
      // Undone: the question waits in the plan's list again, to answer there.
      askStreetSide(project)
    },
  })
  return 'set'
}
