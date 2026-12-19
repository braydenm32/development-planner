// The plan's Key has a row for a plan picture laid under the plan, only when there is one (SITE-10).

import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { DrawingsKey } from '../DrawingsKey'
import { emptySiteData, useSiteStore, type Overlay } from '../store'

const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const overlay = (id: string, name: string, visible = true): Overlay => ({
  id,
  name,
  kind: 'image',
  page: 1,
  width: 100,
  height: 100,
  pxPerUnit: 1,
  scale: null,
  transform: [1, 0, 0, 1, 0, 0] as unknown as Overlay['transform'],
  aligned: true,
  opacity: 0.6,
  visible,
  locked: false,
  include: false,
  vector: false,
  added: [],
})
// Rendered on the server, a store is read as it started: set that too.
const withOverlays = (overlays: Overlay[]) => {
  useSiteStore.setState({ data: { ...emptySiteData(), overlays } })
  Object.assign(useSiteStore.getInitialState(), useSiteStore.getState())
}

afterEach(() => withOverlays([]))

describe('the plan picture in the plan’s Key', () => {
  it('is not there when the project has no drawing', () => {
    withOverlays([])
    expect(renderToStaticMarkup(<DrawingsKey />)).toBe('')
  })
  it('hides, fades and lines up the one plan picture', () => {
    withOverlays([overlay('a', 'Builder plan.jpg')])
    const html = renderToStaticMarkup(<DrawingsKey />)
    expect(words(html)).toBe('Plan picture Line up')
    expect(html).toContain('type="range"')
    expect(html).toContain('checked')
  })
  it('names each when there are several, and a hidden one shows only its tick', () => {
    withOverlays([overlay('a', 'Ground floor.pdf'), overlay('b', 'Upstairs.pdf', false)])
    expect(words(renderToStaticMarkup(<DrawingsKey />))).toBe('Ground floor.pdf Line up Upstairs.pdf')
  })
})
