// What floats on the canvas: the tool rail with the current tool's options beside it, the
// selection inspector, and the fit and orientation controls.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { withKey } from '../phone/words'
import { RoofModeSwitch } from '../components/RoofModeSwitch'
import { WallModeSwitch } from '../components/WallModeSwitch'
import { TransformTools } from '../components/TransformTools'
import { EARTHWORKS_RAIL, heldTool, railGroups, railMore, railName, TOOLS, type RailGroup, type ToolDef, type ToolGroup } from '../components/tools'
import { BRUSH_KEY, beginBrush, stopBrush, useBrush } from '../grading/store'
import { ZoomButtons } from '../components/ZoomButtons'
import { Icon, type IconName } from '../nav/icons'
import type { ActionId, CanvasView } from '../nav/menu'
import { isOpeningTool, usePlan, type Selection, type Tool } from '../plan/store'
import { ViewLock } from '../phone/ViewLock'
import { useTouchCanvas } from '../phone/device'
import { useDrawnOnPlan } from '../phone/planTap'
import { useDismiss } from '../phone/useDismiss'
import { useBackCloses } from '../nav/backCloses'
import { useSun } from '../sun/store'
import { TurnButtons } from '../a11y/SceneKeys'
import { focusLost } from '../a11y/rowFocus'
import { PLAN_NAME_ID } from '../a11y/planCanvas'
import { toolbarStep } from '../a11y/toolbar'
import { useCamera } from '../phone/cameraStore'
import { WalkButton } from '../walk/WalkPanel'
import { usePresent } from '../present/store'
import { PhotoViewButton } from '../photoview/PhotoViewButton'
import { useWalk } from '../walk/walkStore'
import { setTapMeasure, useTapMeasureOn } from '../phone/tapMeasure'
import { findSelection } from './selection'
import { isLandTool } from '../landscape/model'
import { InspectorHead } from '../components/InspectorHead'
import { inspectorHead, retainingTitle } from '../components/inspector'
import { deleteSelected } from '../plan/editActions'
import { cancelNewRetaining, useRetaining } from '../plan/retainingSession'
import { removePickedFeature, useSelectedFeature } from '../site/picked'
import { featureName } from '../site/model'
import { useSiteStore } from '../site/store'
import { hasToolCard } from './toolCard'
import { pickEarthworksTool, toolCardLabel, toolDone } from './toolHome'
import { useOnGroundTabs } from './parts'
import { lazily } from './lazily'
import { ErrorBoundary } from './ErrorBoundary'
import type { Loaded } from './useSite'

// What a selection or a tool's card shows arrives the first time one opens (./lazily.tsx).
const SelectionPanel = lazily(() => import('../components/PlanSections').then(m => m.SelectionPanel))
const ToolOptions = lazily(() => import('../components/PlanSections').then(m => m.ToolOptions), null)
const SiteFeatureBody = lazily(() => import('../site/SiteFeaturesPanel').then(m => m.SiteFeatureBody))

/** A button on the rail: a plan tool, or (in Earthworks) the driveway and the grading brush. */
interface RailButton {
  id: string
  label: string
  short?: string
  key: string
  icon?: string
  tip: string
  group: string
  on: boolean
  pick: () => void
}

/** The tool rail's own keys: arrows, Home and End move the focus along it (and never nudge the plan from here). */
function railKeys(e: KeyboardEvent<HTMLDivElement>) {
  const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(.rail-more)')]
  const to = toolbarStep(e.key, buttons.indexOf(document.activeElement as HTMLButtonElement), buttons.length)
  if (to === null) return
  e.preventDefault()
  e.stopPropagation()
  buttons[to]?.focus()
}

/** Measure and Note put themselves down when their button is pressed again. */
const TOGGLES: Tool[] = ['measure', 'note']

function toolButton(t: ToolDef, tool: Tool): RailButton {
  const on = tool === t.id
  return { ...t, on, pick: () => usePlan.getState().setTool(on && TOGGLES.includes(t.id) ? 'select' : t.id) }
}

/**
 * The ground's rail buttons (Design's rail is grouped, below). Its Ground and Driveway tabs
 * have the ground's own: Move house, Retaining wall, Driveway (the Area tool, set to a driveway), the
 * grading brush and Measure (LF-30, HO-32).
 */
function railButtons(tool: Tool, brushOn: boolean, areaKind: string): RailButton[] {
  const def = (id: Tool) => TOOLS.find(t => t.id === id)!
  return EARTHWORKS_RAIL.map((id): RailButton => {
    if (id === 'driveway')
      return {
        id,
        label: 'Driveway',
        key: def('area').key,
        icon: 'drive',
        tip: 'draw a driveway to see its grade and whether a car gets in',
        group: 'ground',
        on: tool === 'area' && areaKind === 'driveway' && !brushOn,
        // Each of the ground's tools opens the tab that goes with it, as the brush does (FL-15).
        pick: () => pickEarthworksTool('driveway'),
      }
    if (id === 'brush')
      return {
        id,
        label: 'Grading brush',
        short: 'Brush',
        key: BRUSH_KEY,
        icon: 'shovel',
        tip: 'paint the ground down (cut) or up (fill) to a level',
        group: 'ground',
        on: brushOn,
        pick: () => (brushOn ? stopBrush() : beginBrush()),
      }
    const b = toolButton(def(id), brushOn ? 'select' : tool)
    // Select puts the brush down too; the rest of the ground's tools sit in one group, with Measure after.
    return { ...b, group: id === 'select' || id === 'measure' ? b.group : 'ground', on: id === 'select' ? b.on && !brushOn : b.on, pick: () => pickEarthworksTool(id, TOGGLES.includes(id)) }
  })
}

export function ToolRail({ earthworks = false }: { earthworks?: boolean }) {
  if (!earthworks) return <GroupedRail />
  return <FlatRail />
}

/** The ground's short rail: one button a tool. */
function FlatRail() {
  const tool = usePlan(s => s.tool)
  const areaKind = usePlan(s => s.areaDefault)
  const brushOn = useBrush(s => s.on)
  const buttons = railButtons(tool, brushOn, areaKind)
  // One Tab stop for the whole rail (the tool in hand); the arrow keys, Home and End move along it.
  const stop = (buttons.find(b => b.on) ?? buttons[0])?.id
  const { ref, more, page } = useRailMore()
  return (
    <div ref={ref} className={`tool-rail${more ? ` more-${more}` : ''}`} role="toolbar" aria-label="Ground tools" aria-orientation="vertical" onKeyDown={railKeys}>
      {buttons.map((b, i) => (
        // A line between one group of tools and the next.
        <span key={b.id} className={i > 0 && buttons[i - 1].group !== b.group ? 'tool-gap' : undefined}>
          <button tabIndex={b.id === stop ? 0 : -1} className={b.on ? 'on' : ''} aria-pressed={b.on} onClick={b.pick} data-tip={`${b.label}: ${b.tip} (${b.key})`} aria-label={withKey(`${railName(b)} tool`, b.key)} aria-description={b.tip}>
            <Icon name={(b.icon ?? 'select') as IconName} size={17} />
            <span className="tool-name">{b.short ?? b.label}</span>
          </button>
        </span>
      ))}
      <RailMore more={more} page={page} />
    </div>
  )
}

function RailMore({ more, page }: { more: 'down' | 'up' | null; page: () => void }) {
  if (!more) return null
  // Where the rail is too short for its tools (a phone, with the sheet up), it says more are below and goes to them (AP-04).
  return (
    <button type="button" className="rail-more" tabIndex={-1} onClick={page} aria-label={more === 'down' ? 'Show more tools' : 'Back to the first tools'}>
      <Icon name={more === 'down' ? 'chevD' : 'chevU'} size={14} />
      {more === 'down' && <span>More</span>}
    </button>
  )
}

/**
 * Design's rail, grouped (U10): Select, then one button for each group, with the group's name under
 * it (Walls, Roof, Yard, Notes). A group's button never changes: its first press opens the group's
 * flyout (as does the right arrow key), and a tool is picked there. Every tool keeps its own key.
 * The tool in hand, picked from the flyout or by its key, shows lit on a button of its own under
 * its group's, so it's always clear which tool is.
 */
function GroupedRail() {
  const tool = usePlan(s => s.tool)
  // A phone shows the sketch, but draws it only on a computer.
  const phone = !!useTouchCanvas()?.phone
  const groups = railGroups(phone)
  const [open, setOpen] = useState<{ group: ToolGroup; at: { x: number; y: number } } | null>(null)
  const { ref, more, page } = useRailMore()
  const shown = groups.map(g => ({ g, held: heldTool(g, tool) }))
  const stop = (shown.find(x => x.held || (x.g.tools.length === 1 && x.g.tools[0].id === tool)) ?? shown[0])?.g.id
  const flyFrom = (group: ToolGroup, el: HTMLElement) => {
    const r = el.closest('.rail-group')!.getBoundingClientRect()
    setOpen(open?.group === group ? null : { group, at: { x: r.right + 8, y: r.top } })
  }
  const opened = open && groups.find(g => g.id === open.group)
  return (
    <>
      <div ref={ref} className={`tool-rail grouped${more ? ` more-${more}` : ''}`} role="toolbar" aria-label="Plan tools" aria-orientation="vertical" onKeyDown={railKeys}>
        {shown.map(({ g, held }, i) => {
          if (g.tools.length === 1) {
            // A group of one (Select) is the tool itself.
            const b = toolButton(g.tools[0], tool)
            return (
              <span key={g.id} className={`rail-group${i > 0 ? ' tool-gap' : ''}`}>
                <button
                  tabIndex={g.id === stop ? 0 : -1}
                  className={b.on ? 'on' : ''}
                  aria-pressed={b.on}
                  onClick={() => {
                    setOpen(null)
                    b.pick()
                  }}
                  data-tip={`${b.label}: ${b.tip} (${b.key})`}
                  aria-label={withKey(`${railName(b)} tool`, b.key)}
                  aria-description={b.tip}
                >
                  <Icon name={(b.icon ?? 'select') as IconName} size={17} />
                  <span className="tool-name">{b.short ?? b.label}</span>
                </button>
              </span>
            )
          }
          const isOpen = open?.group === g.id
          return (
            <span key={g.id} className={`rail-group${i > 0 ? ' tool-gap' : ''}`}>
              <button
                tabIndex={g.id === stop ? 0 : -1}
                className={`rail-menu${isOpen ? ' open' : ''}`}
                onClick={e => flyFrom(g.id, e.currentTarget)}
                onKeyDown={e => {
                  if (e.key === 'ArrowRight') {
                    e.preventDefault()
                    e.stopPropagation()
                    if (!isOpen) flyFrom(g.id, e.currentTarget)
                  }
                }}
                data-tip={isOpen ? undefined : `${g.label}: ${g.holds}`}
                aria-label={`${g.label} tools`}
                aria-description={`${g.tools.map(t => t.label).join(', ')}.`}
                aria-haspopup="menu"
                aria-expanded={isOpen}
              >
                <Icon name={g.icon as IconName} size={17} />
                <span className="tool-name">{g.label}</span>
                <svg className="rail-fly" viewBox="0 0 6 6" width="6" height="6" aria-hidden="true">
                  <path d="M6 0v6H0z" />
                </svg>
              </button>
              {held && (
                // The group's tool in hand: lit under the group's button, which stays as it was. A press puts it down.
                <button
                  type="button"
                  className="on rail-held"
                  tabIndex={-1}
                  aria-pressed={true}
                  onClick={() => {
                    setOpen(null)
                    usePlan.getState().setTool('select')
                  }}
                  data-tip={`${held.label}: in hand (${held.key}). Press to put it down.`}
                  aria-label={withKey(`${railName(held)} tool`, held.key)}
                  aria-description={held.tip}
                >
                  <Icon name={(held.icon ?? 'select') as IconName} size={17} />
                  <span className="tool-name">{held.short ?? held.label}</span>
                </button>
              )}
            </span>
          )
        })}
        <RailMore more={more} page={page} />
      </div>
      {opened && open && <RailFlyout group={opened} at={open.at} tool={tool} onClose={() => setOpen(null)} />}
    </>
  )
}

/** What a tool list keeps clear of the screen's top and foot (px; shell.css caps its height to match). */
const FLYOUT_EDGE = 8

/** A group's tools in a small menu beside the rail: name and key each; Esc or a press outside closes it. */
function RailFlyout({ group, at, tool, onClose }: { group: RailGroup; at: { x: number; y: number }; tool: Tool; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  // A long list by a button low on a short screen moves up, so its last tools aren't off the foot.
  const [top, setTop] = useState(at.y)
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 0
    setTop(Math.max(FLYOUT_EDGE, Math.min(at.y, window.innerHeight - h - FLYOUT_EDGE)))
  }, [at.y, group.id])
  useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? ref.current?.querySelector<HTMLElement>('button')
    first?.focus({ preventScroll: true })
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null
      if (!ref.current?.contains(t) && !t?.closest?.('.rail-group')) onClose()
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [onClose])
  const back = () => {
    onClose()
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.tool-rail.grouped button[tabindex="0"]')?.focus({ preventScroll: true }))
  }
  return (
    <div
      ref={ref}
      className="float-card rail-flyout"
      role="menu"
      aria-label={`${group.title} tools`}
      style={{ left: at.x, top }}
      onKeyDown={e => {
        const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
        const i = items.indexOf(document.activeElement as HTMLButtonElement)
        if (e.key === 'Escape' || e.key === 'ArrowLeft') {
          e.preventDefault()
          e.stopPropagation()
          back()
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          e.stopPropagation()
          items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
        }
      }}
    >
      <span className="rail-flyout-head">{group.title}</span>
      {group.tools.map(t => (
        <button
          key={t.id}
          type="button"
          role="menuitemradio"
          aria-checked={tool === t.id}
          className={tool === t.id ? 'on' : ''}
          onClick={() => {
            // Picked from the menu: it shows lit under the group's button, which stays as it was.
            usePlan.getState().setTool(t.id)
            back()
          }}
          title={t.tip}
        >
          <Icon name={(t.icon ?? 'select') as IconName} size={16} />
          <span>{t.label}</span>
          <kbd>{t.key}</kbd>
        </button>
      ))}
    </div>
  )
}

/** Whether the rail hides tools below (or, scrolled to its end, above) its edge, and a step to them. */
function useRailMore() {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState<'down' | 'up' | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const check = () => setMore(railMore(el.scrollTop, el.clientHeight, el.scrollHeight))
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    ro.observe(el)
    for (const c of el.children) ro.observe(c)
    return () => {
      el.removeEventListener('scroll', check)
      ro.disconnect()
    }
  }, [])
  const page = () => {
    const el = ref.current
    if (el) el.scrollTo({ top: more === 'down' ? el.scrollHeight : 0, behavior: 'smooth' })
  }
  return { ref, more, page }
}

/** What a tool draws, as the selection names it: the Roof tool draws roofs, the Door tool openings. */
const drawsKind = (tool: Tool): Selection['type'] | null =>
  isOpeningTool(tool) ? 'opening' : tool === 'roof' || tool === 'stair' || tool === 'area' || tool === 'wall' || tool === 'furniture' ? tool : isLandTool(tool) ? 'land' : null

/** "roof", "stair": the thing in words, for the card's note. */
const KIND_WORDS: Partial<Record<Selection['type'], string>> = { roof: 'roof', stair: 'stair', area: 'area', wall: 'wall', furniture: 'piece of furniture', opening: 'opening', land: 'piece of landscaping' }

/**
 * The current tool's settings for what it draws next, in a small card beside the rail.
 * `compact`: above a tab's panel, the card is one line with its options folded, so it
 * doesn't push the panel down the screen. While one of the things it draws is selected (the
 * roof just drawn, say), the inspector shows that one's settings, so the card folds its own away
 * rather than show the same fields side by side. On a phone (`phone`) it folds to that one line at the
 * first tap on the plan, which leaves twice the plan to draw on; Options opens it again.
 */
export function ToolCard({ compact: above = false, phone = false }: { compact?: boolean; phone?: boolean }) {
  const tool = usePlan(s => s.tool)
  const selected = usePlan(s => s.selection?.type ?? null)
  const [open, setOpen] = useState(false)
  const [nextOpen, setNextOpen] = useState(false)
  // The tool that has been used since it was picked up: another one's card starts open again.
  const [used, setUsed] = useState<Tool | null>(null)
  if (used && used !== tool) setUsed(null)
  useDrawnOnPlan(phone, () => {
    setUsed(usePlan.getState().tool)
    setOpen(false)
  })
  const compact = above || (phone && used === tool)
  const def = TOOLS.find(t => t.id === tool)
  const areaKind = usePlan(s => s.areaDefault)
  const ground = useOnGroundTabs()
  if (!def || !hasToolCard(tool)) return null
  const label = toolCardLabel(tool, areaKind, ground)
  const shown = !compact || open
  const folded = !nextOpen && selected !== null && selected === drawsKind(tool)
  const word = selected ? (KIND_WORDS[selected] ?? 'item') : 'item'
  return (
    <section className={`float-card tool-card${compact ? ' compact' : ''}`} aria-label={`${label} tool`}>
      <header>
        <h2>
          {label} <kbd>{def.key}</kbd>
        </h2>
        {compact && (
          <button className="plain small" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? 'Hide options' : 'Options'}
          </button>
        )}
        <button className="plain small" onClick={toolDone} title="Back to Select (V)">
          Done
        </button>
      </header>
      {shown &&
        (tool === 'move' ? (
          <p className="muted small explain">Drag the house on the plan to move it. Its distance to each side of the block shows as you go.</p>
        ) : folded ? (
          <div className="tool-options">
            {tool === 'roof' && <RoofModeSwitch />}
            {tool === 'wall' && <WallModeSwitch />}
            <p className="muted small">
              The selected {word}’s settings are on the right.{' '}
              <button className="link" onClick={() => setNextOpen(true)}>
                Settings for the next one
              </button>
            </p>
          </div>
        ) : (
          // Fetched when first opened (./lazily.tsx): a fetch that fails leaves the card and the plan as they are.
          <ErrorBoundary variant="inline">
            <ToolOptions />
          </ErrorBoundary>
        ))}
    </section>
  )
}

/**
 * When the panel closes (its thing deleted, the selection put down) with focus in it, focus goes
 * to the plan the thing was on rather than to the page. A list's row that can take it first does
 * (src/a11y/PlanLists.tsx): this looks a frame after that.
 */
function useFocusBackToPlan(shown: boolean) {
  useEffect(() => {
    if (!shown) return
    return () => {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (focusLost()) document.querySelector<HTMLElement>(`[aria-labelledby="${PLAN_NAME_ID}"]`)?.focus({ preventScroll: true })
        }),
      )
    }
  }, [shown])
}

/**
 * The selected item's settings and numbers, floating on the right of the plan (a sheet on
 * a phone). On a phone in View they read but can't be changed; nor in Approvals and Share
 * (`elsewhere`), which say where the thing is changed and go there with it still selected.
 */
export function Inspector({ d, readOnly = false, wide = false, elsewhere }: { d: Loaded; readOnly?: boolean; wide?: boolean; elsewhere?: { text: string; label: string; go: () => void } }) {
  const selection = usePlan(s => s.selection)
  const extra = usePlan(s => s.extra)
  const newWall = useRetaining(s => s.newWall)
  const pieces = useRetaining(s => s.run.length)
  const feature = useSelectedFeature()
  // Painted ground has no card yet: it's picked on the plan and in Cut and fill's list, and Delete takes it away.
  const onPlan = !!selection && selection.type !== 'grade' && !!findSelection(d.plan, selection.id)
  const shown = onPlan || (!selection && !!feature)
  useFocusBackToPlan(shown)
  if (!shown) return null
  // One header for whatever is picked (R3): what kind of thing, its name, Delete and Close.
  const isNew = onPlan && selection!.type === 'wall' && newWall === selection!.id && !extra.length
  const head = onPlan ? inspectorHead(d.plan, selection!, extra, retainingTitle(isNew, pieces)) : feature ? { kind: 'Site feature', name: featureName(feature) } : null
  if (!head) return null
  const close = () => (onPlan ? usePlan.getState().select(null) : useSiteStore.getState().select(null))
  const del = readOnly ? undefined : onPlan ? (isNew ? cancelNewRetaining : () => void deleteSelected()) : () => removePickedFeature(feature!)
  const delLabel = onPlan ? (isNew && pieces > 1 ? `Delete all ${pieces} pieces` : 'Delete') : 'Remove'
  // Keyed by what is picked: a box being typed in can't carry its text over to another thing's box (panels-01).
  const panel = onPlan ? (
    <SelectionPanel key={`${selection!.type}:${selection!.id}`} plan={d.plan} survey={d.survey} terrain={d.terrain} earth={d.earth} />
  ) : (
    <SiteFeatureBody f={feature!} />
  )
  return (
    <aside className={`float-card inspector${wide ? ' wide' : ''}${readOnly ? ' read-only' : ''}`} aria-label="Selection" tabIndex={-1} data-esc-owner>
      <div className="sheet-grab" aria-hidden="true" />
      <InspectorHead head={head} onDelete={del} deleteLabel={delLabel} onClose={close} />
      {readOnly ? (
        <ViewLock after why={elsewhere}>
          {panel}
        </ViewLock>
      ) : (
        <>
          {panel}
          {onPlan && <TransformTools plan={d.plan} />}
        </>
      )}
    </aside>
  )
}

interface ControlsProps {
  canvas: CanvasView | 'print'
  up: 'house' | number
  run: (a: ActionId) => void
}

/** A view button: its name shows beside the icon on a desktop and is the icon's label on a phone. */
function Ctl({ icon, label, onClick, pressed }: { icon: IconName; label: string; onClick: () => void; pressed?: boolean }) {
  return (
    // The title names the button where a small window shows its icon alone (shell.css).
    <button onClick={onClick} aria-pressed={pressed} aria-label={label} title={label}>
      <Icon name={icon} size={16} />
      <span>{label}</span>
    </button>
  )
}

/** The sun study's switch: the 3D light follows the real sun, with its card to pick the day and time. */
function SunCtl() {
  const on = useSun(s => s.on)
  return <Ctl icon="sun" label="Sun" pressed={on} onClick={() => useSun.getState().setOn(!on)} />
}

/** A phone's plan in View: two taps measure (src/phone/tapMeasure.tsx). Edit has Measure on its rail. */
function MeasureCtl() {
  const on = useTapMeasureOn(s => s.on)
  return <Ctl icon="ruler" label="Measure" pressed={on} onClick={() => setTapMeasure(!on)} />
}

/** The name of the CSS variable that holds the view bar's width, which the hint at the foot keeps clear of. */
const CONTROLS_W = '--controls-w'

/**
 * Tells the canvas how wide the view bar is (as `--controls-w`), so the hint beside it wraps
 * before it runs underneath: the bar's width changes with the canvas, the window and the screen.
 */
function useControlsWidth() {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const host = el?.parentElement
    if (!el || !host) return
    const set = () => {
      const w = `${Math.ceil(el.getBoundingClientRect().width)}px`
      host.style.setProperty(CONTROLS_W, w)
      // The same width under a name of its own, for the hint's line above the bar on a small window (shell.css).
      host.style.setProperty('--view-bar-w', w)
    }
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => {
      ro.disconnect()
      host.style.removeProperty(CONTROLS_W)
      host.style.removeProperty('--view-bar-w')
    }
  }, [])
  return ref
}

/** Zoom out and in (desktop), Fit block, Fit house and North up on the plan; Reset camera, Sun and North up in 3D. On a phone, the 2D/3D switch too. */
export function CanvasControls({ canvas, up, run }: ControlsProps) {
  if (canvas === 'print') return null
  return <ViewBar canvas={canvas} up={up} run={run} />
}

function ViewBar({ canvas, up, run }: ControlsProps) {
  const ref = useControlsWidth()
  const touch = useTouchCanvas()
  // Walking through on a phone, the camera buttons do nothing and the bar would run under the walk panel:
  // it keeps the switch, Walk through and Picture.
  const slim = useWalk(s => s.active) && !!touch?.phone && canvas === '3d'
  return (
    <div ref={ref} className="canvas-controls" role="group" aria-label="View">
      <span className="phone-only">
        <Ctl icon={canvas === 'plan' ? 'cube' : 'plan'} label={canvas === 'plan' ? '3D' : '2D'} onClick={() => run(canvas === 'plan' ? 'view-3d' : 'view-plan')} />
      </span>
      {canvas === 'plan' ? (
        <>
          <ZoomButtons className="desk-only" />
          <Ctl icon="fitBlock" label="Fit block" onClick={() => run('fit-block')} />
          <Ctl icon="fitHouse" label="Fit house" onClick={() => run('fit-house')} />
          {touch?.phone && touch.viewOnly && <MeasureCtl />}
        </>
      ) : touch?.phone && !slim ? (
        // A phone's 3D view: one View button for the camera's buttons, so they don't cover a third
        // of the model (U11, R6). Pinch, drag and two-finger turn do the same without it.
        <PhoneViewSheet up={up} run={run} />
      ) : (
        <>
          {/* A press each, where a wheel, a drag or a pinch was the only way (the arrow keys and + and − do the same). */}
          {!slim && (
            <>
              <ZoomButtons onZoom={dir => useCamera.getState().nudge({ zoom: dir })} />
              <TurnButtons />
              <Ctl icon="rotate" label="Reset camera" onClick={() => run('reset-camera')} />
            </>
          )}
          <WalkButton />
          {!slim && <PhotoViewButton />}
          {!slim && <SunCtl />}
        </>
      )}
      {!(touch?.phone && canvas === '3d' && !slim) && (
        <>
          <Ctl icon="download" label="Picture" onClick={() => run('save-picture')} />
          {!slim && <Ctl icon="north" label="North up" pressed={up === 0} onClick={() => run('north-up')} />}
        </>
      )}
    </div>
  )
}

/** The phone's 3D camera buttons, in a sheet behind one View button. */
function PhoneViewSheet({ up, run }: Pick<ControlsProps, 'up' | 'run'>) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  // It goes as the other small lists do: a tap outside it, Escape, or Back.
  const ref = useDismiss(open, close)
  useBackCloses(open, close)
  return (
    <div ref={ref} className="view-menu">
      <Ctl icon="sliders" label="View" pressed={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="view-sheet" role="group" aria-label="Camera">
          <ZoomButtons onZoom={dir => useCamera.getState().nudge({ zoom: dir })} />
          <TurnButtons />
          <Ctl icon="rotate" label="Reset camera" onClick={() => run('reset-camera')} />
          {/* What these open comes up under the sheet, so it goes as they're pressed. */}
          <span onClick={close}>
            {/* Full screen for showing people (src/present), also on the bar above. */}
            <Ctl icon="people" label="Present" onClick={() => usePresent.getState().start()} />
            <WalkButton />
            <PhotoViewButton />
            <SunCtl />
            <Ctl icon="download" label="Picture" onClick={() => run('save-picture')} />
          </span>
          <Ctl icon="north" label="North up" pressed={up === 0} onClick={() => run('north-up')} />
        </div>
      )}
    </div>
  )
}
