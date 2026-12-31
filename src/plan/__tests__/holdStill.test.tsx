// The plan holds still (src/plan/holdStill.ts): a card opening, a level switch, a delete and the
// first walls leave every point of the plan under the same pixel; only a fit asked for moves it.
// Synthetic blocks only: the tilted-plane test block and the test garage.

import 'fake-indexeddb/auto'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { planeSurvey } from '../../lib/__tests__/fixtures'
import { parseDxf } from '../../lib/dxf'
import type { SavedProject } from '../../lib/storage'
import { analyzeLayers, guessRoles } from '../../lib/survey'
import { readSite } from '../../safety/files'
import { worldToScreen } from '../../phone/gestures'
import { allInView, keepOnPage } from '../holdStill'
import { rectangleWalls } from '../autoRooms'
import { garageFloor } from './fixtures'
import type { Plan } from '../model'
import type { Insets } from '../../components/canvasFrame'

class DeviceStorage {
  m = new Map<string, string>()
  getItem(k: string) {
    return this.m.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.m.set(k, v)
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null
  }
  get length() {
    return this.m.size
  }
  clear() {
    this.m.clear()
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new DeviceStorage())
  // Where things are drawn is read off the plan's SVG.
  localStorage.setItem('plan-canvas', 'off')
})
afterEach(() => vi.unstubAllGlobals())

describe('the canvas changing size', () => {
  const v = { cx: 4, cy: 7, k: 30 }
  const pts: [number, number][] = [
    [0, 0],
    [12.5, -3],
    [-6, 20],
  ]
  const page = (view: typeof v, rho: number, box: { l: number; t: number; w: number; h: number }) => pts.map(p => worldToScreen(view, rho, box, p)).map(([x, y]) => [x + box.l, y + box.t])

  it('leaves every point of the plan under the same pixel of the page', () => {
    for (const rho of [0, 0.7, -2.1]) {
      const from = { l: 0, t: 56, w: 1440, h: 844 }
      // A panel opens beside it on the left, and the live section takes its foot.
      for (const to of [
        { l: 380, t: 56, w: 1060, h: 844 },
        { l: 0, t: 56, w: 1100, h: 600 },
        { l: 0, t: 100, w: 1440, h: 800 },
      ]) {
        const kept = keepOnPage(v, rho, from, to)
        expect(kept.k).toBe(v.k)
        const a = page(v, rho, from)
        const b = page(kept, rho, to)
        for (let i = 0; i < a.length; i++) {
          expect(b[i][0]).toBeCloseTo(a[i][0], 6)
          expect(b[i][1]).toBeCloseTo(a[i][1], 6)
        }
      }
    }
  })

  it('is the same view when nothing changed', () => {
    const box = { l: 10, t: 20, w: 800, h: 600 }
    expect(keepOnPage(v, 0, box, { ...box })).toBe(v)
  })
})

describe('a jump to something', () => {
  const v = { cx: 0, cy: 0, k: 20 }
  const size = { w: 1000, h: 800 }
  const card: Insets = { l: 0, r: 360, t: 0, b: 0 }
  it('moves the plan only when the thing is out of sight, or under a card', () => {
    // The middle of the canvas, in sight.
    expect(allInView(v, 0, size, card, [[0, 0]])).toBe(true)
    // Off the right edge.
    expect(allInView(v, 0, size, card, [[40, 0]])).toBe(false)
    // In the canvas but under the card on its right (x 600 to 1000 px is 5 to 25 m).
    expect(allInView(v, 0, size, null, [[15, 0]])).toBe(true)
    expect(allInView(v, 0, size, card, [[15, 0]])).toBe(false)
    expect(allInView(v, 0, size, card, [])).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// The plan itself, drawn with a view the person left it at.

const survey = (): SavedProject => {
  const dxfText = planeSurvey()
  return { fileName: 'plane.dxf', dxfText, roles: guessRoles(analyzeLayers(parseDxf(dxfText))) }
}

const twoFloors = (): Plan => {
  const p = garageFloor()
  return { ...p, levels: [...p.levels, { id: 'level_first', name: 'First floor', elevation: 2.9, height: 2.7 }] }
}

/** Where the block's first corner is drawn on the plan (px), read off its boundary line. */
const corner = (html: string): [number, number] => {
  const m = /class="site-boundary" d="M\s*([-\d.]+)[ ,]+([-\d.]+)/.exec(html)
  if (!m) throw new Error('no boundary drawn')
  return [Number(m[1]), Number(m[2])]
}

async function app() {
  vi.resetModules()
  const session = await import('../../projects/session')
  const memory = await import('../viewMemory')
  const { usePlan } = await import('../store')
  const { PlanEditor } = await import('../../components/PlanEditor')
  const { CanvasFrame } = await import('../../components/canvasFrame')
  await session.ensureProjects()
  const site = readSite(survey())
  const draw = (viewKey: string, frame: { insets: Insets; toolCard?: boolean } = { insets: { l: 60, r: 0, t: 56, b: 0 } }) => {
    Object.assign(usePlan.getInitialState(), usePlan.getState())
    return renderToStaticMarkup(
      <CanvasFrame.Provider value={frame}>
        <PlanEditor survey={site.survey} terrain={site.terrain} up="house" onUpChange={() => {}} showGround={false} onShowGroundChange={() => {}} earth={null} viewKey={viewKey} />
      </CanvasFrame.Provider>,
    )
  }
  return { session, memory, usePlan, draw, st: () => usePlan.getState() }
}

describe('the plan holds still', () => {
  it('as a card opens beside it, a level is switched, a door is deleted, and undone', async () => {
    const a = await app()
    const { id } = await a.session.projectActions.create({ survey: survey(), plan: twoFloors() })
    // Where the person left it (a pan or the wheel settles here).
    a.memory.savePlanView(id, { cx: 3.2, cy: 6.4, k: 41.5 })
    const at = corner(a.draw(id))

    // A selection's card opens over the right of the plan, and a tool's card.
    a.st().select({ type: 'room', id: 'r2' })
    expect(corner(a.draw(id, { insets: { l: 60, r: 380, t: 56, b: 0 } }))).toEqual(at)
    expect(corner(a.draw(id, { insets: { l: 400, r: 0, t: 56, b: 0 }, toolCard: true }))).toEqual(at)
    a.st().select(null)

    // Another level: the same view.
    a.st().setActiveLevel('level_first')
    expect(corner(a.draw(id))).toEqual(at)
    a.st().setActiveLevel('level_ground')

    // A door deleted, then undone and redone.
    a.st().commit(p => ({ ...p, openings: p.openings.filter(o => o.id !== 'entry') }))
    expect(corner(a.draw(id))).toEqual(at)
    a.st().undo()
    expect(corner(a.draw(id))).toEqual(at)
    a.st().redo()
    expect(corner(a.draw(id))).toEqual(at)
  })

  it('as the first walls close round a space, without asking for a fit', async () => {
    const a = await app()
    const empty: Plan = { ...garageFloor(), walls: [], openings: [], rooms: [], areas: [] }
    const { id } = await a.session.projectActions.create({ survey: survey(), plan: empty })
    a.memory.savePlanView(id, { cx: 0, cy: 0, k: 12 })
    const at = corner(a.draw(id))
    const token = a.st().fitToken
    a.st().commit(p => rectangleWalls(p, 'level_ground', [0, 0], [10, 8], { kind: 'external', thickness: 0.27 }))
    expect(a.st().plan!.walls.length).toBe(4)
    expect(a.st().fitToken).toBe(token)
    expect(corner(a.draw(id))).toEqual(at)
  })

  it('moves only for a fit asked for', async () => {
    const a = await app()
    const { id } = await a.session.projectActions.create({ survey: survey(), plan: twoFloors() })
    a.memory.savePlanView(id, { cx: 30, cy: -20, k: 41.5 })
    const at = corner(a.draw(id))
    a.st().requestFit('block')
    expect(corner(a.draw(id))).not.toEqual(at)
  })
})
