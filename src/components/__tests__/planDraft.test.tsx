// What is being drawn on the plan, mounted as the app mounts it: a run of walls left half drawn
// is gone for good once the tool is put down (journey-02), and Undo part way through a run takes
// the run's corner with its wall (draw-04). Made-up block and house only.

import { act, type ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages, FakeNode } from '../../__tests__/fakePage'
import { house, loadBlock } from '../../phone/__tests__/block'
import { usePlan } from '../../plan/store'
import { loadParts } from '../../shell/lazily'
import { undoTarget } from '../../shell/undoTarget'
import { PlanEditor } from '../PlanEditor'

const { survey, terrain } = loadBlock()

/** What the plan reads of its canvas and the page, besides what the fake page keeps: an 800 × 600 canvas. */
function canvasPage() {
  Object.defineProperty(FakeNode.prototype, 'parentElement', {
    configurable: true,
    get(this: FakeNode) {
      return this.parentNode
    },
  })
  Object.assign(FakeNode.prototype, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }),
    clientWidth: 800,
    clientHeight: 600,
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    getAttribute(this: FakeNode, k: string) {
      return this.attributes[k] ?? null
    },
    addEventListener() {},
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      seen: () => void
      constructor(seen: () => void) {
        this.seen = seen
      }
      observe() {
        this.seen()
      }
      disconnect() {}
    },
  )
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('addEventListener', () => {})
  vi.stubGlobal('removeEventListener', () => {})
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
}

/** The plan editor on the test house, and a click on its canvas (`svg.plan-svg`). */
async function mount() {
  const page = fakePage()
  const doc = page.box.ownerDocument as unknown as Record<string, (...a: string[]) => FakeNode>
  for (const make of ['createElement', 'createElementNS']) {
    const was = doc[make]
    doc[make] = (...a: string[]) =>
      Object.assign(was(...a), { style: { setProperty() {}, removeProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } })
  }
  const ui: ReactNode = <PlanEditor survey={survey} terrain={terrain} up="house" onUpChange={() => {}} showGround={false} onShowGroundChange={() => {}} earth={null} />
  page.render(ui)
  await act(async () => {})
  const svg = page.box.all().find(n => n.nodeName === 'svg' && /\bplan-svg\b/.test(n.attributes.class ?? ''))!
  type Handlers = Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerLeave', (e: object) => void>
  const on = (): Handlers => {
    const key = Object.keys(svg).find(k => k.startsWith('__reactProps$'))!
    return (svg as unknown as Record<string, Handlers>)[key]
  }
  let t = 1000
  const pointer = (x: number, y: number) => ({
    clientX: x,
    clientY: y,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: 1,
    shiftKey: false,
    // Snapping off: the corners go exactly where they are clicked.
    altKey: true,
    ctrlKey: false,
    metaKey: false,
    timeStamp: (t += 1000),
    preventDefault() {},
    stopPropagation() {},
  })
  /** A click: the pointer comes to the spot, presses and lets go. */
  const click = (x: number, y: number) => {
    act(() => on().onPointerMove({ ...pointer(x, y), buttons: 0 }))
    act(() => on().onPointerDown(pointer(x, y)))
    act(() => on().onPointerUp(pointer(x, y)))
  }
  /** The corners of the run being drawn, as the line through them on the top sheet (none until there are two). */
  const run = () => page.box.all().filter(n => n.nodeName === 'path' && n.attributes.class === 'chain').length
  /** The pointer leaves the plan, as onto the tool card. */
  const leave = () => act(() => on().onPointerLeave({}))
  const point = (x: number, y: number) => act(() => on().onPointerMove({ ...pointer(x, y), buttons: 0 }))
  return { page, click, run, leave, point }
}

const walls = () => usePlan.getState().plan!.walls
const tool = (t: 'select' | 'wall' | 'retaining' | 'area' | 'stair') => act(() => usePlan.getState().setTool(t))

// Open ground left of the house (the house is fitted in the middle of the 800 × 600 canvas).
const A: [number, number] = [20, 60]
const B: [number, number] = [90, 60]
const C: [number, number] = [90, 160]
const D: [number, number] = [20, 160]
const E: [number, number] = [50, 260]

describe('a run of walls left half drawn (journey-02)', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    canvasPage()
    usePlan.getState().load(house())
    usePlan.getState().select(null)
  })

  it('is gone once the tool is put down: picking the tool again starts afresh', async () => {
    const { click } = await mount()
    const had = walls().length
    tool('wall')
    click(...A)
    tool('select')
    tool('wall')
    // The first click of a new run: a corner, and no wall from the corner left behind.
    click(...C)
    expect(walls().length).toBe(had)
    click(...D)
    expect(walls().length).toBe(had + 1)
  })

  it('is gone when the level changes and comes back', async () => {
    const { click } = await mount()
    const had = walls().length
    const level = usePlan.getState().activeLevel
    tool('wall')
    click(...A)
    act(() => usePlan.setState({ activeLevel: 'somewhere-else' }))
    act(() => usePlan.setState({ activeLevel: level }))
    click(...C)
    expect(walls().length).toBe(had)
  })
})

describe('Undo part way through a run of walls (draw-04)', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    canvasPage()
    usePlan.getState().load(house())
    usePlan.getState().select(null)
  })

  for (const which of ['wall', 'retaining'] as const) {
    it(`takes the ${which} run's last corner with its wall, so the next one joins on`, async () => {
      const { click } = await mount()
      const had = walls().length
      tool(which)
      click(...A)
      click(...B)
      click(...C)
      click(...D)
      expect(walls().length).toBe(had + 3)
      const second = walls().at(-2)!
      act(() => usePlan.getState().undo())
      expect(walls().length).toBe(had + 2)
      click(...E)
      const made = walls().at(-1)!
      expect(walls().length).toBe(had + 3)
      // From the corner the run now ends at (C), not from the corner Undo took away (D).
      expect(made.a[0]).toBeCloseTo(second.b[0], 6)
      expect(made.a[1]).toBeCloseTo(second.b[1], 6)
    })
  }

  it('brings the corner back with its wall on Redo', async () => {
    const { click } = await mount()
    const had = walls().length
    tool('wall')
    click(...A)
    click(...B)
    click(...C)
    const toC = walls().at(-1)!
    act(() => usePlan.getState().undo())
    act(() => usePlan.getState().redo())
    click(...D)
    expect(walls().length).toBe(had + 3)
    expect(walls().at(-1)!.a).toEqual(toC.b)
  })

  it('leaves the first corner when every wall of the run is undone; one more Undo takes it, and only then the plan is touched (journey-03)', async () => {
    const { click, run } = await mount()
    const had = walls().length
    tool('wall')
    click(...A)
    click(...B)
    click(...C)
    expect(run()).toBe(1)
    act(() => undoTarget('undo').undo())
    act(() => undoTarget('undo').undo())
    expect(walls().length).toBe(had)
    expect(run()).toBe(0)
    expect(undoTarget('undo').label).toBe('last corner')
    act(() => undoTarget('undo').undo())
    expect(walls().length).toBe(had)
    // Nothing is being drawn now: the next click is a first corner, and draws no wall.
    click(...E)
    expect(walls().length).toBe(had)
    click(...D)
    expect(walls().length).toBe(had + 1)
  })

  it('leaves a run that was finished alone: Undo afterwards does not start it again', async () => {
    const { click, run } = await mount()
    const had = walls().length
    tool('wall')
    click(...A)
    click(...B)
    click(...C)
    // Putting the tool down finishes the run, as Esc or a double-click does.
    tool('select')
    tool('wall')
    act(() => usePlan.getState().undo())
    expect(walls().length).toBe(had + 1)
    expect(run()).toBe(0)
    click(...E)
    expect(walls().length).toBe(had + 1)
  })
})

describe('Undo while an outline or a first corner is down (journey-03)', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    canvasPage()
    usePlan.getState().load(house())
    usePlan.getState().select(null)
  })

  it('takes the outline’s last corner, then the one before, and only then the last finished thing', async () => {
    const { click } = await mount()
    // Something finished first: a retaining wall.
    tool('retaining')
    click(...A)
    click(...B)
    const had = walls().length
    tool('area')
    click(...C)
    click(...D)
    expect(undoTarget('undo')).toMatchObject({ kind: 'corner', label: 'last corner' })
    act(() => undoTarget('undo').undo())
    act(() => undoTarget('undo').undo())
    expect(walls().length).toBe(had)
    expect(undoTarget('undo').kind).toBe('plan')
    act(() => undoTarget('undo').undo())
    expect(walls().length).toBe(had - 1)
  })

  it('takes a wall’s first corner and a stair’s start, leaving the plan alone', async () => {
    const { click } = await mount()
    const was = usePlan.getState().plan
    tool('wall')
    click(...A)
    act(() => undoTarget('undo').undo())
    expect(undoTarget('undo').kind).not.toBe('corner')
    tool('stair')
    click(...B)
    expect(undoTarget('undo').label).toBe('start of the stair')
    act(() => undoTarget('undo').undo())
    expect(undoTarget('undo').kind).not.toBe('corner')
    expect(usePlan.getState().plan).toBe(was)
  })

  it('has nothing to take once the tool is put down', async () => {
    const { click } = await mount()
    tool('area')
    click(...C)
    tool('select')
    expect(undoTarget('undo').kind).not.toBe('corner')
  })
})

describe('a double-click that finishes what is drawn (draw-09, draw-15)', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    canvasPage()
    usePlan.getState().load(house())
    usePlan.getState().select(null)
  })

  it('says nothing about a wall being there already', async () => {
    const { click } = await mount()
    const had = walls().length
    tool('wall')
    click(...A)
    click(...B)
    click(...C)
    click(...C)
    expect(walls().length).toBe(had + 2)
    expect(usePlan.getState().notice).toBeNull()
  })

  it('never puts an outline’s last corner down twice', async () => {
    const { click } = await mount()
    const had = usePlan.getState().plan!.areas.length
    tool('area')
    for (const p of [A, B, C, D, D, A]) click(...p)
    const areas = usePlan.getState().plan!.areas
    expect(areas.length).toBe(had + 1)
    expect(areas.at(-1)!.pts.length).toBe(4)
  })
})

describe('the first corner put down (journey-27)', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    canvasPage()
    usePlan.getState().load(house())
    usePlan.getState().select(null)
  })

  it('has a dot on it until the line leaves it', async () => {
    const { page, click } = await mount()
    const dots = () => page.box.all().filter(n => n.nodeName === 'circle' && n.attributes.class === 'stair-start').length
    tool('wall')
    expect(dots()).toBe(0)
    click(...A)
    expect(dots()).toBe(1)
    click(...B)
    expect(dots()).toBe(0)
  })
})

describe('a typed length with the pointer off the plan (draw-16)', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => vi.useRealTimers())
  let heard: ((e: object) => void)[] = []
  beforeEach(() => {
    canvasPage()
    heard = []
    vi.stubGlobal('addEventListener', (type: string, f: (e: object) => void) => type === 'keydown' && heard.push(f))
    usePlan.getState().load(house())
    usePlan.getState().select(null)
  })
  const press = (key: string) => act(() => heard.forEach(f => f({ key, code: '', target: null, preventDefault() {}, stopPropagation() {} })))

  for (const [which, says] of [
    ['wall', 'Point the way the wall goes, then press Enter.'],
    ['area', 'Point the way the side goes, then press Enter.'],
  ] as const) {
    it(`says to point first with the ${which} tool, and keeps the number`, async () => {
      const { click, leave, point } = await mount()
      const had = walls().length
      tool(which)
      click(...A)
      leave()
      for (const k of ['4', '0', '0', '0', 'Enter']) press(k)
      expect(usePlan.getState().notice).toBe(says)
      expect(walls().length).toBe(had)
      point(...B)
      press('Enter')
      expect(usePlan.getState().notice).toBeNull()
      if (which === 'wall') {
        const w = walls().at(-1)!
        expect(walls().length).toBe(had + 1)
        expect(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])).toBeCloseTo(4, 6)
      }
    })
  }
})
