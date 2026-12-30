// Review › Checks while a change is still being worked out: the verdict on show is the old plan's,
// so it dims and says it's busy, as the strip along the top does (review-18).

import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { exampleProjectText } from '../../example/exampleProject'
import { useHeld } from '../../plan/settled'
import { usePlan } from '../../plan/store'
import { readSite } from '../../safety/files'
import { parseProjectFile } from '../../share/project'
import { loadParts } from '../lazily'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)

vi.mock('../useSite', () => ({
  useLoaded: () => ({ plan: usePlan.getState().plan, survey, terrain, earth: null }),
  pickTool: () => {},
}))
const { ChecksTab } = await import('../tabs/ChecksTab')

beforeAll(loadParts)
afterAll(() => Object.assign(useHeld.getInitialState(), { plan: null }))

const tab = (held: boolean) => {
  usePlan.getState().load(opened.plan)
  Object.assign(usePlan.getInitialState(), usePlan.getState())
  Object.assign(useHeld.getInitialState(), { plan: held ? opened.plan : null })
  return renderToStaticMarkup(<ChecksTab />)
}

it('dims the verdict while the new one is worked out, and not after', () => {
  expect(tab(true)).toMatch(/class="checks-verdict updating"[^>]*aria-busy="true"/)
  const after = tab(false)
  expect(after).toContain('class="checks-verdict"')
  expect(after).not.toMatch(/checks-verdict[^>]*aria-busy/)
})
