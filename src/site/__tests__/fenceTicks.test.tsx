// A fence's ticks on the plan, every 16 px from 8 px in, along its whole length: also where it is
// drawn in pieces shorter than that (many short pieces, or zoomed out). A made-up fence.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../lib/geom'
import { FeatureSymbol } from '../FeatureSymbol'
import { withDefaults } from '../model'

/** The ticks drawn along a straight fence of `pieces` pieces, each `px` long on screen. */
function tickCount(pieces: number, px: number): number {
  const pts: Vec2[] = Array.from({ length: pieces + 1 }, (_, i) => [i * px, 0])
  const f = withDefaults({ id: 'f', type: 'fence', source: 'trace', geom: { kind: 'line', pts } })
  const html = renderToStaticMarkup(
    <svg>
      <FeatureSymbol f={f} toScreen={p => p} k={1} selected={false} warned={false} />
    </svg>,
  )
  const d = /class="ticks" d="([^"]*)"/.exec(html)?.[1] ?? ''
  return d.split('M').length - 1
}

describe('fence ticks', () => {
  it('run on along pieces shorter than the step', () => {
    // 60 px in 6 px pieces: at 8, 24, 40 and 56 px.
    expect(tickCount(10, 6)).toBe(4)
    // 100 px in 10 px pieces: at 8, 24, 40, 56, 72 and 88 px.
    expect(tickCount(10, 10)).toBe(6)
  })

  it('fall the same on one long piece', () => {
    expect(tickCount(1, 100)).toBe(6)
    expect(tickCount(4, 25)).toBe(6)
  })
})
