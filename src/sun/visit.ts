// Site › Sun is the sun's home, so opening it lights the 3D view by the sun, and leaving it puts the
// light back as it was (SHELL-6), unless the sun was switched while there (the tab's tick, the Sun
// button or the card's ×), which is kept. The sun's shadows are the costliest 3D light, so a visit
// must not leave them on in every 3D view afterwards. A visit lasts while the route is Site › Sun,
// not while the panel shows: a phone folds the panel away to bring up the card with the day and time.

import { useEffect } from 'react'
import type { Route } from '../nav/route'
import { useRouter } from '../nav/router'
import { useSun } from './store'

const isSunTab = (r: Route) => r.kind === 'app' && r.area === 'site' && r.tab === 'sun'
const here = () => isSunTab(useRouter.getState().route)

let end: (() => void) | null = null

/** At Site › Sun (again): the sun on, once a visit. Returns what to call when the part of it that asked goes. */
export function visitSun(): () => void {
  if (!end) {
    const was = useSun.getState().on
    let switched = false
    useSun.getState().setOn(true)
    const unSun = useSun.subscribe((s, prev) => {
      if (s.on !== prev.on) switched = true
    })
    const unRoute = useRouter.subscribe(() => !here() && end?.())
    end = () => {
      end = null
      unSun()
      unRoute()
      if (!switched) useSun.getState().setOn(was)
    }
  }
  return () => {
    if (!here()) end?.()
  }
}

/** For the 3D view's card: a visit counts from the moment the route is there, even with the panel still folded (a phone's, in 3D). */
export function useSunVisit() {
  const there = useRouter(s => isSunTab(s.route))
  useEffect(() => (there ? visitSun() : undefined), [there])
}
