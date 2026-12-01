// What the plan and the Stair tool say: the flags on the plan for a stair drawn twice or one that
// can't be walked, and the Stair tool's panel on a level with nothing above it. The made-up split
// level (fixtures) and the tilted-plane test block.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PlanEditor } from '../../components/PlanEditor'
import { StairOptions } from '../../components/PlanSections'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { parseDxf } from '../../lib/dxf'
import { analyzeLayers, guessRoles } from '../../lib/survey'
import { readSite } from '../../safety/files'
import type { Plan } from '../model'
import { usePlan } from '../store'
import { splitLevels } from './fixtures'

const site = () => {
  const dxfText = planeSurvey()
  return readSite({ fileName: 'plane.dxf', dxfText, roles: guessRoles(analyzeLayers(parseDxf(dxfText))) })
}

function onLevel(plan: Plan, level: string) {
  usePlan.getState().load(plan)
  usePlan.getState().setActiveLevel(level)
  // A static render reads the store's server snapshot, its initial state: put the plan there.
  Object.assign(usePlan.getInitialState(), usePlan.getState())
}

function draw(plan: Plan, level: string): string {
  onLevel(plan, level)
  const { survey, terrain } = site()
  return renderToStaticMarkup(
    <PlanEditor survey={survey} terrain={terrain} up="house" onUpChange={() => {}} showGround={false} onShowGroundChange={() => {}} earth={null} viewKey={null} />,
  )
}

describe('flags on the plan', () => {
  it('marks a stair drawn twice, and one whose top is blocked', () => {
    const p = splitLevels()
    const html = draw({ ...p, stairs: [...p.stairs, { ...p.stairs[0], id: 'stair_copy' }] }, 'level_low')
    expect(html).toContain('Drawn twice')
    // The fixture's stair stops short of the wall between the wings: nobody can step off its top.
    expect(html).toContain('Can’t be walked')
  })

  it('has none for a stair drawn once with a way off its top', () => {
    const p = splitLevels()
    const walls = p.walls.filter(w => w.a[1] === 6 && w.b[1] === 6)
    const openings = walls.map(w => ({ id: `o_${w.id}`, wall: w.id, kind: 'opening' as const, offset: Math.abs(6 - w.a[0]), width: 1.2, height: 2.1, sill: 0, flipHinge: false, flipSwing: false }))
    const html = draw({ ...p, openings }, 'level_low')
    expect(html).not.toContain('drawing-flag')
  })
})

describe('the Stair tool’s panel', () => {
  it('says when nothing is above the level, and offers the levels a stair can start from', () => {
    onLevel(splitLevels(), 'level_top')
    const html = renderToStaticMarkup(<StairOptions />)
    expect(html).toContain('Nothing is above Top level, so a stair drawn here has no floor to go up to.')
    expect(html).toContain('From Lower level up to Middle level')
    expect(html).toContain('From Middle level up to Top level')
  })

  it('says nothing of the kind on a level with one above', () => {
    onLevel(splitLevels(), 'level_low')
    expect(renderToStaticMarkup(<StairOptions />)).not.toContain('Nothing is above')
  })
})
