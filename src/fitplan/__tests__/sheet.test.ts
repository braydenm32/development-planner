// Opening a builder's plan PDF takes a moment: a second one dropped in meanwhile (or the sheet
// closed) wins, and what the first finds is dropped and its pictures freed, never mixed in.
// The PDF reading is stood in for, finishing in whatever order the test says.

import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PlanPage, PlanPdf } from '../pdf'
import { chooseFile, closeFitSheet, useFit } from '../store'

/** A promise the test settles when it likes. */
function later<T>() {
  let settle!: (v: T) => void
  const p = new Promise<T>(r => (settle = r))
  return { p, settle }
}

const opening = new Map<string, ReturnType<typeof later<PlanPdf>>>()
const pages = new Map<string, ReturnType<typeof later<PlanPage>>>()
vi.mock('../pdf', () => ({
  openPlanPdf: (f: File) => {
    const d = later<PlanPdf>()
    opening.set(f.name, d)
    return d.p
  },
  readPlanPage: (pdf: PlanPdf) => {
    const d = later<PlanPage>()
    pages.set(pdf.name, d)
    return d.p
  },
}))

const pdfOf = (name: string): PlanPdf => ({ name, bytes: new Uint8Array(), pages: [{ page: 1, url: `blob:${name}-thumb`, title: 'Floor Plan', floorPlan: true }] })
const pageOf = (name: string) => ({ page: 1, url: `blob:${name}-page`, vector: { width: 840, height: 594, texts: [], paths: [], imageCover: 0 } }) as unknown as PlanPage
const tick = () => new Promise(r => setTimeout(r, 0))

afterEach(() => {
  vi.restoreAllMocks()
  closeFitSheet()
  useFit.setState({ name: '' })
})

describe('opening a builder’s plan PDF', () => {
  it('keeps the last one dropped in, whichever finishes first, and frees the other’s pictures', async () => {
    const freed = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    void chooseFile(new File([], 'acacia.pdf'))
    void chooseFile(new File([], 'banksia.pdf'))
    opening.get('banksia.pdf')!.settle(pdfOf('banksia.pdf'))
    await tick()
    opening.get('acacia.pdf')!.settle(pdfOf('acacia.pdf'))
    await tick()
    // Before, the acacia PDF came in over the banksia one here.
    expect(useFit.getState().pdf?.name).toBe('banksia.pdf')
    expect(pages.has('acacia.pdf')).toBe(false)
    pages.get('banksia.pdf')!.settle(pageOf('banksia'))
    await tick()
    const s = useFit.getState()
    expect(s.pdf?.name).toBe('banksia.pdf')
    expect(s.page?.url).toBe('blob:banksia-page')
    expect(s.name).toBe('Banksia')
    expect(freed.mock.calls.map(c => c[0])).toEqual(['blob:acacia.pdf-thumb'])
  })

  it('drops a page that comes in after the sheet closed', async () => {
    const freed = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    void chooseFile(new File([], 'wattle.pdf'))
    opening.get('wattle.pdf')!.settle(pdfOf('wattle.pdf'))
    await tick()
    closeFitSheet()
    pages.get('wattle.pdf')!.settle(pageOf('wattle'))
    await tick()
    expect(useFit.getState()).toMatchObject({ pdf: null, page: null, busy: null })
    expect(freed.mock.calls.map(c => c[0])).toEqual(['blob:wattle.pdf-thumb', 'blob:wattle-page'])
  })
})
