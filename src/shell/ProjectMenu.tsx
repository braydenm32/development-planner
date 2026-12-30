// The project menu at the right of the top bar: Projects, This project (its name, survey and
// where it's saved), Files and About, each under a small heading. Rendered from the menu config.

import { Fragment, useEffect, useEffectEvent, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { CloudMenuItem } from '../cloud/CloudCard'
import { LocalSaveLine } from '../cloud/LocalSave'
import { TextField } from '../components/fields'
import { InstallItem } from '../offline/InstallItem'
import { CheckUpdatesButton } from '../desktop/DesktopPanel'
import { Icon } from '../nav/icons'
import { useModal } from '../nav/useModal'
import { HOMES, type ActionId } from '../nav/menu'
import { usePlan } from '../plan/store'
import { projectTitle } from '../share/project'
import { usePhone } from '../phone/device'
import { useShell } from './context'
import { HelpItems } from './HelpMenu'
import { PROJECT_MENU_GROUPS } from './projectMenuGroups'

const ITEMS = HOMES.find(h => h.id === 'project-menu')!.items

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** An item to focus when the menu opens (from ⌘K). */
  focusItem: string | null
  /** The item asked for isn't in this menu here (Install, where the browser can't; Check for updates, on the website). */
  onMissing: () => void
  run: (a: ActionId) => void
}

export function ProjectMenu({ open, onOpenChange, focusItem, onMissing, run }: Props) {
  const { project } = useShell()
  const plan = usePlan(s => s.plan)
  const button = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const title = plan ? projectTitle(plan) : project.fileName
  // A phone's top bar has no room for Check everything: it leads the menu there instead.
  const phone = usePhone()

  // Tab stays in the menu, Esc closes it wherever focus is, and focus goes back to its button (src/nav/useModal.ts).
  useModal(pop, open, () => onOpenChange(false), { focus: 'none', returnTo: button })
  // Focus the asked-for item, or the first, when the menu opens: only then, so a rename that redraws
  // the frame (a new onOpenChange) leaves the focus in the name box rather than on the first item.
  const missing = useEffectEvent(onMissing)
  useEffect(() => {
    if (!open) return
    const el = pop.current
    if (focusItem && !el?.querySelector(`[data-item="${focusItem}"]`)) return missing()
    const target = (focusItem && el?.querySelector<HTMLElement>(`[data-item="${focusItem}"]`)) || el?.querySelector<HTMLElement>('[data-item]')
    const focusable = target?.matches('button, input') ? target : target?.querySelector<HTMLElement>('input, button')
    focusable?.focus()
    if (focusItem) target?.classList.add('flash')
  }, [open, focusItem])
  // Close on a click outside: one listener while the menu is open, not one per redraw.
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
    if ((e.target as HTMLElement).tagName === 'INPUT') return
    const items = [...(pop.current?.querySelectorAll<HTMLElement>('button[data-item], [data-item] input') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]
    next?.focus()
    e.preventDefault()
  }

  return (
    <div className="project-menu">
      <button
        ref={button}
        className="project-button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
        // The full name on hover, where the button cuts it short (U12).
        title={`Project menu: ${title}`}
        // A phone shows only "⋯" (drawn in CSS), which is no name to a screen reader (AX-21).
        aria-label={phone ? `Project menu: ${title}` : undefined}
      >
        <span className="project-title">{title}</span>
        <Icon name="chevD" size={14} />
      </button>
      {open && (
        <div ref={pop} className="menu-pop" role="dialog" aria-label="Project" data-overlay onKeyDown={onKey}>
          {phone && plan && (
            <button
              data-item="check-everything"
              className="menu-item steps-menu-item"
              onClick={() => {
                onOpenChange(false)
                run('check-everything')
              }}
            >
              <Icon name="steps" size={16} />
              <span>Check everything</span>
            </button>
          )}
          {PROJECT_MENU_GROUPS.map(g => (
            <Fragment key={g.heading}>
              {/* A phone has no area rail, so no Help button: Help's rows are a group here, above About (SHELL-4). */}
              {g.heading === 'About' && phone && (
                <>
                  <p className="menu-heading">Help</p>
                  <HelpItems run={run} onRun={() => onOpenChange(false)} />
                </>
              )}
              <p className="menu-heading">{g.heading}</p>
              {g.ids.map(id => itemRow(ITEMS.find(i => i.id === id)!))}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  )

  function itemRow(item: (typeof ITEMS)[number]): ReactNode {
    if (item.id === 'project-name')
      return plan ? (
        <div key={item.id} data-item={item.id} className="menu-field">
          <TextField label="Project name" value={projectTitle(plan)} onCommit={name => usePlan.getState().commit(pl => ({ ...pl, name }))} />
        </div>
      ) : null
    if (item.id === 'survey-file')
      return (
        <div key={item.id} data-item={item.id} className="menu-note menu-survey">
          <span className="muted">Survey</span>
          <span className="file-name" title={project.fileName}>
            {project.fileName}
          </span>
          <button
            className="link"
            onClick={() => {
              onOpenChange(false)
              run('replace-survey')
            }}
          >
            Replace…
          </button>
        </div>
      )
    if (item.id === 'save-state') return <LocalSaveLine key={item.id} />
    if (item.id === 'install-app') return <InstallItem key={item.id} onRun={() => onOpenChange(false)} />
    if (item.id === 'check-updates') return <CheckUpdatesButton key={item.id} menu onRun={() => onOpenChange(false)} />
    if (item.id === 'cloud')
      return (
        <CloudMenuItem
          key={item.id}
          onRun={() => {
            onOpenChange(false)
            run('cloud')
          }}
        />
      )
    const danger = item.id === 'replace-survey'
    return (
      <button
        key={item.id}
        data-item={item.id}
        className={`menu-item${danger ? ' danger' : ''}`}
        onClick={() => {
          onOpenChange(false)
          if (item.action) run(item.action)
        }}
      >
        {item.icon && <Icon name={item.icon} size={16} />}
        <span>{item.label}</span>
      </button>
    )
  }
}
