// The address and the plan store keep the level and selection in step (src/shell/useRouteSync.ts).
// Going to Review, Share or a cost tab puts down a selection that isn't worked on there (AreaView,
// src/shell/AppShell.tsx), in the same flush as the route changes: the sync works from the address
// as it is by then, so it doesn't pick the selection straight back up from the link that carried it
// along (nav-phone-V-01). Back, a typed link and a link that names something else still select
// from the address. The real router (on a pretend browser tab), route sync and plan store, with
// the made-up test garage.

import { act, useEffect, useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePage, fakePages } from '../../__tests__/fakePage'
import { carriesSelection, reportsOn, tabRoute, type AppRoute } from '../../nav/route'
import { navigate, startRouter, useRouter } from '../../nav/router'
import { garageFloor } from '../../plan/__tests__/fixtures'
import { addRoof } from '../../plan/ops'
import { usePlan } from '../../plan/store'
import { useRouteSync } from '../useRouteSync'

/** A pretend browser tab: history entries that each keep their own state, Back, and typed addresses. */
function fakeTab(href: string) {
  const entries: { href: string; state: unknown }[] = [{ href, state: null }]
  let at = 0
  const events = new EventTarget()
  const resolve = (to?: string | URL | null) => (to != null && to !== '' ? new URL(String(to), entries[at].href).href : entries[at].href)
  vi.stubGlobal('history', {
    get state() {
      return entries[at].state
    },
    pushState: (s: unknown, _t: string, to?: string | URL | null) => {
      entries.splice(at + 1, Infinity, { href: resolve(to), state: s })
      at++
    },
    replaceState: (s: unknown, _t: string, to?: string | URL | null) => {
      entries[at] = { href: resolve(to), state: s }
    },
    back: () => {
      at--
      events.dispatchEvent(new Event('popstate'))
    },
  })
  vi.stubGlobal('location', {
    get href() {
      return entries[at].href
    },
    get hash() {
      return new URL(entries[at].href).hash
    },
  })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  // The page's window is the global one (fakePages): the router listens on it for Back and typed links.
  vi.stubGlobal('addEventListener', events.addEventListener.bind(events))
  vi.stubGlobal('removeEventListener', events.removeEventListener.bind(events))
  return {
    back: () => act(() => history.back()),
    /** An address typed into the bar: a new entry, then hashchange. */
    type: (hash: string) =>
      act(() => {
        entries.splice(at + 1, Infinity, { href: resolve(hash), state: null })
        at++
        events.dispatchEvent(new Event('hashchange'))
      }),
    hash: () => new URL(entries[at].href).hash,
  }
}

/**
 * What AreaView does as the route changes, as a child of the shell as it is there (so its effect
 * runs first): into another area a selection goes only where it's worked on, and a cost tab has none.
 */
function Area({ route }: { route: AppRoute }) {
  const last = useRef(route)
  useEffect(() => {
    const from = last.current
    last.current = route
    const st = usePlan.getState()
    const sel = st.selection
    if (!sel || !st.plan) return
    if (from.area === route.area && reportsOn(route) && !reportsOn(from)) return st.select(null)
    if (from.area === route.area) return
    if (!carriesSelection(from, route, sel.type)) st.select(null)
  }, [route])
  return null
}

/** The shell: the route sync in the parent, the area under it. */
function Shell() {
  useRouteSync()
  const route = useRouter(s => s.route)
  return route.kind === 'app' ? <Area route={route} /> : null
}

const selected = () => usePlan.getState().selection?.id ?? null
const go = (area: 'design' | 'review' | 'share', tab: string) => act(() => navigate(tabRoute(useRouter.getState().route, area, tab)))

describe('the selection and the address', () => {
  fakePages()
  let stop: (() => void) | null = null
  beforeEach(() => {
    usePlan.getState().load(garageFloor())
  })
  afterEach(() => {
    stop?.()
    stop = null
  })

  /** The app open at `hash`, with the shell on the page. */
  function openApp(hash: string) {
    const tab = fakeTab(`https://example.test/app/${hash}`)
    stop = startRouter()
    fakePage().render(<Shell />)
    return tab
  }

  it('puts a wall down on the way to Review, and Back to Design picks it up again', async () => {
    const tab = openApp('#/design/plan?view=plan&level=level_ground')
    await act(() => usePlan.getState().select({ type: 'wall', id: 'garage_w' }))
    expect(tab.hash()).toBe('#/design/plan?view=plan&level=level_ground&sel=garage_w')

    // Review's rail link keeps sel; Review › Checks doesn't work on a wall, so it's put down and stays down.
    await go('review', 'checks')
    expect(selected()).toBe(null)
    expect(tab.hash()).toBe('#/review/checks?view=plan&level=level_ground')

    await tab.back()
    expect(selected()).toBe('garage_w')
    expect(tab.hash()).toBe('#/design/plan?view=plan&level=level_ground&sel=garage_w')
  })

  it('puts the selection down on the way to a cost tab, even from Review › Checks', async () => {
    const tab = openApp('#/review/checks?view=plan&level=level_ground&sel=garage_w')
    expect(selected()).toBe('garage_w')
    await go('review', 'estimate')
    expect(selected()).toBe(null)
    expect(tab.hash()).toBe('#/review/estimate?view=plan&level=level_ground')
  })

  it('puts it down on the way to Share, and keeps one Design works on within Design', async () => {
    const tab = openApp('#/design/plan?view=plan&level=level_ground&sel=garage_w')
    await go('design', 'roofs')
    expect(selected()).toBe('garage_w')
    await go('share', 'plans')
    expect(selected()).toBe(null)
    expect(tab.hash()).not.toContain('sel=')
  })

  it('picks what a link names though what was picked is put down: a roof from Review › Stormwater, with a wall picked there', async () => {
    const plan = addRoof(garageFloor(), 'level_ground', [[0, 0], [10, 0], [10, 14], [0, 14]], { type: 'hip', pitch: 22.5, overhang: 0.45 })
    const roof = plan.roofs[0].id
    usePlan.getState().load(plan)
    const tab = openApp('#/review/stormwater?view=plan&level=level_ground&sel=garage_w')
    expect(selected()).toBe('garage_w')
    // The roof's button in the catchment list (src/drainage/StormwaterTab.tsx).
    await act(() => navigate({ kind: 'app', area: 'design', tab: 'roofs', view: 'plan', level: 'level_ground', sel: roof }))
    expect(selected()).toBe(roof)
    expect(tab.hash()).toBe(`#/design/roofs?view=plan&level=level_ground&sel=${roof}`)
  })

  it('still selects what a typed link names', async () => {
    const tab = openApp('#/design/plan?view=plan&level=level_ground')
    expect(selected()).toBe(null)
    await tab.type('#/review/checks?view=plan&level=level_ground&sel=east')
    expect(selected()).toBe('east')
    expect(tab.hash()).toBe('#/review/checks?view=plan&level=level_ground&sel=east')
  })
})

