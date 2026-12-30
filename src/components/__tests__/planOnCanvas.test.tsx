// The plan editor with the ground and the house on canvases (src/plancanvas, off by default): everything its own
// tests hold is held here too; each layer from the block up to the roofs is on its canvas, as its SVG says it, with
// an unseen copy left where the pointer or the labels need one; and the canvas is painted for what is on it,
// never for what is drawn over it. Made-up block and house only.

import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages, type FakeNode } from '../../__tests__/fakePage'
import { earthOf, house, loadBlock } from '../../phone/__tests__/block'
import type { Plan } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { painted } from '../../plancanvas/sheet'
import { setPlanCanvas } from '../../plancanvas/switch'
import { Contours } from '../../planedit/BlockLayers'
import type { PlanEnv } from '../../planedit/env'
import { useSnapping } from '../../pointer/snapping'
import { useRouter } from '../../nav/router'
import { useParts } from '../../shell/parts'
import { loadParts } from '../../shell/lazily'
import { emptySiteData } from '../../site/store'
import { useSiteStore } from '../../site/store'
import { useSun } from '../../sun/store'
import { canvasPage, editor, mount, pointer, sheets, wallAt } from './planPage'

sheets.on = true
setPlanCanvas(true)

await import('./planMoves.test')
await import('./planDrags.test')
await import('./planPress.test')
await import('./planGlide.test')
await import('./oneUpdate.test')

const { survey, terrain } = loadBlock()
const L0 = 'level_ground'
/** The test house with something in every layer under its words. */
const full = (): Plan => {
  const h = house()
  return {
    ...h,
    levels: [
      { ...h.levels[0], floorType: 'piers', framing: { show: true } },
      { id: 'up', name: 'First floor', elevation: 3, height: 2.7 },
    ],
    walls: [...h.walls, { ...h.walls[0], id: 'us', level: 'up' }, { ...h.walls[4], id: 'urw', level: 'up', a: [-3, 10], b: [12, 10] }],
    openings: [{ id: 'door', wall: 's', kind: 'door', offset: 6, width: 0.82, height: 2.04, sill: 0, flipHinge: false, flipSwing: false }],
    stairs: [{ id: 'stair', level: L0, at: [5.5, 4], angle: 90, width: 0.9, shape: 'straight', turn: 'left', base: 0, rise: 3, going: 0.25, toLevel: 'up' }],
    furniture: [{ id: 'bed', level: L0, kind: 'bed-queen', at: [2, 6], rotation: 0, width: 1.6, depth: 2.05, height: 1 }],
    sketch: [{ id: 'line', level: L0, kind: 'line', pts: [[-3, -4], [6, -4]] }],
    landscape: [{ id: 'path', kind: 'path', pts: [[508, 1024], [516, 1026]], width: 1, paving: 'concrete' }],
    areas: [{ id: 'patio', name: 'Patio', level: L0, kind: 'slab', pts: [[10.5, 3], [13, 3], [13, 6], [10.5, 6]] }],
    checks: { ...h.checks, frontEdge: 0 },
  } as unknown as Plan
}
const st = () => usePlan.getState()
const route = useRouter.getState().route

describe('the plan with the ground and the house on canvases', () => {
  fakePages()
  beforeAll(() => loadParts())
  beforeEach(() => {
    canvasPage()
    st().load(full())
    st().select(null)
    st().setTool('select')
  })
  afterEach(() => {
    act(() => {
      setPlanCanvas(true)
      useSnapping.getState().setGrid(false)
      useSun.getState().setPlanShadows(false)
      useRouter.setState({ route })
      useSiteStore.setState({ tool: null, data: emptySiteData(), images: {} })
    })
    vi.useRealTimers()
  })
  /** What the canvases under the plan have on them. */
  const onIt = (box: FakeNode) => box.all().filter(n => /plan-canvas/.test(n.attributes.class ?? '')).flatMap(n => (n as FakeNode & { shown?: string[] }).shown ?? [])
  const unseen = (n: FakeNode | null): boolean => !!n && ((n.style as { visibility?: string }).visibility === 'hidden' || unseen(n.parentNode))
  const settled = () => act(async () => {})

  // Each layer by a class in it, and whether a copy of it stays in the drawing for the pointer or the labels.
  const LAYERS: [string, string, boolean][] = [
    ['the block', 'site-fill', false],
    ['a survey picture', 'site-overlay', false],
    ['the boundary', 'site-boundary', false],
    ['the street’s side', 'street-mark', false],
    ['small contours', 'contour-minor', false],
    ['bold contours', 'contour-major', false],
    ['a retaining wall on another level', 'wall retaining other-level', true],
    ['an outdoor area', 'area kind-slab', true],
    ['its name', 'room-name', true],
    ['its size', 'room-area', true],
    ['a room’s floor', 'room-fill piers', true],
    ['another level’s walls', 'wall ghost', false],
    ['the framing', 'sub-joist', false],
    ['the ground’s tint', 'ground-hatch', false],
    ['where the ground meets the floor', 'ground-meets', false],
    ['what that line is called', 'ground-meets-label', true],
    ['a garden path', 'land-path-edge', true],
    ['a sketch line', 'sketch-line', false],
    ['a stair', 'stair-body', true],
    ['its treads', 'stair-treads', false],
    ['a piece of furniture', 'furniture-fill', true],
    ['the house’s walls', 'wall external', true],
    ['the gap a door makes', 'opening-gap', true],
    ['the door', 'opening', true],
    ['a roof', 'roof-outline', true],
  ]
  /** And on Design › Ground › Cut and fill, with ground painted there, something already on the block, and the shadows and the grid on. */
  const GROUND: typeof LAYERS = [
    ['the cut and fill', 'works-edge', false],
    ['its small marks', 'works-marks', false],
    ['ground painted with the brush', 'grade-fill', false],
    ['shadows', 'plan-shadow t1', false],
    ['paving that is there', 'fill', false],
    ['the edge of it', 'edge', true],
    ['the grid', 'plan-grid', false],
  ]
  const ready = async (ground = false) => {
    const [e, n] = survey.origin
    useSiteStore.setState({
      data: { ...emptySiteData(), features: [{ id: 'f1', type: 'paving', geom: { kind: 'area', pts: [[e + 2, n + 2], [e + 6, n + 2], [e + 6, n + 8], [e + 2, n + 8]] }, source: 'trace' }], overlays: [{ id: 'o1', name: 'Drawing', kind: 'image', page: 1, width: 200, height: 150, pxPerUnit: 1, scale: null, transform: [0.05, 0, 0, 0.05, e, n], aligned: true, opacity: 0.6, visible: true, locked: true, include: false, vector: false, added: [] }] },
      images: { o1: 'data:,survey' },
      origin: survey.origin,
    })
    useSnapping.getState().setGrid(true)
    const p = await mount(null, editor(ground ? earthOf(st().plan!, survey, terrain) : null, true))
    act(() => st().requestFit('block'))
    await settled()
    return p
  }

  it.each([...LAYERS.map(l => [...l, false] as const), ...GROUND.map(l => [...l, true] as const)])('%s is on the canvas as its SVG has it', async (_, cls, copied, ground) => {
    if (ground) {
      act(() => {
        useRouter.setState({ route: { kind: 'app', project: 'p', area: 'design', tab: 'ground', view: 'plan' } as unknown as typeof route })
        useParts.setState({ ground: 'levelling' })
        useSun.getState().setPlanShadows(true)
        st().commit(p => ({ ...p, grading: { cell: 0.5, areas: [{ id: 'g', mode: 'cut', rl: 28, rows: [[20, 30, 36], [21, 30, 36]] }] } }) as unknown as Plan)
      })
    }
    const { page, svg } = await ready(ground)
    const found = () => svg.all().filter(n => n.attributes.class === cls && !/room-label/.test(n.parentNode?.attributes.class ?? ''))
    const says = (n: FakeNode) => n.attributes.d ?? n.attributes.href ?? n.textContent
    const copies = found()
    expect(copies.every(unseen)).toBe(true)
    expect(copies.length > 0).toBe(copied)
    const shown = onIt(page.box)
    act(() => setPlanCanvas(false))
    expect(onIt(page.box)).toEqual([])
    const drawn = found()
    expect(drawn.length).toBeGreaterThan(0)
    expect(drawn.some(unseen)).toBe(false)
    // (The grid is only a pattern: it has no path of its own to look for.)
    if (cls !== 'plan-grid') for (const n of drawn) expect(shown).toContain(says(n))
    if (copied) expect(copies.map(says)).toEqual(drawn.map(says))
  })

  it('isn’t painted again for a tool, the pointer or something being drawn, and for a wall picked only the house is', async () => {
    const { on } = await ready()
    let was = painted.times
    expect(was).toBeGreaterThan(0)
    const hover = async () => {
      for (let i = 0; i < 10; i++) act(() => on().onPointerMove({ ...pointer(210 + i * 9, 160 + i * 5), buttons: 0 }))
      await settled()
    }
    act(() => st().setTool('wall'))
    await hover()
    expect(painted.times).toBe(was)
    // The tint, on a canvas of its own, reaches out round a corner put down, which shows; then the wall follows the pointer over it.
    act(() => on().onPointerDown(pointer(200, 150)))
    act(() => on().onPointerUp(pointer(200, 150)))
    await settled()
    expect(painted.times).toBeLessThanOrEqual(was + 1)
    was = painted.times
    await hover()
    expect(painted.times).toBe(was)
    act(() => st().setTool('select'))
    await settled()
    const { times, ...each } = painted
    act(() => st().select({ type: 'wall', id: 's' }))
    await hover()
    expect(painted).toEqual({ ...each, times: times + 1, house: each.house + 1 })
  })

  it.each(['the block’s own', 'the finished ground’s'])('keeps only a copy of each number of %s contours, for the pointer and for finding room for it', whose => {
    const none = { minor: [], major: [[[0, 0], [9, 9]]] }
    const labels = [{ p: [4, 5], text: '26.5', finished: true }]
    const finished = whose !== 'the block’s own'
    const env = {
      scene: { planContourLines: finished ? { natural: none, existing: none, finished: none, labels } : null, underlay: { ...none, labels } },
      screen: { S: (p: number[]) => p, path: () => 'M0 0L9 9', viewSig: '' },
    } as unknown as PlanEnv
    const page = fakePage()
    page.render(<Contours env={env} />)
    const [label, ...rest] = page.box.all().filter(n => /contour/.test(n.attributes.class ?? ''))
    expect(rest).toEqual([])
    expect(label.attributes).toMatchObject({ class: `contour-label${finished ? ' fc-label' : ''}`, x: '4', y: '5' })
    expect(label.textContent).toBe('26.5')
    expect(unseen(label)).toBe(true)
    act(() => setPlanCanvas(false))
    expect(page.box.all().filter(n => /fc-finished major|contour-major/.test(n.attributes.class ?? '')).length).toBe(finished ? 3 : 1)
  })

  it('is moved along by a pan as it was written, its unseen copies with it, and not written out again', async () => {
    const { page, svg, on } = await ready()
    const copy = () => svg.all().find(n => n.attributes.class === 'area kind-slab')!
    const [area, was, shown, times] = [copy().attributes.d, wallAt(svg)[0], [...onIt(page.box)].sort(), { ...painted }]
    const pan = async (dx: number, dy: number) => {
      act(() => on().onPointerDown({ ...pointer(300, 200), button: 1, buttons: 4 }))
      act(() => on().onPointerMove({ ...pointer(300 + dx, 200 + dy), buttons: 4 }))
      act(() => on().onPointerUp({ ...pointer(300 + dx, 200 + dy), button: 1 }))
      await settled()
    }
    await pan(40, 25)
    expect(wallAt(svg)[0]).toEqual([expect.closeTo(was[0] + 40, 1), expect.closeTo(was[1] + 25, 1)])
    expect(copy().attributes.d).toBe(area)
    expect((copy().parentNode!.parentNode as FakeNode).attributes.transform ?? (copy().parentNode as FakeNode).attributes.transform).toBe('translate(40 25)')
    // Each canvas once, for the pan; and all that was on them is on them still.
    expect(painted).toEqual({ times: times.times + 3, ground: times.ground + 1, tint: times.tint + 1, house: times.house + 1 })
    expect(new Set(onIt(page.box))).toEqual(new Set(shown))
    // As far as its paper goes; then it is written where it is.
    for (let i = 0; i < 6; i++) await pan(300, 0)
    expect(copy().attributes.d).not.toBe(area)
  })

  it('is painted once for an area picked, and once for an edit that changes what is on it', async () => {
    const { svg } = await ready()
    let was = painted.times
    act(() => st().select({ type: 'area', id: 'patio' }))
    await settled()
    expect(painted.times).toBe(was + 1)
    // Its corners can be taken hold of, where they are.
    expect(svg.all().filter(n => n.attributes.class === 'handle' && unseen(n))).toHaveLength(4)
    was = painted.times
    act(() => st().commit(p => ({ ...p, areas: p.areas.map(a => ({ ...a, name: 'Terrace' })) })))
    await settled()
    expect(painted.times).toBe(was + 1)
  })

  it.each([
    // Its rooms are filled as they come out, under the tint, which is as it was.
    ['a wall', 'select', 'tint'],
    // The tint keeps to the house, and goes with it.
    ['the house', 'move', null],
  ] as const)('has %s drawn on it at each step of a drag, and only what changes painted', async (_, tool, still) => {
    const { page, svg, on } = await ready()
    act(() => st().setTool(tool))
    await settled()
    const top = page.box.all().find(n => /\bplan-over\b/.test(n.attributes.class ?? ''))!
    const wall = wallAt(svg, 0)
    const [x, y] = [0, 1].map(i => wall.reduce((sum, p) => sum + p[i], 0) / wall.length)
    act(() => on().onPointerDown(pointer(x - 9, y)))
    for (let i = 1; i < 5; i++) act(() => on().onPointerMove(pointer(x - 9 + i * 6, y + i * 9)))
    await settled()
    expect(st().moving).not.toBeNull()
    for (let i = 5; i < 9; i++) {
      const was = { ...painted }
      const shown = onIt(page.box)
      act(() => on().onPointerMove(pointer(x - 9 + i * 6, y + i * 9)))
      await settled()
      for (const sheet of ['ground', 'tint', 'house'] as const) expect(painted[sheet] - was[sheet], `${sheet}, step ${i}`).toBe(sheet === still ? 0 : 1)
      // A wall is written out where it is now; the house is moved as it was written.
      if (still) expect(onIt(page.box)).not.toEqual(shown)
    }
    // The top sheet has no picture of it, only what the pointer or the labels need.
    for (const n of top.all().filter(m => /^(wall|room-fill|furniture-fill|stair-body|opening|roof)/.test(m.attributes.class ?? ''))) expect(unseen(n)).toBe(true)
    expect(top.all().some(n => (n.style as { pointerEvents?: string } | undefined)?.pointerEvents === 'painted')).toBe(false)
    expect(top.all().some(n => /ground-hatch/.test(n.attributes.class ?? ''))).toBe(false)
    act(() => on().onPointerUp(pointer(x + 45, y + 81)))
    await settled()
    expect(st().moving).toBeNull()
  })
})
