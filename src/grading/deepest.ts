// The deepest cut and fill (NU-13), from the ground itself, not only the grid's nodes. The grid
// reads the finished ground at its nodes, so where a retaining wall stops the levelled ground dead
// the step falls between two nodes and the deepest cut read there is short of the wall that holds
// it. So the cut and fill are also read beside each wall, on both its faces, as its panel reads
// them (natural against finished ground at the same points), and the deepest of all is kept: a
// cut is never shallower than the wall that holds it back.

import type { Survey } from '../lib/survey'
import { retainingProfiles, retainingProfile } from '../plan/retaining'
import type { Plan } from '../plan/model'
import type { Earth } from '../plan/useEarthworks'
import { impliedWalls } from './implied'

/** The deepest cut and fill (m): the grid's, or deeper where a wall stands. */
export function deepestCutFill(plan: Plan, survey: Pick<Survey, 'origin' | 'boundary'>, earth: Earth): { cut: number; fill: number } {
  const r = earth.result
  let cut = r.maxCut
  let fill = r.maxFill
  const natural = earth.prep.natural
  for (const fin of retainingProfiles(plan, survey.origin, r.grid)) {
    const nat = retainingProfile(fin.wall, plan, survey.origin, natural)
    fin.samples.forEach((f, i) => {
      const n = nat.samples[i]
      if (!n) return
      for (const side of ['left', 'right'] as const) {
        cut = Math.max(cut, n[side] - f[side])
        fill = Math.max(fill, f[side] - n[side])
      }
    })
  }
  // The walls the edges make: a cut one holds back its own depth of cut, a fill one its fill.
  for (const w of impliedWalls(survey, earth)) {
    if (w.step) continue
    if (w.kind === 'cut') cut = Math.max(cut, w.height)
    else fill = Math.max(fill, w.height)
  }
  return { cut, fill }
}
