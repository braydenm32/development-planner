// Moving the pointer over the plan draws only what follows it: the plan editor isn't drawn again and
// nothing in the plan's own drawing changes, whichever tool is out. Made-up block and house only.

import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { beginBrush, setBrushLevel, stopBrush } from '../../grading/store'
import { fakePages, type FakeNode } from '../../__tests__/fakePage'
import { house, loadBlock } from '../../phone/__tests__/block'
import { useRouter } from '../../nav/router'
import { drawnAsSvg } from '../../plancanvas/switch'
import { usePlan, type Tool } from '../../plan/store'
import { setWallMode } from '../../plan/wallMode'
import { startSectionLine, stopSectionLine } from '../../sections/store'
import { loadParts } from '../../shell/lazily'
import { useParts } from '../../shell/parts'
import { emptySiteData, useSiteStore, type Overlay } from '../../site/store'
import { useSketch } from '../../sketch/store'
import { canvasPage, mount, pointer } from './planPage'

const { survey } = loadBlock()

const hover = (x: number, y: number) => ({ ...pointer(x, y), buttons: 0 })
/** Everything drawn on one of the plan's sheets, as text. */
const drawn = (n: FakeNode): string => (n.nodeType === 3 ? (n.nodeValue ?? '') : `<${n.nodeName} ${JSON.stringify(n.attributes)}>${n.childNodes.map(drawn).join('')}`)

/** The mounted plan, with ways to move over it, click on it, and see what was drawn. */
async function plan() {
  const { page, svg, on } = await mount()
  const top = page.box.all().find(n => n.nodeName === 'svg' && /\bplan-over\b/.test(n.attributes.class ?? ''))!
  const click = (x: number, y: number) => {
    act(() => on().onPointerDown(pointer(x, y)))
    act(() => on().onPointerUp(pointer(x, y)))
  }
  /** Twenty moves across the house: React hands the canvas fresh handlers each time the plan editor is drawn, so the same ones mean it wasn't. */
  const cross = () => {
    act(() => on().onPointerMove(hover(300, 250)))
    const was = { handlers: on(), plan: drawn(svg), top: drawn(top) }
    let changed = 0
    let last = was.top
    for (let i = 1; i <= 20; i++) {
      act(() => on().onPointerMove(hover(300 + i * 9, 250 + i * 5)))
      const now = drawn(top)
      if (now !== last) changed++
      last = now
    }
    return { still: on() === was.handlers, planSame: drawn(svg) === was.plan, changed }
  }
  return { page, svg, on, click, cross }
}

describe('moving the pointer over the plan', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => {
    act(() => {
      stopSectionLine()
      setWallMode('line')
      useSketch.getState().setMode('line')
    })
    vi.useRealTimers()
  })
  beforeEach(() => {
    canvasPage()
    usePlan.getState().load(house())
    usePlan.getState().select(null)
    usePlan.getState().setTool('select')
  })

  const tools: Tool[] = ['select', 'wall', 'retaining', 'door', 'window', 'opening', 'garage', 'room', 'area', 'roof', 'stair', 'furniture', 'move', 'measure', 'note', 'sketch', 'path', 'steps', 'bed', 'fence']
  it.each(tools)('leaves the plan as drawn with the %s tool', async tool => {
    usePlan.getState().setTool(tool)
    const { cross } = await plan()
    expect(cross()).toMatchObject({ still: true, planSame: true })
  })

  it.each(['wall', 'retaining', 'area', 'stair', 'measure', 'sketch', 'path', 'steps', 'bed', 'fence'] as Tool[])('draws only the top sheet with something being drawn with the %s tool', async tool => {
    usePlan.getState().setTool(tool)
    const { click, cross } = await plan()
    click(200, 150)
    const { still, planSame, changed } = cross()
    expect({ still, planSame }).toEqual({ still: true, planSame: true })
    // The line, its length and the snap marks follow every move.
    expect(changed).toBe(20)
  })

  it('draws only the top sheet with a rectangle room, a sketch circle and a section line being drawn', async () => {
    usePlan.getState().setTool('wall')
    setWallMode('rect')
    const rect = await plan()
    rect.click(200, 150)
    expect(rect.cross()).toEqual({ still: true, planSame: true, changed: 20 })

    usePlan.getState().setTool('sketch')
    useSketch.getState().setMode('circle')
    const circle = await plan()
    circle.click(200, 150)
    expect(circle.cross()).toEqual({ still: true, planSame: true, changed: 20 })

    usePlan.getState().setTool('select')
    startSectionLine()
    const section = await plan()
    section.click(200, 150)
    expect(section.cross()).toEqual({ still: true, planSame: true, changed: 20 })
  })

  it('draws only the top sheet as the grading brush hovers and as it paints', async () => {
    const route = useRouter.getState().route
    useRouter.setState({ route: { kind: 'app', project: 'p', area: 'design', tab: 'ground', view: 'plan' } as unknown as typeof route })
    useParts.setState({ ground: 'levelling' })
    beginBrush('cut')
    setBrushLevel(28)
    const { on, cross } = await plan()
    expect(cross()).toEqual({ still: true, planSame: true, changed: 20 })
    act(() => on().onPointerDown(pointer(300, 250)))
    act(() => on().onPointerMove(pointer(310, 255)))
    const was = on()
    act(() => on().onPointerMove(pointer(340, 280)))
    expect(on()).toBe(was)
    act(() => on().onPointerUp(pointer(340, 280)))
    expect(usePlan.getState().plan!.grading?.areas.length).toBe(1)
    act(() => {
      stopBrush()
      useRouter.setState({ route })
    })
  })
})

describe('lining a drawing up', () => {
  fakePages()
  beforeAll(() => loadParts())
  afterEach(() => {
    act(() => useSiteStore.setState({ tool: null, data: emptySiteData(), images: {} }))
    vi.useRealTimers()
  })
  const [e, n] = survey.origin
  const start: Overlay['transform'] = [0.05, 0, 0, 0.05, e, n]
  const at = () => useSiteStore.getState().data.overlays[0].transform
  beforeEach(() => {
    canvasPage()
    usePlan.getState().load(house())
    usePlan.getState().setTool('select')
    const o: Overlay = { id: 'o1', name: 'Drawing', kind: 'image', page: 1, width: 200, height: 150, pxPerUnit: 1, scale: null, transform: start, aligned: false, opacity: 0.6, visible: true, locked: false, include: false, vector: false, added: [] }
    useSiteStore.setState({ data: { ...emptySiteData(), overlays: [o] }, images: { o1: 'data:,x' }, origin: survey.origin })
    // Its first point is down, and waits for the same point on the survey.
    useSiteStore.getState().setTool({ kind: 'align', overlay: 'o1', pairs: [{ from: [100, 75] }], start, keepScale: false })
  })
  /** Where the picture shows: on the top sheet while it follows the pointer, hidden in the plan meanwhile. */
  const picture = (page: Awaited<ReturnType<typeof plan>>['page']) => {
    let shown: string[] = []
    // (All of it as SVG for a look, where the plan is on canvases: planOnCanvas.test.tsx.)
    act(() => {
      shown = drawnAsSvg(() => page.box.all().filter(x => x.nodeName === 'image' && x.attributes.visibility !== 'hidden').map(x => x.attributes.transform))
    })
    expect(shown.length).toBe(1)
    return shown[0]
  }

  it('moves its picture with the pointer, and neither the plan nor the site data until a click', async () => {
    const { page, svg, on, click } = await plan()
    act(() => on().onPointerMove(hover(300, 250)))
    const before = picture(page)
    const was = on()
    const under = drawn(svg)
    act(() => on().onPointerMove(hover(360, 280)))
    expect(on()).toBe(was)
    expect(drawn(svg)).toBe(under)
    expect(picture(page)).not.toBe(before)
    expect(at()).toBe(start)
    const shown = picture(page)
    click(360, 280)
    expect(at()).not.toEqual(start)
    expect(picture(page)).toBe(shown)
  })

  it('stays where the pointer had it when another tool is picked, and goes back on Cancel', async () => {
    const { on, page } = await plan()
    act(() => on().onPointerMove(hover(360, 280)))
    const shown = picture(page)
    act(() => usePlan.getState().setTool('wall'))
    expect(useSiteStore.getState().tool).toBeNull()
    expect(picture(page)).toBe(shown)
    const left = at()
    expect(left).not.toEqual(start)

    act(() => usePlan.getState().setTool('select'))
    act(() => useSiteStore.getState().setTool({ kind: 'align', overlay: 'o1', pairs: [{ from: [100, 75] }], start: left, keepScale: false }))
    act(() => on().onPointerMove(hover(200, 180)))
    expect(picture(page)).not.toBe(shown)
    const cancel = page.box.all().find(x => /^button$/i.test(x.nodeName) && x.textContent === 'Cancel')!
    const key = Object.keys(cancel).find(k => k.startsWith('__reactProps$'))!
    act(() => (cancel as unknown as Record<string, { onClick: () => void }>)[key].onClick())
    expect(at()).toEqual(left)
    expect(picture(page)).toBe(shown)
  })
})
