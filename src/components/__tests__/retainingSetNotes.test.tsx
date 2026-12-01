// A retaining wall's card says what it is to the walls round it: one wall turning corners, a wall
// it touches at its end (Join these walls), and a wall drawn twice (Remove the copy).

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Plan, Wall } from '../../plan/model'
import { RetainingSetNotes } from '../RetainingSetNotes'

const rw = (id: string, a: [number, number], b: [number, number], high: 'left' | 'right' = 'left'): Wall => ({ id, level: 'g', a, b, thickness: 0.2, kind: 'retaining', retain: { high } })
const plan = (walls: Wall[]): Plan => ({ version: 1, levels: [{ id: 'g', name: 'Ground', elevation: 0, height: 2.7 }], walls, openings: [], rooms: [], areas: [], roofs: [], stairs: [], furniture: [], placement: { e: 0, n: 0, rotation: 0, ffl: 50 } }) as Plan
const survey = { origin: [0, 0] as [number, number], boundary: [] as [number, number][] }
const card = (p: Plan, id: string) => renderToStaticMarkup(<RetainingSetNotes wall={p.walls.find(w => w.id === id)!} plan={p} survey={survey} />)

describe('a retaining wall’s card and the walls round it', () => {
  it('offers Join these walls where its end stops just short of another’s', () => {
    const html = card(plan([rw('a', [0, 0], [10, 0]), rw('b', [10.12, 0.1], [10.12, 6])]), 'a')
    expect(html).toMatch(/Its end is 156 mm from the start of [^.]+\. /)
    expect(html).toContain('Join these walls')
  })

  it('says why two walls that touch stay two walls', () => {
    expect(card(plan([rw('a', [0, 0], [10, 0]), rw('b', [10.12, 0.1], [10.12, 6], 'right')]), 'a')).toContain('they hold back opposite sides, so they stay two walls')
    // Round a corner, both stopping short of it, metres apart.
    expect(card(plan([rw('a', [0, 0], [10, 0]), rw('b', [11, 0.5], [11, 6])]), 'a')).toMatch(/Its end is 1\.12 m from the start of .*Join these walls/)
  })

  it('says it’s one wall turning a corner once joined', () => {
    const html = card(plan([rw('a', [0, 0], [10, 0]), rw('b', [10, 0], [10, 6])]), 'b')
    expect(html).toContain('One wall turning one corner, 16.0 m in all; this stretch is 6.0 m.')
    expect(html).not.toContain('Join these walls')
  })

  it('flags a wall drawn twice on both cards, with Remove the copy', () => {
    const p = plan([rw('a', [0, 0], [10, 0]), rw('copy', [0, 0.1], [10, 0.1])])
    expect(card(p, 'copy')).toMatch(/This wall lies along .*: it looks drawn twice, and both are counted in the estimate\..*Remove the copy/)
    expect(card(p, 'a')).toMatch(/lies along this wall: it looks drawn twice.*Remove the copy/)
  })

  it('says nothing for a wall on its own', () => {
    expect(card(plan([rw('a', [0, 0], [10, 0])]), 'a')).toBe('')
  })
})
