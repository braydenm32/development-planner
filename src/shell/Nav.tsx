// The areas (side rail on a desktop, bottom bar on a phone) and the current area's tabs,
// all rendered from the menu. Each is a real link to its route, so Back, reload and
// "open in new tab" all work; a plain click goes there without reloading.

import { useEffect, type ReactNode, type RefObject } from 'react'
import { CommentsBadge } from '../comments/OwnerComments'
import { useNewComments } from '../comments/hooks'
import { useRouter } from '../nav/router'
import { Icon, Logo } from '../nav/icons'
import { AREAS, areaById, MORE } from '../nav/menu'
import { PROJECTS, tabRoute, type AppRoute, type Route } from '../nav/route'
import { linkTo, type Go } from './links'
import { startAt } from './overflow'
import { ScrollCue } from './ScrollCue'
import { usePhone } from '../phone/device'

/** The areas, as the side rail or the phone's bottom bar. */
/** `foot` sits at the foot of the rail (the Help button); the phone's bottom bar has no room for one. */
export function AreaNav({ route, go, variant, foot }: { route: Route; go: Go; variant: 'rail' | 'bottom'; foot?: ReactNode }) {
  const comments = useNewComments() > 0
  return (
    <nav className={variant === 'rail' ? 'area-rail' : 'bottom-bar'} aria-label="Areas">
      {variant === 'rail' && (
        <a className="rail-logo" {...linkTo(PROJECTS, go)} title="All projects" aria-label="Contour & Gable: all projects">
          <Logo size={26} />
        </a>
      )}
      {AREAS.map(a => {
        const on = route.kind === 'app' && route.area === a.id
        // With new comments, Share opens at their list (SHARE-10).
        const link = a.id === 'share' && comments ? toComments(route, go) : linkTo(tabRoute(route, a.id, a.defaultTab), go)
        return (
          <a key={a.id} className={`area-link${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} {...link}>
            <Icon name={a.icon!} size={variant === 'rail' ? 20 : 22} />
            <span>{a.label}</span>
            {a.id === 'share' && <CommentsBadge keep />}
          </a>
        )
      })}
      {variant === 'rail' && foot}
    </nav>
  )
}

/** A link to Share › Send and comments at its list of comments, which opens, scrolls into view and flashes (src/nav/foldFocus.ts). */
function toComments(route: Route, go: Go) {
  return linkTo({ ...tabRoute(route, 'share', 'send'), item: 'comments' }, to => {
    go(to)
    useRouter.setState({ focus: 'comments' })
  })
}

/** The room the "+2 tabs" at the end of the tabs takes (shell.css's .scroll-arrow.menu). */
const MORE_W = 76

/** The current area's tabs, ending in More. Where they don't all fit, the ones that would be cut off hide behind an arrow. */
export function TabBar({ route, go }: { route: AppRoute; go: Go }) {
  // The tabs that don't fit, on a computer or a phone, are listed by name under the "+2 tabs" at the end:
  // the bar never scrolls sideways.
  const phone = usePhone()
  const area = areaById(route.area)!
  const hiddenTabs = (hidden: boolean[], close: () => void) => {
    const rows = [...area.tabs.map(t => ({ id: t.id, label: t.label as ReactNode })), ...(area.more.items.length > 0 ? [{ id: MORE, label: area.more.label as ReactNode }] : [])]
    // On a phone the list is every tab, in the same order whichever is open (SHELL-11); on a computer, the hidden ones.
    return rows.map((t, i) => {
      if (!hidden[i] && !phone) return null
      const link = linkTo(tabRoute(route, area.id, t.id), go)
      return (
        <a
          key={t.id}
          className="cue-item"
          aria-current={route.tab === t.id ? 'page' : undefined}
          href={link.href}
          onClick={e => {
            link.onClick(e)
            close()
            // The keyboard carries on from the tab just opened, now in the bar.
            if (e.defaultPrevented) requestAnimationFrame(() => document.querySelector<HTMLElement>('.tab-bar .tab.on')?.focus())
          }}
        >
          {t.label}
        </a>
      )
    })
  }
  return <ScrollCue className="tab-cue" label="tabs" keep=".tab.on" menu={hiddenTabs} render={ref => <Tabs route={route} go={go} bar={ref} phone={phone} />} />
}

function Tabs({ route, go, bar, phone }: { route: AppRoute; go: Go; bar: RefObject<HTMLElement | null>; phone: boolean }) {
  const area = areaById(route.area)!
  const comments = useNewComments() > 0
  // Keep the open tab in sight, clear of the "+2 tabs": the row starts at a tab's edge, as far back as
  // still shows the open tab. Again when the bar narrows (a phone's Edit brings Undo and Redo in beside it, AP-20)
  // and when new comments put their count on a tab, which widens it.
  useEffect(() => {
    const el = bar.current
    const on = el?.querySelector<HTMLElement>('.tab.on')
    if (!el || !on) return
    const fit = () => {
      const kids = [...el.children] as HTMLElement[]
      const items = kids.map(k => ({ left: k.offsetLeft, right: k.offsetLeft + k.offsetWidth }))
      el.scrollTo({ left: el.scrollWidth <= el.clientWidth + 1 ? 0 : startAt(items, kids.indexOf(on), el.clientWidth - MORE_W) })
    }
    fit()
    if (!phone || typeof ResizeObserver === 'undefined') return
    let width = el.clientWidth
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      fit()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [route.area, route.tab, bar, phone, comments])
  return (
    <nav className="tab-bar" aria-label={`${area.label} tabs`} ref={bar}>
      {area.tabs.map(t => {
        const on = route.tab === t.id
        return (
          <a key={t.id} className={`tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} {...(area.id === 'share' && t.id === 'send' && comments ? toComments(route, go) : linkTo(tabRoute(route, area.id, t.id), go))}>
            <span className="tab-name">{t.label}</span>
            {area.id === 'share' && t.id === 'send' && <CommentsBadge />}
          </a>
        )
      })}
      {area.more.items.length > 0 && (
        <a className={`tab more${route.tab === MORE ? ' on' : ''}`} aria-current={route.tab === MORE ? 'page' : undefined} {...linkTo(tabRoute(route, area.id, MORE), go)}>
          <Icon name={area.more.icon} size={15} />
          {area.more.label}
        </a>
      )}
    </nav>
  )
}
