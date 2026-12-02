// Enter in a small form with one obvious button presses that button, as Enter in a web form does:
// on a choice (a radio button or a tick box) or in a box typed into, in a sheet such as the file
// review ("Open as a new project") or the survey's columns. Enter on a button still presses that
// button, a list still opens its choices, and a box for several lines still takes a new line.

import type { KeyboardEvent } from 'react'

/** Inputs Enter leaves alone: they're buttons themselves, or open a picker of their own. */
const OWN_ENTER = new Set(['button', 'submit', 'reset', 'file', 'color', 'range', 'image'])

/** The sheet's onKeyDown: Enter in one of its inputs presses its primary button, when that can be pressed. */
export function enterSubmits(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing || e.defaultPrevented) return
  const t = e.target as HTMLElement
  if (t.tagName !== 'INPUT' || OWN_ENTER.has((t as HTMLInputElement).type)) return
  const primary = e.currentTarget.querySelector<HTMLButtonElement>('button.primary:not(:disabled)')
  if (!primary) return
  e.preventDefault()
  primary.click()
}
