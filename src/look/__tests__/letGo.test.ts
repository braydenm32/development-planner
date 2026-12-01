// The 3D view kept behind the plan is let go after a while unseen (src/look/letGo.ts).

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LET_GO_AFTER_MS, letGoIn } from '../letGo'

describe('letting go of the kept 3D view', () => {
  it('waits five minutes unseen behind the plan', () => {
    expect(LET_GO_AFTER_MS).toBe(5 * 60 * 1000)
    expect(letGoIn(true, false)).toBe(LET_GO_AFTER_MS)
  })

  it('never lets go while the 3D view is on screen, or when none is kept', () => {
    expect(letGoIn(true, true)).toBeNull()
    expect(letGoIn(false, false)).toBeNull()
    expect(letGoIn(false, true)).toBeNull()
  })

  it('is what the app times the kept view by, and letting go unmounts it', () => {
    const app = readFileSync('src/App.tsx', 'utf8')
    expect(app).toMatch(/const letGo = letGoIn\(keep3d, mode === '3d'\)/)
    expect(app).toMatch(/setTimeout\(\(\) => setSeen3d\(null\), letGo\)/)
    // The scene is mounted only while it is on screen or kept: let go, it is unmounted and disposed.
    expect(app).toMatch(/const scene3d = mode === '3d' \|\| keep3d/)
  })
})
