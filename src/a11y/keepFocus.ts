// Focus stays on the control just used. A change made in a panel (Cut slope in Design › Ground ›
// Cut and fill, a pad's Edges, a box committed) can redraw the panel round the control, and a control
// that is taken off the page and put back as a new one leaves focus on the page itself: the next
// key typed is then a plan shortcut (L for Measure, W for Wall). Here, when that happens, focus goes
// to the same control in its new place: the same panel, the same kind, the same name, the same one
// of several. A control left by a click elsewhere, or by Tab, is left alone.

import { focusLost } from './rowFocus'

/** What says which control a control is, read off the page and compared without it. */
export interface ControlMark {
  /** The panel, card or dialog it is in (its label). */
  scope: string
  tag: string
  /** Its name: its own label, its box's words, or its id. */
  name: string
  /** Which of the controls in its scope with the same tag and name it is, from 0. */
  nth: number
}

/** Of the controls on the page now, the one that is the same as the one lost: its index, or -1. */
export function sameControl(lost: ControlMark, now: ControlMark[]): number {
  if (!lost.name) return -1
  return now.findIndex(c => c.scope === lost.scope && c.tag === lost.tag && c.name === lost.name && c.nth === lost.nth)
}

const SCOPES = '.tab-panel, .float-card, .inspector, [role="dialog"]'
const CONTROLS = 'input, select, textarea, button, a[href], [tabindex]:not([tabindex="-1"])'

const words = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)

function nameOf(el: HTMLElement): string {
  const own = el.getAttribute('aria-label')
  if (own) return words(own)
  const labelled = (el as HTMLInputElement).labels?.[0]
  if (labelled) {
    // The label's own words, without the values of what it holds (a select's options).
    const copy = labelled.cloneNode(true) as HTMLElement
    copy.querySelectorAll('select, input, textarea, small').forEach(x => x.remove())
    const w = words(copy.textContent)
    if (w) return w
  }
  if (el.id) return `#${el.id}`
  return el.tagName === 'BUTTON' || el.tagName === 'A' ? words(el.textContent) : ''
}

function scopeOf(el: Element): Element | null {
  return el.closest(SCOPES)
}

function scopeName(scope: Element): string {
  return words(scope.getAttribute('aria-label') ?? scope.querySelector('h2, h3')?.textContent ?? scope.className)
}

function markOf(el: HTMLElement): ControlMark | null {
  const scope = scopeOf(el)
  if (!scope) return null
  const tag = el.tagName
  const name = nameOf(el)
  const same = [...scope.querySelectorAll<HTMLElement>(CONTROLS)].filter(c => c.tagName === tag && nameOf(c) === name)
  return { scope: scopeName(scope), tag, name, nth: Math.max(0, same.indexOf(el)) }
}

function marksNow(): { el: HTMLElement; mark: ControlMark }[] {
  const out: { el: HTMLElement; mark: ControlMark }[] = []
  for (const scope of document.querySelectorAll(SCOPES)) {
    const s = scopeName(scope)
    const seen = new Map<string, number>()
    for (const el of scope.querySelectorAll<HTMLElement>(CONTROLS)) {
      if (scopeOf(el) !== scope) continue
      const name = nameOf(el)
      const key = `${el.tagName}|${name}`
      const nth = seen.get(key) ?? 0
      seen.set(key, nth + 1)
      out.push({ el, mark: { scope: s, tag: el.tagName, name, nth } })
    }
  }
  return out
}

/** The control that has focus in a panel, while it has it, and what says which it is. */
let held: { el: HTMLElement; mark: ControlMark } | null = null

function bringBack(lost: ControlMark) {
  // After the redraw that took it away, as the panels' own focus keepers wait (two frames).
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (!focusLost()) return
      const now = marksNow()
      const i = sameControl(
        lost,
        now.map(n => n.mark),
      )
      if (i >= 0) now[i].el.focus({ preventScroll: true })
    }),
  )
}

if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  // A focused element taken off the page fires no blur in every browser: watch for it going,
  // only while a panel's control has focus.
  const watch = new MutationObserver(() => {
    if (!held || held.el.isConnected) return
    const { mark } = held
    held = null
    watch.disconnect()
    bringBack(mark)
  })
  const stop = () => {
    held = null
    watch.disconnect()
  }
  document.addEventListener(
    'focusin',
    e => {
      const el = e.target
      const mark = el instanceof HTMLElement && el.matches(CONTROLS) ? markOf(el) : null
      if (!mark) return stop()
      held = { el: el as HTMLElement, mark }
      watch.observe(document.body, { childList: true, subtree: true })
    },
    true,
  )
  document.addEventListener(
    'focusout',
    e => {
      const el = e.target
      if (!held || held.el !== el) return
      // Focus going to another control is the person's own; so is a click away, which leaves the control on the page.
      if (e.relatedTarget) return stop()
      requestAnimationFrame(() => {
        if (held && held.el === el && held.el.isConnected) stop()
      })
    },
    true,
  )
}
