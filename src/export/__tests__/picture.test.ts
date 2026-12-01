// The Picture button under the plan (and in 3D) says it saved, by the file's name, as every
// download does: it used to save with no sign that anything had happened.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { useSafety } from '../../safety/store'

const saved: string[] = []
vi.mock('../../lib/download', () => ({ saveFile: (name: string) => saved.push(name), savesElsewhere: () => false }))
vi.mock('../snapshot', () => ({ has3dView: () => true, view3dPicture: async () => new Uint8Array([1, 2, 3]), planPicture: async () => new Uint8Array([1]) }))

const { pictureName, savePicture } = await import('../files')

describe('saving a picture', () => {
  beforeEach(() => {
    saved.length = 0
    useSafety.setState({ toast: null })
  })

  it('says it was downloaded, by its name', async () => {
    const plan = { ...garageFloor(), name: 'Test house' }
    expect(await savePicture(plan, '3d')).toBeNull()
    expect(saved).toEqual([pictureName(plan, '3d')])
    expect(pictureName(plan, '3d')).toMatch(/^test-house.*-3d\.png$/i)
    expect(useSafety.getState().toast?.text).toBe(`Downloaded ${pictureName(plan, '3d')}`)
  })
})
