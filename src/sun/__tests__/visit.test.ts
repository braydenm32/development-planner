// Site › Sun lights the 3D view by the sun while the route is there, folded panel or not.

import { afterEach, describe, expect, it } from 'vitest'
import { areaRoute } from '../../nav/route'
import { useRouter } from '../../nav/router'
import { useSun } from '../store'
import { visitSun } from '../visit'

const go = (area: 'site' | 'design', tab: string) => useRouter.setState({ route: areaRoute(area, tab) })
const on = () => useSun.getState().on

describe('a visit to Site › Sun', () => {
  afterEach(() => {
    go('design', 'plan')
    useSun.getState().setOn(false)
  })

  it('keeps the sun on when a phone folds the panel away, and puts it back on leaving', () => {
    go('site', 'sun')
    const folded = visitSun()
    expect(on()).toBe(true)
    folded()
    expect(on()).toBe(true)
    // Opened again: the same visit.
    visitSun()()
    go('design', 'plan')
    expect(on()).toBe(false)
  })

  it('keeps a sun switched off on the card off, and one that was on before on', () => {
    useSun.getState().setOn(true)
    go('site', 'sun')
    visitSun()
    useSun.getState().setOn(false)
    go('design', 'plan')
    expect(on()).toBe(false)

    useSun.getState().setOn(true)
    go('site', 'sun')
    visitSun()
    go('design', 'plan')
    expect(on()).toBe(true)
  })
})
