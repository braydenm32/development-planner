// A fold in a tab's panel that a link or a search result can open (FL-11): search lands on the
// tab with the router's focus set to the fold's id (an entry's `at` of `area/tab/fold`, see
// TAB_FOLDS in ./menu.ts), and the fold opens itself, scrolls into view and flashes, as More's
// items do. More's own items are opened by MorePanel (src/shell/AppShell.tsx).

import { useEffect, useRef } from 'react'
import { useRouter } from './router'

/**
 * Opens the fold `id` when the router's focus names it: `open` unfolds it, then it scrolls into
 * view, flashes and takes the keyboard on its summary. Returns the ref for the fold's element.
 */
export function useFoldFocus<T extends HTMLElement = HTMLDetailsElement>(id: string, open: () => void) {
  const ref = useRef<T>(null)
  const focus = useRouter(s => s.focus)
  const opener = useRef(open)
  useEffect(() => {
    opener.current = open
  })
  useEffect(() => {
    if (focus !== id) return
    opener.current()
    useRouter.setState({ focus: null })
    // After the fold has drawn open. (Not cleared when the focus goes back to null just above.)
    setTimeout(() => {
      const el = ref.current
      if (!el) return
      // Asked for one box in the fold (a rate, from the estimate): it is in view and ready to type in, so the fold leaves it there.
      const at = document.activeElement
      if (at instanceof HTMLInputElement && el.contains(at)) return
      el.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
      el.classList.remove('flash')
      void el.offsetWidth
      el.classList.add('flash')
      el.querySelector<HTMLElement>('summary, h3, button')?.focus({ preventScroll: true })
    }, 0)
  }, [focus, id])
  return ref
}
