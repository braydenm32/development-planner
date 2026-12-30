// The one inspector (R3): whatever is picked opens the same card, headed by its kind and name
// with Delete and Close, and the kind's own editor below without a heading of its own.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { normalizePlan } from '../../plan/model'
import { usePlan } from '../../plan/store'
import { SelectionPanel } from '../PlanSections'
import { inspectorHead, retainingTitle } from '../inspector'
import { InspectorHead } from '../InspectorHead'

describe('the inspector’s header', () => {
  const plan = garageFloor()
  plan.furniture = [{ id: 'f1', level: plan.levels[0].id, kind: 'bed-queen', at: [7, 8], rotation: 0, width: 1.53, depth: 2.03, height: 0.5 }]

  it('names each kind of thing the same way', () => {
    expect(inspectorHead(plan, { type: 'wall', id: 'south' })).toEqual({ kind: 'Wall', name: 'External wall' })
    expect(inspectorHead(plan, { type: 'wall', id: 'hall_w' })?.name).toBe('Internal wall')
    expect(inspectorHead(plan, { type: 'opening', id: 'entry' })).toEqual({ kind: 'Door', name: 'Door' })
    expect(inspectorHead(plan, { type: 'opening', id: 'office_window' })?.kind).toBe('Window')
    expect(inspectorHead(plan, { type: 'room', id: 'r1' })).toEqual({ kind: 'Room', name: 'Garage' })
    expect(inspectorHead(plan, { type: 'area', id: 'a1' })?.name).toBe('Patio')
    expect(inspectorHead(plan, { type: 'furniture', id: 'f1' })?.kind).toBe('Furniture')
  })

  it('heads a garage door as a garage door, not a door (DRAW-2)', () => {
    const p = garageFloor()
    p.openings = p.openings.map(o => (o.id === 'garage_door' ? { ...o, kind: 'garage' as const } : o))
    expect(inspectorHead(p, { type: 'opening', id: 'garage_door' })?.kind).toBe('Garage door')
  })

  it('says what an area is: a pad, a driveway or an outdoor area', () => {
    const a = plan.areas[0]
    const as = (kind: 'slab' | 'driveway' | 'garden') => inspectorHead({ ...plan, areas: [{ ...a, kind, name: '' }] }, { type: 'area', id: a.id })
    expect(as('slab')).toEqual({ kind: 'Pad', name: 'Concrete slab' })
    expect(as('driveway')).toEqual({ kind: 'Driveway', name: 'Driveway' })
    expect(as('garden')).toEqual({ kind: 'Outdoor area', name: 'Garden' })
  })

  it('heads a retaining wall with its own words, and a group by its count', () => {
    const w = { ...plan.walls[0], id: 'rw', kind: 'retaining' as const }
    const p = { ...plan, walls: [...plan.walls, w] }
    expect(inspectorHead(p, { type: 'wall', id: 'rw' }, [], retainingTitle(true, 3))).toEqual({ kind: 'Retaining wall', name: 'New retaining wall · 3 pieces' })
    expect(inspectorHead(p, { type: 'wall', id: 'rw' }, [], retainingTitle(false, 1))?.name).toBe('Retaining wall')
    expect(inspectorHead(plan, { type: 'wall', id: 'south' }, [{ type: 'wall', id: 'east' }])).toEqual({ kind: 'Group', name: '2 items selected' })
    expect(inspectorHead(plan, { type: 'wall', id: 'gone' })).toBeNull()
  })

  it('has Delete only where it can be changed, and always Close', () => {
    const head = { kind: 'Roof', name: 'Hip roof' }
    const edit = renderToStaticMarkup(<InspectorHead head={head} onDelete={vi.fn()} onClose={vi.fn()} />)
    expect(edit).toContain('Hip roof')
    expect(edit).toContain('>Delete<')
    expect(edit).toContain('inspector-close')
    const read = renderToStaticMarkup(<InspectorHead head={head} onClose={vi.fn()} />)
    expect(read).not.toContain('>Delete<')
    expect(read).toContain('inspector-close')
  })
})

describe('a house wall’s Kind (draw-24)', () => {
  fakePages()
  it('offers External and Internal, never Retaining', () => {
    const st = usePlan.getState()
    st.load(normalizePlan({ ...garageFloor(), name: 'Sample house' }))
    st.select({ type: 'wall', id: 'south' })
    const page = fakePage()
    page.render(<SelectionPanel plan={usePlan.getState().plan!} survey={{ origin: [0, 0] } as never} terrain={{ grid: { sample: () => 80 } } as never} earth={null} />)
    const kinds = page.box.all().filter(n => n.nodeName === 'SELECT').map(n => n.options.map(o => o.attributes.value)).find(o => o.includes('internal'))
    expect(kinds).toEqual(['external', 'internal'])
  })
})
