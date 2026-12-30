// The plan's picture is a copy of the drawing with its styles written in. A line that keeps its
// width whatever the zoom has to be copied as one: without that, the line where the ground meets
// the floor printed as a band metres wide across the house.

import { describe, expect, it } from 'vitest'
import { pictureStyles } from '../snapshot'

const styles = (css: Record<string, string>) => Object.fromEntries(pictureStyles(p => css[p] ?? ''))

describe('the styles copied into the plan’s picture', () => {
  it('keep a line that doesn’t scale from scaling, at the same width beside the rest', () => {
    const s = styles({ 'vector-effect': 'non-scaling-stroke', 'stroke-width': '2.5px', 'stroke-dasharray': '6px, 3px', stroke: 'rgb(36, 56, 90)' })
    expect(s['vector-effect']).toBe('non-scaling-stroke')
    // The picture has two pixels to one of the screen's.
    expect(s['stroke-width']).toBe('5px')
    expect(s['stroke-dasharray']).toBe('12px, 6px')
    expect(s.stroke).toBe('rgb(36, 56, 90)')
  })

  it('leave every other line as it is', () => {
    const s = styles({ 'vector-effect': 'none', 'stroke-width': '0.27px', 'stroke-dasharray': 'none' })
    expect(s['stroke-width']).toBe('0.27px')
    expect(s['stroke-dasharray']).toBe('none')
  })
})
