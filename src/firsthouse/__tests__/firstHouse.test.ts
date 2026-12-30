// The guided first house (R4): six steps in order, each on the tab its work is on, done from the
// plan where it can tell, and its place kept per project.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyPlan } from '../../plan/model'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { areaById, tabIds } from '../../nav/menu'
import { useRouter } from '../../nav/router'
import { usePlan } from '../../plan/store'
import { showNext } from '../go'
import { blankPlan, CLIP_SECONDS, clipLength, GUIDE_NEXT, GUIDE_STEPS, stepDone, stepRoute, stepSays } from '../steps'
import { closeGuide, goToStep, guideKnown, loadGuide, openGuide, useFirstHouse } from '../store'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
})

describe('the guided first house', () => {
  it('has six steps, from the block to sharing, each on a tab that exists', () => {
    expect(GUIDE_STEPS.map(s => s.id)).toEqual(['block', 'outline', 'levels', 'roof', 'check', 'share'])
    for (const s of GUIDE_STEPS) expect(tabIds(areaById(s.at.area)!), s.id).toContain(s.at.tab)
    expect(stepRoute(GUIDE_STEPS[2], { kind: 'app', area: 'site', tab: 'block', view: '3d', level: 'L1' })).toEqual({ kind: 'app', area: 'design', tab: 'ground', item: 'place', view: 'plan', level: 'L1' })
  })

  it('ends with links to what comes next, each on a tab that exists, and going there finishes it (journey-39)', () => {
    expect(GUIDE_NEXT.map(x => `${x.at.area}/${x.at.tab}`)).toEqual(['design/ground', 'design/driveway', 'design/plan', 'review/costs'])
    for (const x of GUIDE_NEXT) expect(tabIds(areaById(x.at.area)!), x.label).toContain(x.at.tab)
    vi.stubGlobal('location', { hash: '#/share/plans' })
    vi.stubGlobal('history', { state: null, pushState: () => {}, replaceState: () => {} })
    loadGuide('p-next')
    openGuide(GUIDE_STEPS.length - 1)
    showNext(GUIDE_NEXT[2])
    expect(useFirstHouse.getState()).toMatchObject({ open: false, skipped: false })
    expect(useFirstHouse.getState().seen).toContain('share')
    expect(useRouter.getState().route).toMatchObject({ area: 'design', tab: 'plan', view: 'plan' })
    expect(usePlan.getState().tool).toBe('stair')
    usePlan.getState().setTool('select')
  })

  it('knows the outline and the roof are done from the plan, the rest once seen', () => {
    const blank = emptyPlan({ e: 0, n: 0, rotation: 0, ffl: 10 })
    const house = garageFloor()
    const [, outline, levels, roof] = GUIDE_STEPS
    expect(blankPlan(blank)).toBe(true)
    expect(blankPlan(house)).toBe(false)
    expect(stepDone(outline, blank, [])).toBe(false)
    expect(stepDone(outline, house, [])).toBe(house.rooms.length > 0)
    expect(stepDone(roof, house, ['roof'])).toBe(house.roofs.length > 0)
    expect(stepDone(levels, house, [])).toBe(false)
    expect(stepDone(levels, house, ['levels'])).toBe(true)
  })

  it('keeps its place per project, and Skip stops it offering itself again', () => {
    loadGuide('p1')
    expect(guideKnown('p1')).toBe(false)
    openGuide(0)
    goToStep(2)
    expect(useFirstHouse.getState()).toMatchObject({ open: true, step: 2, seen: ['block'] })
    closeGuide(true)
    expect(guideKnown('p1')).toBe(true)
    loadGuide('p2')
    expect(useFirstHouse.getState()).toMatchObject({ step: 0, seen: [], skipped: false })
    loadGuide('p1')
    expect(useFirstHouse.getState()).toMatchObject({ open: false, step: 2, skipped: true })
    expect(useFirstHouse.getState().seen).toEqual(['block', 'levels'])
  })
})

describe('the step clips (N8)', () => {
  it('has a clip and captions for every step, and says its length', async () => {
    const fs = await import('node:fs')
    for (const s of GUIDE_STEPS) {
      expect(fs.existsSync(`public/clips/${s.id}.webm`), s.id).toBe(true)
      expect(fs.readFileSync(`public/clips/${s.id}.vtt`, 'utf8')).toMatch(/^WEBVTT/)
      expect(CLIP_SECONDS[s.id]).toBeGreaterThan(0)
    }
    expect(clipLength(36)).toBe('0:36')
    expect(clipLength(7)).toBe('0:07')
  })
})

describe('step 1 on a sketch block (SITE-11)', () => {
  const block = GUIDE_STEPS[0]
  it('says what is true there: a sketch, its size, and that the real size or the survey can come later', () => {
    expect(stepSays(block, { width: 15, depth: 30, fall: 0, street: 'S' })).toBe('This is a sketch block, 15 × 30 m. Set its real size in Site › Block, or add the survey when it comes: your drawing is kept either way.')
    expect(stepSays(block, { width: 20, depth: 40, fall: 0, street: 'S', rough: true })).toContain('its size isn’t set yet')
  })
  it('leaves a surveyed block, and the other steps, as they were', () => {
    expect(stepSays(block, undefined)).toBe(block.says)
    expect(stepSays(GUIDE_STEPS[1], { width: 15, depth: 30, fall: 0, street: 'S' })).toBe(GUIDE_STEPS[1].says)
  })
})
