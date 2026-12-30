// "Use 1.00 m" on a retaining wall's height note (ground-12): asked for more than the house pad
// lets it hold, the example's wall by Entry keeps the extra level behind it and its fill; using the
// height it comes to puts both back.

import { expect, it } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { buildTerrain } from '../../lib/terrain'
import { readSite } from '../../safety/files'
import { normalizePlan, type Plan } from '../model'
import { heightNote, heldByPad, levelsForHeight, retainingProfile } from '../retaining'
import { earthFrom, earthInputs } from '../useEarthworks'

const file = JSON.parse(exampleProjectText())
const { survey } = readSite(file.survey)
const natural = buildTerrain(survey).grid
const base: Plan = normalizePlan(file.plan)

function look(plan: Plan, id: string) {
  const { result } = earthFrom(natural, survey.boundary, earthInputs(plan, survey))
  const wall = plan.walls.find(w => w.id === id)!
  return { wall, cut: result.cut, fill: result.fill, prof: retainingProfile(wall, plan, survey.origin, result.grid), nat: retainingProfile(wall, plan, survey.origin, natural) }
}
const ask = (plan: Plan, id: string, h: number): Plan => ({ ...plan, walls: plan.walls.map(w => (w.id === id ? { ...w, retain: levelsForHeight(w.retain!, plan, look(plan, id).prof, h) } : w)) })

it('puts the fill back when the height the pad allows is used', () => {
  const before = look(base, 'step_wall')
  const high = ask(base, 'step_wall', 1.6)
  const at = look(high, 'step_wall')
  expect(at.fill).toBeGreaterThan(before.fill + 5)
  expect(heightNote(at.wall.retain, at.prof, high, at.nat)).toBe('You asked for 1.60 m. Most the ground allows here is 1.00 m: the house pad meets the wall there.')
  const use = heldByPad(at.wall.retain, at.prof, high, at.nat)
  expect(use).toBe(1)
  const after = look(ask(high, 'step_wall', use!), 'step_wall')
  expect(after.fill).toBeCloseTo(before.fill, 6)
  expect(after.cut).toBeCloseTo(before.cut, 6)
  expect(heightNote(after.wall.retain, after.prof, base, after.nat)).toBeNull()
})

it('offers nothing for a wall out in the yard, whose ends the earth spills round', () => {
  const yard: Plan = { ...base, walls: [...base.walls, { id: 'y', level: 'level_ground', a: [9, 17.5], b: [9, 21.5], thickness: 0.2, kind: 'retaining', retain: { high: 'left', highBench: 2, slopes: true } }] }
  const p = ask(yard, 'y', 1.6)
  const at = look(p, 'y')
  expect(heightNote(at.wall.retain, at.prof, p, at.nat)).toContain("spills round the wall's ends")
  expect(heldByPad(at.wall.retain, at.prof, p, at.nat)).toBeNull()
})
