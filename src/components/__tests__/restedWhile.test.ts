// The ground tint's fade, held still during a drag (./restedWhile.ts): out of a drag an edit draws
// the plan once, not a second time on the next tick for nothing (lag comes first).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A small stand-in for React's useState and useEffect, for one component: effects run after each
// render, state set while rendering renders again at once (as React does), and state set later
// (a timer) draws again, counted in `renders`. State set to what it already is draws nothing.
const rt = vi.hoisted(() => {
  type Effect = { deps: unknown[]; cleanup: void | (() => void) }
  const r = {
    states: [] as unknown[],
    effects: [] as Effect[],
    queued: [] as (() => void)[],
    si: 0,
    ei: 0,
    rendering: false,
    dirty: false,
    renders: 0,
    body: (() => '') as () => string,
    out: '',
    render(body?: () => string): string {
      if (body) r.body = body
      r.renders++
      r.rendering = true
      do {
        r.dirty = false
        r.si = 0
        r.ei = 0
        r.queued = []
        r.out = r.body()
      } while (r.dirty)
      r.rendering = false
      for (const q of r.queued) q()
      return r.out
    },
    useState<T>(init: T): [T, (v: T) => void] {
      const i = r.si++
      if (!(i in r.states)) r.states[i] = init
      const set = (v: T) => {
        if (Object.is(r.states[i], v)) return
        r.states[i] = v
        r.dirty = true
        if (!r.rendering) r.render()
      }
      return [r.states[i] as T, set]
    },
    useEffect(fn: () => void | (() => void), deps: unknown[]) {
      const i = r.ei++
      const prev = r.effects[i]
      if (prev && deps.every((d, j) => Object.is(d, prev.deps[j]))) return
      r.queued.push(() => {
        if (prev?.cleanup) prev.cleanup()
        r.effects[i] = { deps, cleanup: fn() }
      })
    },
    reset() {
      r.states = []
      r.effects = []
      r.renders = 0
    },
  }
  return r
})
vi.mock('react', () => ({ useState: rt.useState, useEffect: rt.useEffect }))

import { TINT_REST_MS, useRestedWhile } from '../restedWhile'

const draw = (value: string, hold: boolean) => rt.render(() => useRestedWhile(value, hold))

beforeEach(() => {
  rt.reset()
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

describe('the ground tint’s fade during a drag', () => {
  it('follows an edit at once out of a drag, and draws the plan only once for it', () => {
    expect(draw('A', false)).toBe('A')
    expect(draw('B', false)).toBe('B')
    expect(rt.renders).toBe(2)
    vi.runAllTimers()
    // Nothing waits to draw the plan again.
    expect(rt.renders).toBe(2)
  })

  it('keeps the value a drag started with until it rests for a beat, then the value itself once let go', () => {
    draw('A', false)
    draw('B', false)
    vi.runAllTimers()
    expect(draw('B', true)).toBe('B')
    expect(draw('C', true)).toBe('B')
    vi.advanceTimersByTime(TINT_REST_MS - 1)
    expect(draw('D', true)).toBe('B')
    vi.advanceTimersByTime(TINT_REST_MS - 1)
    expect(rt.out).toBe('B')
    vi.advanceTimersByTime(1)
    // Rested: drawn again with what it rested on.
    expect(rt.out).toBe('D')
    expect(draw('E', false)).toBe('E')
    vi.runAllTimers()
    // The next drag starts from the value as it starts.
    expect(draw('E', true)).toBe('E')
    expect(draw('F', true)).toBe('E')
  })
})
