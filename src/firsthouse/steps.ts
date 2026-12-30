// The guided first house (R4): six short screens that take a newcomer from the block to plans they
// can share, each on the tab where its work is done. Pure data and rules here, so the tests read
// them without drawing; ./FirstHouseGuide.tsx shows them over the canvas.

import type { AppRoute } from '../nav/route'
import { houseWalls, type Plan } from '../plan/model'
import type { Tool } from '../plan/store'
import type { SketchBlock } from '../start/sketch'

export type GuideStepId = 'block' | 'outline' | 'levels' | 'roof' | 'check' | 'share'

export interface GuideStep {
  id: GuideStepId
  title: string
  /** One or two sentences: what to do here, in everyday words. */
  says: string
  /** Where the step's work is done. */
  at: Pick<AppRoute, 'area' | 'tab' | 'view'> & { item?: string }
  /** Done from the plan itself; steps without it are done once seen. */
  done?: (plan: Plan) => boolean
}

export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: 'block',
    title: 'Your block',
    says: 'Look over the block: its shape, which way is north and how the ground falls. 3D at the top shows it in 3D; turn it with a drag. The plan asks which side faces the street once you start drawing.',
    at: { area: 'site', tab: 'block', view: 'plan' },
  },
  {
    id: 'outline',
    title: 'The outline',
    says: 'Draw the outside walls: click each corner and click the first one again to close it. Or start from a ready-made house, fit a builder’s plan to the block, or trace over a picture of a plan.',
    at: { area: 'design', tab: 'plan', view: 'plan' },
    done: plan => plan.rooms.length > 0 && houseWalls(plan.walls).length >= 3,
  },
  {
    id: 'levels',
    title: 'Levels and ground',
    says: 'Set how high the floor sits. Balance puts it where the dig and the fill are about equal; the live section under the plan shows the cut and fill.',
    at: { area: 'design', tab: 'ground', view: 'plan', item: 'place' },
  },
  {
    id: 'roof',
    title: 'The roof',
    says: 'Roof the whole house in one go, then change its type and pitch on its card.',
    at: { area: 'design', tab: 'roofs', view: 'plan' },
    done: plan => plan.roofs.length > 0,
  },
  {
    id: 'check',
    title: 'Check it',
    says: 'The house against the planning rules: what passes, what to fix and where to fix it.',
    at: { area: 'review', tab: 'checks', view: 'plan' },
  },
  {
    id: 'share',
    title: 'Share it',
    says: 'Download the plans as a PDF, or send a link or the project file to a builder or a designer.',
    at: { area: 'share', tab: 'plans', view: 'plan' },
  },
]

/**
 * What a step says for this project. On a sketch block there is no shape or fall to look over yet,
 * so step 1 says what is true there (SITE-11): its size, and that the real one or the survey can come later.
 */
export function stepSays(s: GuideStep, sketch?: SketchBlock | null): string {
  if (s.id !== 'block' || !sketch) return s.says
  const size = sketch.rough ? `a ${sketch.width} × ${sketch.depth} m sheet (its size isn’t set yet)` : `${sketch.width} × ${sketch.depth} m`
  return `This is a sketch block, ${size}. Set its real size in Site › Block, or add the survey when it comes: your drawing is kept either way.`
}

/** What comes after the guide: the parts of a design its six steps leave out. `tool` is picked up on the plan there. */
export const GUIDE_NEXT: readonly { label: string; at: GuideStep['at']; tool?: Tool }[] = [
  { label: 'The slope', at: { area: 'design', tab: 'ground', view: 'plan', item: 'levelling' } },
  { label: 'A driveway', at: { area: 'design', tab: 'driveway', view: 'plan' } },
  { label: 'A stair', at: { area: 'design', tab: 'plan', view: 'plan' }, tool: 'stair' },
  { label: 'What it costs', at: { area: 'review', tab: 'costs', view: 'plan', item: 'estimate' } },
]

/** The same words on a phone, where 3D is a button beside the plan and not in the top bar. */
export const onPhone = (says: string): string => says.replace('3D at the top shows it in 3D', 'The cube button beside the plan shows it in 3D')

/** Whether a step is done: from the plan where it can tell, else once it has been seen. */
export const stepDone = (s: GuideStep, plan: Plan | null, seen: readonly string[]): boolean => (s.done && plan ? s.done(plan) : seen.includes(s.id))

/** A plan with nothing drawn yet: where the guide offers itself by its own accord. */
export const blankPlan = (plan: Plan | null): boolean => !!plan && houseWalls(plan.walls).length === 0 && plan.rooms.length === 0

/** The route for a step, keeping the level from where you are. */
export function stepRoute(s: Pick<GuideStep, 'at'>, from: AppRoute | null): AppRoute {
  const r: AppRoute = { kind: 'app', area: s.at.area, tab: s.at.tab, view: s.at.view }
  if (s.at.item) r.item = s.at.item
  if (from?.level) r.level = from.level
  return r
}

/** Each step's clip length, in seconds, as the button says it. */
export const CLIP_SECONDS: Record<GuideStepId, number> = { block: 36, outline: 26, levels: 10, roof: 20, check: 13, share: 7 }

export const clipLength = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
