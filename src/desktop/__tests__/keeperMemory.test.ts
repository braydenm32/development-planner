// When this browser won't save (no IndexedDB here, so the projects live in memory), the copy the
// desktop app keeps in its projects folder is all that is kept: it is still written after a save.

import { describe, expect, it, vi } from 'vitest'

const written: string[] = []
vi.mock('../keptFile', () => ({ writeKept: async (id: string) => void written.push(id) }))

const { keepCopyOf, KEEP_AFTER_MS } = await import('../keeper')
const { ensureProjects, projectActions, projectsNow } = await import('../../projects/session')
const { normalizePlan } = await import('../../plan/model')
const { usePlan } = await import('../../plan/store')
const { garageFloor } = await import('../../plan/__tests__/fixtures')

describe('a browser that won’t save', () => {
  it('still has the project’s file written after a plan edit', async () => {
    await ensureProjects()
    expect(projectsNow().memoryOnly).toBe(true)
    const { id } = await projectActions.create({ survey: { fileName: 'garage.dxf', dxfText: '0\nEOF\n', roles: {} }, plan: normalizePlan(garageFloor()) }, 'My house')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const stop = keepCopyOf(id)
    try {
      const plan = usePlan.getState().plan!
      usePlan.setState({ plan: { ...plan, walls: plan.walls.slice(1) } })
      await projectActions.flush()
      vi.advanceTimersByTime(KEEP_AFTER_MS)
      for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r))
      expect(written).toEqual([id])
    } finally {
      stop()
      vi.useRealTimers()
    }
  })
})
