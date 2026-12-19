// What the checks measure (./measure.ts), kept for the last design it was worked out for and handed
// to everyone who asks: the strip, the Overview and Review › Checks read the same design, so it is
// worked out once between them. A background worker's answer for a design can be put here before
// the page asks (src/plan/earthAway.ts), so the page doesn't work it out again.

import { sweptPaths } from '../plan/swept'
import { span } from '../speed/readout'
import { measure, type MeasureInput, type Measures } from './measure'
import type { CheckTree } from './types'

type Input = Omit<MeasureInput, 'sun'>

interface Kept {
  plan: Input['plan']
  survey: Input['survey']
  terrain: Input['terrain']
  earth: Input['earth']
  trees: string
  dem: boolean
  out: Measures
}

let last: Kept | null = null

// The trees come as a new list from each asker, so they are told apart by what they say.
const said = new WeakMap<CheckTree[], string>()
function treesKey(trees: CheckTree[] | undefined): string {
  if (!trees?.length) return '[]'
  let k = said.get(trees)
  if (k === undefined) said.set(trees, (k = JSON.stringify(trees)))
  return k
}

const sameDesign = (k: Kept, i: Input) => k.plan === i.plan && k.survey === i.survey && k.terrain === i.terrain && k.earth === i.earth && k.dem === !!i.dem
const fits = (k: Kept, i: Input) => sameDesign(k, i) && k.trees === treesKey(i.trees)

/** `measure` (without the sun), kept for the last design asked about. */
export function keptMeasure(input: Input): Measures {
  if (last && fits(last, input)) return last.out
  // Only the trees have changed (one added or moved on Site › Existing features): they change nothing the
  // checks measure but the trees themselves and the paths swept past them.
  const out =
    last && sameDesign(last, input)
      ? withTrees(last.out, input)
      : span('Checks measured on the page', () => measure(input))
  last = { plan: input.plan, survey: input.survey, terrain: input.terrain, earth: input.earth, trees: treesKey(input.trees), dem: !!input.dem, out }
  return out
}

/** The measures for the same design with other trees: the same as `measure` gives with them. */
function withTrees(out: Measures, { plan, survey, trees = [] }: Input): Measures {
  return { ...out, trees, swept: sweptPaths(plan, survey.origin, survey.boundary, trees, { battleAxe: out.settings.battleAxe, implied: out.sweptImplied }) }
}

/** Measures worked out elsewhere for this design, the same as `measure` gives: the next to ask gets them. */
export function seedMeasure(input: Input, out: Measures): void {
  last = { plan: input.plan, survey: input.survey, terrain: input.terrain, earth: input.earth, trees: treesKey(input.trees), dem: !!input.dem, out }
}

/** Whether the measures for this design are already here. */
export const measureKept = (input: Input): boolean => !!last && fits(last, input)

/** For tests: forget what is kept. */
export function forgetMeasure(): void {
  last = null
}
