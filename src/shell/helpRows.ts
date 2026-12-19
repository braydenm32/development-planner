// Help's rows (src/shell/HelpMenu.tsx): the Help button's menu on a computer, a group in the project
// menu on a phone. Each runs a Help entry's action in src/nav/menu.ts, so search and this menu agree.

import type { IconName } from '../nav/icons'
import type { ActionId } from '../nav/menu'
import { isTouch } from '../phone/words'

export interface HelpRow {
  /** The menu entry it runs (src/nav/menu.ts), so search and this menu do the same thing. */
  id: string
  label: string
  icon: IconName
  action: ActionId
}

/** Help's rows, in order. Each is a menu entry's action; search shows these entries as being in Help. */
export const HELP_ROWS: HelpRow[] = [
  { id: 'guide', label: 'Getting started', icon: 'list', action: 'guide' },
  { id: 'cmd-first-house', label: 'Guide me through a first house', icon: 'steps', action: 'first-house' },
  { id: 'glossary', label: 'Words explained', icon: 'list', action: 'glossary' },
  { id: 'keyboard-shortcuts', label: 'Keyboard shortcuts', icon: 'list', action: 'keyboard-help' },
  { id: 'plan-hints', label: 'Show tips again', icon: 'plan', action: 'plan-tips' },
  { id: 'speed', label: 'Speed', icon: 'sliders', action: 'speed' },
  { id: 'whats-moved', label: 'What has moved', icon: 'list', action: 'moved' },
]

/** The rows for this device: a touch screen has no keys to list (PH-13). */
export const helpRows = (touch = isTouch()): HelpRow[] => HELP_ROWS.filter(r => !(touch && r.action === 'keyboard-help'))

