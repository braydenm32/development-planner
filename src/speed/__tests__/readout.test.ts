// The speed readout (src/speed/readout.ts): off, it times nothing; on, a stop is put down with
// what the page was working out while it lasted.

import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { Stop } from '../readout'

// As much of a browser as the readout touches.
const page = { addEventListener() {}, removeEventListener() {}, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 2 }
let readout: typeof import('../readout')

const busy = (ms: number) => {
  const end = performance.now() + ms
  while (performance.now() < end);
}

describe('the speed readout', () => {
  beforeAll(async () => {
    Object.assign(globalThis, { window: page, document: { hidden: false, addEventListener() {}, removeEventListener() {} }, requestAnimationFrame: () => 1, cancelAnimationFrame() {} })
    readout = await import('../readout')
  })
  afterEach(() => readout.setReadout(false))

  it('times nothing while it is off', () => {
    expect(readout.useSpeed.getState().on).toBe(false)
    expect(readout.span('Work', () => 7)).toBe(7)
    expect(readout.spanStart()).toBe(0)
    const stop: Stop = { at: performance.now() + 1000, dur: 5000, during: 'after a click', where: '' }
    expect(readout.causesOf(stop)).toEqual([])
  })

  it('names what the page was working out during a stop, longest first', () => {
    readout.setReadout(true)
    expect(readout.useSpeed.getState().on).toBe(true)
    const from = performance.now()
    expect(readout.span('Checks run', () => (busy(12), 'done'))).toBe('done')
    const t = readout.spanStart()
    busy(30)
    readout.spanDone('Plan drawn', t)
    const stop: Stop = { at: performance.now(), dur: performance.now() - from, during: 'after a click', where: 'design/floors, wall tool' }
    const causes = readout.causesOf(stop)
    expect(causes).toHaveLength(2)
    expect(causes[0]).toMatch(/^Plan drawn \d+ ms$/)
    expect(causes[1]).toMatch(/^Checks run \d+ ms$/)
    expect(readout.stopText(stop)).toMatch(/^\d+ ms, after a click, design\/floors, wall tool: Plan drawn \d+ ms; Checks run \d+ ms$/)
    // Work that ended before the stop began isn't blamed for it.
    const later: Stop = { at: performance.now() + 500, dur: 100, during: 'nothing touched', where: '' }
    expect(readout.causesOf(later)).toEqual([])
  })

  it('the report holds the stops and the facts it is given, and Clear empties it', () => {
    readout.setReadout(true)
    readout.useSpeed.setState({ stops: [{ at: 1234, dur: 80, during: 'dragging', where: 'design/floors, select tool' }], frames: 600 })
    const text = readout.speedReport(['Plan: 12 walls'])
    expect(text).toContain('Contour & Gable speed report')
    expect(text).toContain('Plan: 12 walls')
    expect(text).toContain('600 frames, 1 stops over 50 ms (longest 80 ms)')
    expect(text).toContain('80 ms, dragging, design/floors, select tool')
    readout.clearReadout()
    expect(readout.useSpeed.getState().stops).toEqual([])
    expect(readout.speedReport()).toContain('0 stops over 50 ms')
  })
})
