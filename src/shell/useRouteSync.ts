// Keeps the route's level and selection and the plan store in step, so reload and Back
// restore what was being drawn on and what was selected.
//   route → store: once the plan loads, and whenever Back, Forward or a typed link changes them
//   store → route: replaceState as the level or selection changes (no new history entry)

import { useEffect, useRef } from 'react'
import { navigate, useRouter } from '../nav/router'
import { usePlan } from '../plan/store'
import { findSelection } from './selection'

export function useRouteSync() {
  const route = useRouter(s => s.route)
  const loaded = usePlan(s => !!s.plan)
  // Until the route has been applied to a freshly loaded plan, the store's defaults mustn't overwrite it.
  const applied = useRef(false)
  // What the address had selected when this last ran.
  const lastSel = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!loaded) {
      applied.current = false
      lastSel.current = undefined
      return
    }
    // The address as it is now, not as this render saw it: going to another area puts down a
    // selection it doesn't work on (AreaView, whose effects run before this one) and takes sel out
    // of the address, and a link that only carried it along mustn't pick it straight back up. A
    // link that names something else (Go to fix, Back, a typed link) still picks that.
    const now = useRouter.getState().route
    if (now.kind !== 'app') return
    const named = route.kind === 'app' ? route.sel : undefined
    const sel = named !== lastSel.current ? named : now.sel
    const st = usePlan.getState()
    const plan = st.plan!
    const found = sel ? findSelection(plan, sel) : null
    const routeLevel = now.level && plan.levels.some(l => l.id === now.level) ? now.level : st.activeLevel
    // The sketch, painted ground and outdoor areas show on every level, so they're picked on the level the address names.
    const level = found && found.sel.type !== 'sketch' && found.sel.type !== 'grade' && found.sel.type !== 'land' && found.sel.type !== 'area' ? found.level : routeLevel
    if (level !== st.activeLevel) st.setActiveLevel(level)
    if ((usePlan.getState().selection?.id ?? null) !== (found?.sel.id ?? null)) st.select(found?.sel ?? null)
    applied.current = true
    // Tidy the address: the level always shows, and a level or selection the plan doesn't have drops out.
    const s = usePlan.getState()
    lastSel.current = s.selection?.id
    if (now.level !== s.activeLevel || now.sel !== s.selection?.id) navigate({ ...now, level: s.activeLevel, sel: s.selection?.id }, { replace: true })
  }, [route, loaded])

  useEffect(
    () =>
      usePlan.subscribe((s, prev) => {
        if (!applied.current || !s.plan) return
        if (s.activeLevel === prev.activeLevel && s.selection === prev.selection) return
        const r = useRouter.getState().route
        if (r.kind !== 'app') return
        if (r.level === s.activeLevel && r.sel === s.selection?.id) return
        navigate({ ...r, level: s.activeLevel, sel: s.selection?.id }, { replace: true })
      }),
    [],
  )
}
