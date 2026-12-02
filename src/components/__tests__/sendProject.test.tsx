// Share › Send › Download project file says so when the file can't be made, as the menu's
// command does, instead of nothing (panels-10).

import { describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'
import type { SavedProject } from '../../lib/storage'
import { emptyPlan } from '../../plan/model'
import { useSafety } from '../../safety/store'
import { SendProject } from '../ShareSections'

// Building the file fails, as it can for a project with very large drawings.
vi.mock('../printFiles', async importOriginal => ({
  ...(await importOriginal<typeof import('../printFiles')>()),
  saveProjectFile: vi.fn(() => Promise.reject(new Error(''))),
}))

describe('Download project file', () => {
  fakePages()

  it('says the file could not be written when it fails', async () => {
    useSafety.setState({ toast: null })
    const page = fakePage()
    page.render(<SendProject plan={emptyPlan({ e: 0, n: 0, rotation: 0, ffl: 0 })} project={{} as SavedProject} onOpenProject={() => {}} />)
    const button = page.box.all().find(n => n.nodeName === 'BUTTON' && n.textContent === 'Download project file')!
    await button.click()
    await new Promise(r => setTimeout(r, 0))
    expect(useSafety.getState().toast).toMatchObject({ text: 'The project file could not be written.', error: true })
  })
})
