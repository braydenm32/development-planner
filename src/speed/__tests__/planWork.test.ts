// Counting what an action costs the plan (src/speed/planWork.ts): the sums and the table. The
// watching itself is done in a browser, by scripts/plan-speed.mjs.

import { describe, expect, it } from 'vitest'
import { countChanges, workLines, workRow, type Step } from '../planWork'

const root = {} as Node
const inside = {} as Node
const none = [] as unknown[]
const step = (over: Partial<Step>): Step => ({ plan: 0, top: 0, ground: 0, moved: 0, drawn: 0, drawnMs: 0, ms: 0, ...over })

describe('what an action costs the plan', () => {
  it('counts pieces put in, taken out and altered, and the drawing itself moving apart from those', () => {
    const attr = (target: Node, attributeName: string) => ({ type: 'attributes' as const, target, attributeName, addedNodes: none, removedNodes: none })
    expect(
      countChanges(
        [
          { type: 'childList', target: inside, attributeName: null, addedNodes: [1, 2], removedNodes: [3] },
          { type: 'characterData', target: inside, attributeName: null, addedNodes: none, removedNodes: none },
          attr(inside, 'd'),
          attr(inside, 'style'),
          // A pan moves the drawing as a picture; a tool changing its class restyles what is in it.
          attr(root, 'style'),
          attr(root, 'viewBox'),
          attr(root, 'class'),
        ],
        root,
      ),
    ).toEqual({ changed: 7, moved: 2 })
    expect(countChanges([], root)).toEqual({ changed: 0, moved: 0 })
  })

  it('adds the steps up, and says how many touched the plan drawing', () => {
    const row = workRow('Drag', [step({ plan: 4, top: 1, ground: 1, drawn: 1, ms: 20.4 }), step({ top: 2, drawn: 1, ms: 12 }), step({ plan: 3, drawn: 2, ms: 90 })], 130.6)
    expect(row).toEqual({ label: 'Drag', steps: 3, drawn: 4, plan: 7, top: 3, ground: 1, planSteps: 2, ms: 20, worst: 90, stop: 131 })
    expect(workRow('Nothing', [], 0)).toMatchObject({ steps: 0, ms: 0, worst: 0 })
  })

  it('writes a table with its columns in line', () => {
    const lines = workLines([workRow('Pan', [step({ ms: 8 })], 17), workRow('A longer name', [step({ plan: 12345, ms: 1 })], 5)])
    expect(lines).toHaveLength(3)
    expect(new Set(lines.map(l => l.length)).size).toBe(1)
    expect(lines[2]).toContain('12345')
  })
})
