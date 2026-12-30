// The line that heads Best spot's list: what the place the house is in now scores, so nobody is
// sent somewhere worse than where they are. The search goes on standing after the house moves, so
// the line follows it: onto one of the spots listed, or off to somewhere the search didn't score.

import type { Placement } from '../plan/model'
import type { SpotScore } from './score'
import { beats } from './search'

export interface HereLine {
  /** "Where it is now", or "Where it was when you searched". */
  label: string
  score: number
  /** What follows the score: that it doesn't count, which spot it is, or that nothing beats it. */
  note: string | null
}

const same = (a: Placement, b: Placement) => Math.abs(a.e - b.e) < 1e-6 && Math.abs(a.n - b.n) < 1e-6 && Math.abs(a.rotation - b.rotation) < 1e-6 && Math.abs(a.ffl - b.ffl) < 1e-6

const MISFIT = { outside: 'part of the house is outside the lot, so it doesn’t count', setback: 'it stands inside a setback, so it doesn’t count' }

/** `flipped`: the spot is for the mirror image of the house as it is now (Fit a builder's plan). */
export function hereLine(here: { spot: SpotScore; flipped?: boolean }, spots: { spot: SpotScore; name: string; flipped?: boolean }[], now: Placement): HereLine {
  const at = !here.flipped && same(here.spot.placement, now)
  const on = at ? undefined : spots.find(s => !s.flipped && same(s.spot.placement, now))
  if (on) return { label: 'Where it is now', score: Math.round(on.spot.total), note: on.name }
  const label = at ? 'Where it is now' : 'Where it was when you searched'
  const note = here.spot.misfit
    ? MISFIT[here.spot.misfit]
    : spots.some(s => beats(s.spot, here.spot))
      ? null
      : `nowhere tried beats ${at ? 'where it is now' : 'it'}`
  return { label, score: Math.round(here.spot.total), note }
}
