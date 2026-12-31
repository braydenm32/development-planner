// Dragging a corner of a site feature (site-10): the corner follows the pointer on the plan's top
// sheet, and the site data takes it once, on letting go. A pointer move writes nothing to the site
// store, so the plan, the features on it and the site warnings stay as they were until the drop.
// Made-up features on the synthetic test block.

import { isValidElement, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { toSite, type Placement } from '../../plan/model'
import { loadBlock } from '../../phone/__tests__/block'
import { emptySiteData, useSiteStore } from '../store'
import { useCornerDrag } from '../cornerDrag'
import { useSitePlan } from '../SitePlanLayer'
import type { SiteFeature } from '../model'

const { survey } = loadBlock()
const origin = survey.origin
const placement: Placement = { e: 510, n: 1015, rotation: 0, ffl: 28.6 }
const K = 20
/** The house frame to the screen and back, at K px per metre. */
const S = (p: Vec2): Vec2 => [400 + p[0] * K, 400 - p[1] * K]
const toHouse = (cx: number, cy: number): Vec2 => [(cx - 400) / K, (400 - cy) / K]
/** Where a pointer at (cx, cy) puts a corner, in survey grid coordinates: as the drag always worked it out. */
const gridAt = (cx: number, cy: number): Vec2 => {
  const l = toSite(toHouse(cx, cy), placement, origin)
  return [l[0] + origin[0], l[1] + origin[1]]
}

const fence: SiteFeature = {
  id: 'fence1',
  type: 'fence',
  source: 'trace',
  geom: {
    kind: 'line',
    pts: [
      [505, 1005],
      [515, 1005],
      [515, 1012],
    ],
  },
}
const tree: SiteFeature = { id: 'tree1', type: 'tree', source: 'trace', geom: { kind: 'point', at: [520, 1030] }, trunk: 0.4, canopy: 6 }

type Layer = ReturnType<typeof useSitePlan>
/** The layer as PlanEditor sets it up, drawn from the stores as they are now. */
function layer(): Layer {
  // A render on the server reads the stores' first state: make it the state now.
  Object.assign(useSiteStore.getInitialState(), useSiteStore.getState())
  Object.assign(useCornerDrag.getInitialState(), useCornerDrag.getState())
  let out: Layer | null = null
  function Probe({ take }: { take: (l: Layer) => void }) {
    take(useSitePlan({ survey, placement, S, toHouse, k: K, fitTo: () => {} }))
    return null
  }
  renderToStaticMarkup(<Probe take={l => (out = l)} />)
  return out!
}

type Handle = { className?: string; onPointerDown?: (e: ReactPointerEvent) => void; children?: ReactNode }
/** The corner handles drawn for the selected feature. */
function handles(node: ReactNode): Handle[] {
  const out: Handle[] = []
  const walk = (n: ReactNode) => {
    if (Array.isArray(n)) return n.forEach(walk)
    if (!isValidElement<Handle>(n)) return
    if (n.props.className === 'handle') out.push(n.props)
    walk(n.props.children)
  }
  walk(node)
  return out
}

const press = (h: Handle) => h.onPointerDown!({ button: 0, stopPropagation() {}, preventDefault() {} } as unknown as ReactPointerEvent)
const pointer = (type: string, clientX = 0, clientY = 0) => window.dispatchEvent(Object.assign(new Event(type), { clientX, clientY }))
const svg = (n: ReactNode) => renderToStaticMarkup(<svg>{n}</svg>)
const escape = { key: 'Escape', ctrlKey: false, metaKey: false, shiftKey: false } as KeyboardEvent

const first = { site: { ...useSiteStore.getInitialState() }, drag: { ...useCornerDrag.getInitialState() } }
let writes = 0
let unsubscribe = () => {}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useCornerDrag.setState({ drag: null })
  useSiteStore.setState({
    origin,
    boundary: survey.boundary,
    data: { ...emptySiteData(), features: [fence, tree] },
    past: [],
    future: [],
    selected: fence.id,
    tool: null,
    notice: null,
    focus: true,
  })
  writes = 0
  unsubscribe = useSiteStore.subscribe(() => writes++)
})

afterEach(() => {
  unsubscribe()
  vi.unstubAllGlobals()
  Object.assign(useSiteStore.getInitialState(), first.site)
  Object.assign(useCornerDrag.getInitialState(), first.drag)
})

describe('dragging a corner of a site feature', () => {
  it('writes nothing to the site data while the pointer moves, and leaves the plan drawing alone', () => {
    const before = useSiteStore.getState().data
    const site = layer()
    const plan = svg(<>{site.under}{site.over}</>)
    expect(svg(site.live)).toBe('<svg></svg>')
    press(handles(site.over)[1])
    for (let i = 1; i <= 20; i++) pointer('pointermove', 300 + i * 3, 300 + i * 2)
    // Twenty moves: not one store write, so nothing that reads the site data works anything out again.
    expect(writes).toBe(0)
    expect(useSiteStore.getState().data).toBe(before)
    expect(useSiteStore.getState().past).toHaveLength(0)
    // The corner is with the pointer, in the drag's own state.
    const drag = useCornerDrag.getState().drag!
    const at = gridAt(360, 340)
    expect(drag.index).toBe(1)
    expect(drag.f.id).toBe(fence.id)
    const g = drag.f.geom.kind === 'line' ? drag.f.geom.pts[1] : null
    expect(g![0] + origin[0]).toBeCloseTo(at[0], 9)
    expect(g![1] + origin[1]).toBeCloseTo(at[1], 9)
    // Drawn on the top sheet: the outline where it will go and the corner's handle at the pointer.
    const now = layer()
    const live = svg(now.live)
    expect(live).toContain('site-f t-fence selected preview')
    expect(live).toContain('class="handle" cx="360" cy="340"')
    // The plan drawing (svg.plan-svg) is as it was before the press.
    expect(svg(<>{now.under}{now.over}</>)).toBe(plan)
    // Letting go writes once.
    pointer('pointerup')
    expect(writes).toBe(1)
  })

  it('puts the corner in the site data once, on letting go: one undo step, where the drag always put it', () => {
    const original = useSiteStore.getState().data
    press(handles(layer().over)[1])
    for (let i = 1; i <= 10; i++) pointer('pointermove', 330 + i * 3, 320 + i * 2)
    pointer('pointerup')
    const s = useSiteStore.getState()
    expect(s.past).toEqual([original])
    expect(s.data.features.find(f => f.id === fence.id)!.geom).toEqual({ kind: 'line', pts: [[505, 1005], gridAt(360, 340), [515, 1012]] })
    expect(s.data.features.find(f => f.id === tree.id)).toBe(tree)
    expect(useCornerDrag.getState().drag).toBeNull()
    expect(svg(layer().live)).toBe('<svg></svg>')
    // Later moves and a second release change nothing.
    pointer('pointermove', 100, 100)
    pointer('pointerup')
    expect(useSiteStore.getState().data).toBe(s.data)
    // Undo takes the whole drag back in one step.
    s.undo()
    expect(useSiteStore.getState().data).toBe(original)
  })

  it('moves a tree the same way', () => {
    useSiteStore.setState({ selected: tree.id })
    writes = 0
    const site = layer()
    expect(handles(site.over)).toHaveLength(1)
    press(handles(site.over)[0])
    pointer('pointermove', 420, 380)
    pointer('pointermove', 425, 385)
    expect(writes).toBe(0)
    expect(svg(layer().live)).toContain('site-f t-tree selected preview')
    pointer('pointerup')
    expect(writes).toBe(1)
    expect(useSiteStore.getState().data.features.find(f => f.id === tree.id)!.geom).toEqual({ kind: 'point', at: gridAt(425, 385) })
  })

  it('a press and release without a move changes nothing', () => {
    press(handles(layer().over)[0])
    pointer('pointerup')
    expect(writes).toBe(0)
    expect(useSiteStore.getState().past).toHaveLength(0)
  })

  it('Esc during the drag puts the corner back, and letting go then changes nothing', () => {
    const original = useSiteStore.getState().data
    press(handles(layer().over)[2])
    pointer('pointermove', 380, 300)
    pointer('pointermove', 390, 310)
    expect(layer().key(escape)).toBe(true)
    expect(useCornerDrag.getState().drag).toBeNull()
    expect(useSiteStore.getState().notice).toBe('Put back where it was.')
    pointer('pointermove', 395, 315)
    pointer('pointerup')
    expect(useSiteStore.getState().data).toBe(original)
    expect(useSiteStore.getState().past).toHaveLength(0)
    expect(svg(layer().live)).toBe('<svg></svg>')
    // With no drag under way, Esc goes back to dropping the selection.
    expect(layer().key(escape)).toBe(true)
    expect(useSiteStore.getState().selected).toBeNull()
  })

  it('a cancelled pointer puts the corner back too', () => {
    const original = useSiteStore.getState().data
    press(handles(layer().over)[0])
    pointer('pointermove', 380, 300)
    pointer('pointercancel')
    pointer('pointerup')
    expect(useSiteStore.getState().data).toBe(original)
    expect(useCornerDrag.getState().drag).toBeNull()
  })
})
