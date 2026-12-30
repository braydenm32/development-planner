// The tool's card on a phone folds once drawing starts (journey-14, draw-10): what counts as that.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { usePlan } from '../../plan/store'
import { watchDrawn } from '../planTap'

const plan = { closest: (q: string) => (q === '.plan-svg' ? {} : null) }
const button = { closest: () => null }
let heard: Map<string, (e: unknown) => void>
let drawn: ReturnType<typeof vi.fn<() => void>>
let stop: () => void
const send = (type: string, x: number, y: number, more: object = {}) => heard.get(type)!({ pointerId: 1, isPrimary: true, clientX: x, clientY: y, target: plan, ...more })

beforeEach(() => {
  vi.useFakeTimers()
  heard = new Map()
  drawn = vi.fn<() => void>()
  stop = watchDrawn({ addEventListener: (t: string, f: unknown) => void heard.set(t, f as never), removeEventListener: (t: string) => void heard.delete(t) } as never, drawn)
  usePlan.getState().load(garageFloor())
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})

it('a tap on the plan counts, once its click has gone where it was meant', () => {
  send('pointerdown', 100, 100)
  send('pointerup', 103, 101)
  expect(drawn).not.toHaveBeenCalled()
  vi.advanceTimersByTime(300)
  expect(drawn).toHaveBeenCalledTimes(1)
})

it('a pan, a pinch and a tap on a button don’t', () => {
  send('pointerdown', 100, 100)
  send('pointerup', 180, 100)
  send('pointerdown', 100, 100)
  send('pointerdown', 200, 100, { pointerId: 2, isPrimary: false })
  send('pointerup', 100, 100)
  send('pointerdown', 100, 100, { target: button })
  send('pointerup', 100, 100)
  send('pointerdown', 100, 100)
  send('pointercancel', 100, 100)
  send('pointerup', 100, 100)
  vi.advanceTimersByTime(1000)
  expect(drawn).not.toHaveBeenCalled()
})

it('a press and drag that draws a wall does', () => {
  send('pointerdown', 100, 100)
  usePlan.getState().commit(p => ({ ...p, walls: p.walls.slice(1) }))
  send('pointerup', 180, 100)
  vi.advanceTimersByTime(300)
  expect(drawn).toHaveBeenCalledTimes(1)
})

it('stops listening', () => {
  stop()
  expect(heard.size).toBe(0)
})
