// What screen readers are told when something changes without focus moving (AX-16): the tool, the
// selection and where its details are, the results after an edit, saving stopping, search counts.

import { act, useEffect } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { Announcer } from '../Announcer'
import { announce, resultCountWords, resultsWords, saveWords, selectionName, selectionWords, toolWords, useAnnounce, type ResultFacts } from '../announce'

const CALM: ResultFacts = { checks: 'CDC checks: Nothing to fix', balance: null, batters: null, site: 0 }

/** A page with the live region (or more) on it; said() is what the region says once the things said together have gone out. */
function page() {
  const p = fakePage()
  return {
    ...p,
    said: async () => {
      await act(() => vi.advanceTimersByTime(200))
      return p.text().trim()
    },
  }
}

/** Something else on the page that says its words as it changes, as the shell's parts do. */
function Says({ text }: { text: string }) {
  useEffect(() => announce(text), [text])
  return null
}

describe('the live region', () => {
  beforeEach(() => useAnnounce.setState({ n: 0, queue: [] }))

  it('is one polite status region, there before anything is said', () => {
    const html = renderToStaticMarkup(<Announcer />)
    expect(html).toMatch(/<div class="a11y-hidden" role="status" aria-live="polite" aria-atomic="true"[^>]*><\/div>/)
  })

  it('counts each thing said, so the same words twice are two announcements', () => {
    announce('Wall tool')
    announce('Wall tool')
    expect(useAnnounce.getState()).toEqual({ n: 2, queue: [{ n: 1, text: 'Wall tool' }, { n: 2, text: 'Wall tool' }] })
    announce('   ')
    expect(useAnnounce.getState().n).toBe(2)
  })

  it('keeps only the last few waiting where there is no live region (the shared view)', () => {
    for (let i = 1; i <= 50; i++) announce(`Thing ${i}`)
    const { n, queue } = useAnnounce.getState()
    expect(n).toBe(50)
    expect(queue.length).toBeLessThanOrEqual(8)
    expect(queue.at(-1)).toEqual({ n: 50, text: 'Thing 50' })
  })

  // nav-phone-03, nav-phone-V-02: run with react-dom and its effects, as in the app.
  describe('mounted', () => {
    fakePages()
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it('says two things said at once, not just the last', async () => {
      const p = page()
      await p.render(<Announcer />)
      await act(() => {
        announce('Checks, Review')
        announce('Nothing selected.')
      })
      expect(await p.said()).toBe('Checks, Review. Nothing selected.')
    })

    it('says each thing once when another part speaks as the region looks', async () => {
      const p = page()
      const shell = (text: string) => (
        <>
          <Says text={text} />
          <Announcer />
        </>
      )
      await p.render(shell(''))
      await act(() => {
        announce('First thing')
        void p.render(shell('Second thing'))
      })
      expect(await p.said()).toBe('First thing. Second thing.')
    })

    it('does not say again, when it comes back, what was said before it went', async () => {
      const p = page()
      await p.render(<Announcer />)
      await act(() => announce('External wall selected. Its details are in the Selection panel.'))
      expect(await p.said()).toBe('External wall selected. Its details are in the Selection panel.')
      // Off to All projects: no region there.
      await p.unmount()
      announce('Width set to 4000 mm.')
      const back = page()
      await back.render(<Announcer />)
      expect(await back.said()).toBe('')
      await act(() => announce('Plan, Design'))
      expect(await back.said()).toBe('Plan, Design.')
    })
  })
})

describe('what is said', () => {
  it('names the tool picked up as its button does', () => {
    expect(toolWords('wall')).toBe('Wall tool')
    expect(toolWords('opening')).toBe('Opening (no door) tool')
    expect(toolWords('select')).toBe('Select tool')
  })

  it('names a selection and says where its details are', () => {
    const plan = garageFloor()
    expect(selectionWords(plan, { type: 'room', id: 'r1' }, 0, false)).toBe('Garage selected. Its details are in the Selection panel.')
    expect(selectionName(plan, { type: 'wall', id: 'hall_w' })).toBe('Internal wall')
    expect(selectionName(plan, { type: 'opening', id: 'office_window' })).toBe('Window')
    expect(selectionName(plan, { type: 'area', id: 'a1' })).toBe('Patio')
    expect(selectionWords(plan, { type: 'wall', id: 'south' }, 2, true)).toBe('3 things selected. They move and delete together.')
  })

  it('says a selection was put down, and nothing when there was none', () => {
    const plan = garageFloor()
    expect(selectionWords(plan, null, 0, true)).toBe('Nothing selected.')
    expect(selectionWords(plan, null, 0, false)).toBe('')
  })

  it('says the results that changed after an edit, with what the checks were', () => {
    const after: ResultFacts = { checks: 'CDC checks: 6 to fix', balance: 'Out of balance, 160.7 m³ to bring in', batters: 'the east boundary', site: 0 }
    expect(resultsWords(CALM, after)).toBe('CDC checks: 6 to fix. It was Nothing to fix. Out of balance, 160.7 m³ to bring in. Earth slopes (batters) cross the east boundary.')
    expect(resultsWords(after, after)).toBe('')
  })

  it('says a warning has gone when it has', () => {
    const before: ResultFacts = { checks: 'CDC checks: 6 to fix', balance: 'Out of balance, 160.7 m³ to bring in', batters: 'the east boundary', site: 2 }
    expect(resultsWords(before, { ...before, balance: null, batters: null, site: 0 })).toBe('The cut and fill are back in balance. The earth slopes no longer cross a boundary. Site: nothing left to check.')
  })

  it('speaks up when saving stops and when it works again, and stays quiet for routine saves', () => {
    const saved = { label: 'Saved in this browser', detail: 'Saved in this browser at 2:14 pm.' }
    const trouble = { label: 'Not saved yet', detail: 'The last change didn’t save. It’s kept and will be tried again.' }
    expect(saveWords(saved, trouble)).toBe(trouble.detail)
    expect(saveWords(trouble, saved)).toBe('Saving works again: saved in this browser.')
    expect(saveWords(saved, saved)).toBe('')
    expect(saveWords(null, saved)).toBe('')
    expect(saveWords({ label: 'Saved' }, { label: 'Offline', detail: 'Offline. Changes are kept on this device.' })).toBe('Offline. Changes are kept on this device.')
  })

  it('counts search results in words', () => {
    expect([0, 1, 12].map(resultCountWords)).toEqual(['No results', '1 result', '12 results'])
  })
})

describe('typed edits and undo, said (final check, problem 7)', () => {
  it('says the value a box kept, in its unit', async () => {
    const { typedWords } = await import('../announce')
    expect(typedWords('Length', '9000', 'mm')).toBe('Length set to 9000 mm.')
    expect(typedWords('Floor level', '45.34', 'RL')).toBe('Floor level set to RL 45.34.')
    expect(typedWords('Batter slope', '2.00', ':1')).toBe('Batter slope set to 2.00:1.')
  })

  it('names the step undone or redone', async () => {
    const { undoWords } = await import('../../shell/undoTarget')
    expect(undoWords({ what: 'move wall', area: 'design', tab: 'plan' }, 'Undone')).toBe('Undone: move wall.')
    expect(undoWords(null, 'Redone')).toBe('Redone.')
  })
})
