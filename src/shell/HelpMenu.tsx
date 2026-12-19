// Help: one short menu for what had no button (SHELL-4), with the two settings that work in
// every area, Keyboard shortcuts and Speed (DRAW-7). On a computer it is the Help button at the
// foot of the area rail; a phone has no rail, so the same rows are a group in the project menu.

import { useEffect, useEffectEvent, useRef, type KeyboardEvent } from 'react'
import { Icon, type IconName } from '../nav/icons'
import type { ActionId } from '../nav/menu'
import { useModal } from '../nav/useModal'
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
]

/** The rows for this device: a touch screen has no keys to list (PH-13). */
export const helpRows = (touch = isTouch()): HelpRow[] => HELP_ROWS.filter(r => !(touch && r.action === 'keyboard-help'))

/** The rows as menu items, for the Help button's menu and the project menu's Help group. */
export function HelpItems({ run, onRun }: { run: (a: ActionId) => void; onRun: () => void }) {
  return (
    <>
      {helpRows().map(r => (
        <button
          key={r.id}
          data-item={`help-${r.id}`}
          className="menu-item"
          onClick={() => {
            onRun()
            run(r.action)
          }}
        >
          <Icon name={r.icon} size={16} />
          <span>{r.label}</span>
        </button>
      ))}
    </>
  )
}

/** The Help button at the foot of the area rail, and its menu. */
export function HelpButton({ open, onOpenChange, run }: { open: boolean; onOpenChange: (open: boolean) => void; run: (a: ActionId) => void }) {
  const button = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  // Tab stays in the menu, Esc closes it and focus goes back to its button (src/nav/useModal.ts).
  useModal(pop, open, () => onOpenChange(false), { focus: 'none', returnTo: button })
  useEffect(() => {
    if (open) pop.current?.querySelector<HTMLElement>('[data-item]')?.focus()
  }, [open])
  // Close on a press outside: one listener while the menu is open.
  const close = useEffectEvent(() => onOpenChange(false))
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!pop.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close()
    }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [open])
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const items = [...(pop.current?.querySelectorAll<HTMLElement>('button[data-item]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
    e.preventDefault()
  }
  return (
    <div className="rail-help">
      <button ref={button} className={`help-button${open ? ' on' : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => onOpenChange(!open)}>
        <Icon name="help" size={20} />
        <span>Help</span>
      </button>
      {open && (
        <div ref={pop} className="menu-pop help-pop" role="dialog" aria-label="Help" data-overlay onKeyDown={onKey}>
          <HelpItems run={run} onRun={() => onOpenChange(false)} />
        </div>
      )}
    </div>
  )
}
