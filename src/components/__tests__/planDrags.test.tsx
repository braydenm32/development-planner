// Dragging anything on the plan draws only the top sheet: the plan editor isn't drawn again and nothing in
// the plan's own drawing changes until it is let go, when the plan changes once, as one step to undo.
// Made-up block and house only.

import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePages, type FakeNode } from '../../__tests__/fakePage'
import { house } from '../../phone/__tests__/block'
import type { TouchCanvasInfo } from '../../phone/device'
import type { Plan } from '../../plan/model'
import { usePlan, type Selection } from '../../plan/store'
import { isOnCanvas } from '../../plancanvas/switch'
import { loadParts } from '../../shell/lazily'
import { useSketch } from '../../sketch/store'
import { canvasPage, mount, pointer } from './planPage'

const L0 = 'level_ground'
const wall = (id: string, a: [number, number], b: [number, number], kind = 'external') => ({ id, level: L0, a, b, thickness: 0.2, kind }) as Plan['walls'][number]

/** The test house with one of everything a drag can take hold of. */
const full = (): Plan => {
  const h = house()
  return {
    ...h,
    levels: [...h.levels, { id: 'up', name: 'First floor', elevation: 3, height: 2.7 }],
    walls: [...h.walls, wall('m', [4, 0], [4, 8], 'internal')],
    openings: [{ id: 'door', wall: 'm', kind: 'door', offset: 6, width: 0.82, height: 2.04, sill: 0, flipHinge: false, flipSwing: false }] as Plan['openings'],
    rooms: [
      { id: 'r1', level: L0, name: 'Living', at: [7, 2] },
      { id: 'r2', level: L0, name: 'Bed', at: [2, 2] },
    ],
    areas: [{ id: 'patio', name: 'Patio', level: L0, kind: 'slab', pts: [[10.5, 3], [13, 3], [13, 6], [10.5, 6]] }] as unknown as Plan['areas'],
    stairs: [{ id: 'stair', level: L0, at: [5.5, 4], angle: 90, width: 0.9, shape: 'straight', turn: 'left', base: 0, rise: 3, going: 0.25, toLevel: 'up' }] as unknown as Plan['stairs'],
    furniture: [{ id: 'bed', level: L0, kind: 'bed-queen', at: [2, 6], rotation: 0, width: 1.6, depth: 2.05, height: 1 }] as unknown as Plan['furniture'],
    sketch: [{ id: 'line', level: L0, kind: 'line', pts: [[-3, -4], [6, -4]] }] as unknown as Plan['sketch'],
    landscape: [{ id: 'path', kind: 'path', pts: [[508, 1024], [516, 1026]], width: 1, paving: 'concrete' }] as unknown as Plan['landscape'],
  }
}

const drawn = (n: FakeNode): string => (n.nodeType === 3 ? (n.nodeValue ?? '') : `<${n.nodeName} ${JSON.stringify(n.attributes)}>${n.childNodes.map(drawn).join('')}`)
const st = () => usePlan.getState()
const phone: TouchCanvasInfo = { phone: true, viewOnly: false, projectKey: 'p' }

/** Each kind of drag: what is picked first, where it is pressed, and the parts of the plan's drawing that move. */
const DRAGS: Record<string, { picked?: Selection; group?: Selection[]; tool?: 'move'; at: [number, number] | string; lifts?: string[] }> = {
  'a corner': { picked: { type: 'wall', id: 'e' }, at: [10, 0], lifts: ['room:r1', 'tint'] },
  'a wall': { at: [4, 3], lifts: ['room:r1', 'room:r2', 'floor'] },
  'a retaining wall': { at: [3, -2] },
  'a door': { at: [4, 6] },
  'a piece of furniture': { at: [2, 6] },
  'a piece’s turn handle': { picked: { type: 'furniture', id: 'bed' }, at: 'turn-handle' },
  'a stair': { at: [5.5, 4.8] },
  'a room’s name': { at: [7, 2] },
  'an area’s corner': { picked: { type: 'area', id: 'patio' }, at: [13, 6], lifts: ['area:patio', 'room:r1', 'floor'] },
  'a roof’s corner': { picked: { type: 'roof', id: house().roofs[0].id }, at: house().roofs[0].pts[2] as [number, number] },
  'several things at once': { group: [{ type: 'wall', id: 'm' }, { type: 'furniture', id: 'bed' }, { type: 'area', id: 'patio' }], at: [4, 3], lifts: ['area:patio', 'room:r1'] },
  'a sketch line': { at: [2, -4], lifts: ['sketch'] },
  'a garden path': { picked: { type: 'land', id: 'path' }, at: 'land-handle', lifts: ['land'] },
  'the house': { tool: 'move', at: [5, 5], lifts: ['site', 'area:patio', 'room:r1', 'room:r2', 'floor', 'sketch', 'tint'] },
  'the house’s turn handle': { tool: 'move', at: 'house-turn', lifts: ['area:patio', 'room:r1', 'floor'] },
}

/** The plan mounted, with one kind of drag's thing picked and the pointer pressed on it. */
async function pressed(kind: string, touch: TouchCanvasInfo | null = null) {
  const { picked, group, tool, at } = DRAGS[kind]
  const { page, svg, on } = await mount(touch)
  const nodes = (cls: string, of: FakeNode = svg) => of.all().filter(n => (n.attributes.class ?? '').split(' ').includes(cls))
  act(() => st().requestFit('house'))
  // The house frame on the canvas, read off the south wall's two handles (the test house isn't turned).
  act(() => st().select({ type: 'wall', id: 's' }))
  const [a, b] = nodes('handle').map(n => [Number(n.attributes.cx), Number(n.attributes.cy)])
  const k = (b[0] - a[0]) / 10
  act(() => {
    st().select(picked ?? null)
    if (group) st().selectMany(group)
    if (tool) st().setTool(tool)
  })
  const spot = (): [number, number] => {
    if (typeof at !== 'string') return [a[0] + at[0] * k, a[1] - at[1] * k]
    const c = nodes(at).flatMap(n => (n.nodeName === 'circle' ? [n] : n.all().filter(x => x.nodeName === 'circle')))[0]
    return [Number(c.attributes.cx), Number(c.attributes.cy)]
  }
  const top = page.box.all().find(n => n.nodeName === 'svg' && /\bplan-over\b/.test(n.attributes.class ?? ''))!
  const [x, y] = spot()
  const type = touch ? 'touch' : 'mouse'
  // Off to the side for a turn handle, which only goes round.
  const to = (i: number) => (kind.includes('turn handle') ? pointer(x + i * 9, y + i, type) : pointer(x + 5 + i * 3, y + 6 + i * 4, type))
  act(() => on().onPointerDown(pointer(x, y, type)))
  return { page, svg, top, on, to }
}

describe('dragging on the plan', () => {
  fakePages()
  beforeAll(() => loadParts())
  let keys: ((e: object) => void)[] = []
  beforeEach(() => {
    canvasPage()
    keys = []
    vi.stubGlobal('addEventListener', (type: string, f: (e: object) => void) => type === 'keydown' && keys.push(f))
    st().load(full())
    st().setTool('select')
    useSketch.getState().setShown(true)
  })
  afterEach(() => vi.useRealTimers())

  const kinds = Object.keys(DRAGS)

  /** Drags to a new place, counting what each move draws. */
  const carry = ({ svg, top, on, to }: Awaited<ReturnType<typeof pressed>>) => {
    // The first moves pass the press's slop, or its first step, and start the drag: what moves is hidden in the plan's drawing then, once.
    let at = 0
    while (!st().moving && at < 10) act(() => on().onPointerMove(to(at++)))
    const was = { on: on(), under: drawn(svg), plan: st().plan }
    let last = drawn(top)
    let changed = 0
    for (let i = 0; i < 10; i++) {
      act(() => on().onPointerMove(to(at++)))
      const now = drawn(top)
      if (now !== last) changed++
      last = now
    }
    return { still: on() === was.on, underSame: drawn(svg) === was.under, planSame: st().plan === was.plan, changed }
  }

  it.each(kinds)('draws only the top sheet as %s moves, and changes the plan once', async kind => {
    const before = st().plan!
    const p = await pressed(kind)
    const seen: (Plan | null)[] = []
    const stop = usePlan.subscribe((s, was) => s.plan !== was.plan && seen.push(s.plan))
    const { changed, ...rest } = carry(p)
    expect(rest).toEqual({ still: true, underSame: true, planSame: true })
    expect(changed).toBeGreaterThanOrEqual(kind.includes('turn handle') ? 1 : 9)
    // What moves is drawn on the top sheet alone.
    const hidden = p.svg.all().filter(n => n.attributes.visibility === 'hidden').map(n => n.attributes['data-lift'])
    // (On canvases the tint lies over what moves as it is, and only a house that takes it along has it drawn there again.)
    const stays = isOnCanvas() && !kind.includes('house') ? 'tint' : null
    expect(hidden).toEqual(expect.arrayContaining(['house', ...(DRAGS[kind].lifts ?? []).filter(l => l !== stays)]))
    if (stays) expect(hidden).not.toContain(stays)
    const moving = st().moving
    expect(moving).not.toBeNull()

    // Let go: the plan takes it once, one step on the history, and is drawn with everything back in its place.
    const past = st().past.length
    act(() => p.on().onPointerUp(p.to(11)))
    expect(seen.length).toBe(1)
    expect(st().moving).toBeNull()
    expect(st().past.length).toBe(past + 1)
    expect(p.svg.all().some(n => n.attributes.visibility === 'hidden')).toBe(false)
    expect(p.top.all().some(n => n.attributes.class === 'carried')).toBe(false)

    // Undone: the plan as it was, in one change.
    act(() => st().undo())
    expect(seen.length).toBe(2)
    expect(st().plan).toBe(before)
    stop()
  })

  it.each(kinds)('puts %s back on Escape', async kind => {
    const before = st().plan
    const p = await pressed(kind)
    const under = drawn(p.svg)
    carry(p)
    const esc = { key: 'Escape', target: null, preventDefault() {}, stopPropagation() {} }
    act(() => keys.forEach(heard => heard(esc)))
    expect(st().moving).toBeNull()
    expect(st().plan).toBe(before)
    expect(st().past.length).toBe(0)
    expect(drawn(p.svg)).toBe(under)
    // What the pointer does until it is let go is nothing.
    act(() => p.on().onPointerMove(p.to(12)))
    act(() => p.on().onPointerUp(p.to(12)))
    expect(st().plan).toBe(before)
  })

  it.each(['a corner', 'an area’s corner', 'a roof’s corner', 'the house'])('draws only the top sheet as a finger drags %s', async kind => {
    const p = await pressed(kind, phone)
    expect(carry(p)).toMatchObject({ still: true, underSame: true, planSame: true })
    act(() => p.on().onPointerUp(p.to(11)))
    expect(st().past.length).toBe(1)
  })

  it('shows the lengths, room sizes and setbacks of a wall as it moves', async () => {
    const p = await pressed('a wall')
    const words = () => p.top.all().filter(n => n.nodeName === 'text').map(n => n.textContent)
    act(() => p.on().onPointerMove(p.to(0)))
    const first = words()
    expect(first).toEqual(expect.arrayContaining(['Living', 'Bed']))
    act(() => p.on().onPointerMove(p.to(12)))
    const m2 = (w: (string | null)[]) => w.filter(t => /m²$/.test(t ?? ''))
    expect(m2(words())).not.toEqual(m2(first))
    const mm = (w: (string | null)[]) => w.filter(t => /^[\d ,]+( mm)?$/.test(t ?? ''))
    expect(mm(words()).length).toBeGreaterThan(3)
    expect(p.top.all().some(n => /setback/.test(n.attributes.class ?? ''))).toBe(true)
  })
})
