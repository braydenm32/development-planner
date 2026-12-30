// What floats on the canvas for showing people: the phone's View / Edit switch on the plan,
// and the 3D view's presets with a way to show it full screen, and its Show menu (C18): the
// house, its roof, each level, trees and furniture, to see inside or past them, and what shows of
// the block (contours, spot levels, cut and fill). Every 3D switch has its one home here.

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { ViewSettings } from '../lib/storage'
import { Icon } from '../nav/icons'
import { tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'
import { QUALITY_CHOICES, useQuality } from '../look/quality'
import { PresentBar } from '../present/PresentBar'
import { PRESETS } from './camera'
import { useCamera } from './cameraStore'
import { usePhoneMode } from './device'
import { hiddenCount } from './showMenu'
import { useDismiss } from './useDismiss'

/** View pans and reads; Edit brings back the tools. */
export function ViewEditSwitch() {
  const mode = usePhoneMode(s => s.mode)
  const setMode = usePhoneMode(s => s.setMode)
  return (
    <div className="view-edit" role="group" aria-label="View or edit the plan">
      <button className={mode === 'view' ? 'on' : ''} aria-pressed={mode === 'view'} onClick={() => setMode('view')}>
        <Icon name="eye" size={16} /> View
      </button>
      <button className={mode === 'edit' ? 'on' : ''} aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}>
        <Icon name="pencil" size={15} /> Edit
      </button>
    </div>
  )
}

interface PresetProps {
  phone: boolean
  /** Present: full screen, for showing people (src/present). */
  presenting: boolean
  setPresenting: (on: boolean) => void
  /** What the Show menu turns on and off; left out, there is no menu. */
  show?: ShowProps
  /** More buttons after Show (the Finishes button), hidden while presenting. */
  extra?: ReactNode
}

export interface ShowProps {
  view: ViewSettings
  set: (patch: Partial<ViewSettings>) => void
  /** The house's levels, lowest first; one level has no switch of its own. */
  levels: { id: string; name: string }[]
  /** The block is placed on the map, so there's an aerial photo to lay on the ground (the owner's app only). */
  aerial?: boolean
  /** A line at the foot of the list (which side Street view looks from). */
  foot?: ReactNode
}

/** The router's focus that opens the Show menu: an old link to Site › 3D, or a search result for one of its switches. */
export const SHOW_MENU = 'show'

/** Said beside a switch that needs the house while the house is hidden. */
const NEEDS_HOUSE = 'House is off'

/** The house, its roof and levels, trees and furniture, then the block's own: a list of switches that drops from the bar. */
export function ShowMenu({ view, set, levels, phone, aerial, foot, startOpen = false }: ShowProps & { phone: boolean; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen)
  const close = useCallback(() => setOpen(false), [])
  const ref = useDismiss(open, close)
  // A link or a search result opens it (src/nav/route.ts: Site › 3D's old address lands here).
  const focus = useRouter(s => s.focus)
  useEffect(() => {
    if (focus !== SHOW_MENU) return
    setOpen(true)
    useRouter.setState({ focus: null })
  }, [focus])
  const why = !view.showHouse && <small className="muted show-why"> · {NEEDS_HOUSE}</small>
  const whyTitle = view.showHouse ? undefined : 'Tick House first: this is part of the house.'
  const hidden = new Set(view.hiddenLevels)
  const off = hiddenCount(view, levels, aerial)
  const toggleLevel = (id: string, on: boolean) => set({ hiddenLevels: on ? view.hiddenLevels.filter(x => x !== id) : [...view.hiddenLevels.filter(x => x !== id), id] })
  return (
    <div className="show-menu" ref={ref}>
      <button
        className={`preset-done show-button${open ? ' on' : ''}`}
        aria-expanded={open}
        aria-label={phone ? `Show${off ? `, ${off} off` : ''}` : undefined}
        onClick={() => setOpen(!open)}
        title="Show or hide the house, roof, levels, trees, furniture, contours and levels"
      >
        <Icon name="layers" size={17} />
        {!phone && <span>Show</span>}
        {off > 0 && <span className="show-off">{off} off</span>}
      </button>
      {open && (
        <div className="show-pop" role="group" aria-label="Show in 3D">
          <label className="check">
            <input type="checkbox" checked={view.showHouse} onChange={e => set({ showHouse: e.target.checked })} />
            House
          </label>
          <label className="check" title={whyTitle}>
            <input type="checkbox" checked={view.showRoof} disabled={!view.showHouse} onChange={e => set({ showRoof: e.target.checked })} />
            Roof{why}
          </label>
          {levels.length > 1 &&
            [...levels].reverse().map(l => (
              <label className="check" key={l.id} title={whyTitle}>
                <input type="checkbox" checked={!hidden.has(l.id)} disabled={!view.showHouse} onChange={e => toggleLevel(l.id, e.target.checked)} />
                {l.name}
                {why}
              </label>
            ))}
          <label className="check" title={whyTitle}>
            <input type="checkbox" checked={view.showFurniture} disabled={!view.showHouse} onChange={e => set({ showFurniture: e.target.checked })} />
            Furniture{why}
          </label>
          <label className="check">
            <input type="checkbox" checked={view.showTrees} onChange={e => set({ showTrees: e.target.checked })} />
            Trees
          </label>
          {aerial && (
            <label className="check" title="From Site › Map: the NSW aerial photo of the block on its ground, tinted where it’s cut or filled">
              <input type="checkbox" checked={view.showAerial !== false} onChange={e => set({ showAerial: e.target.checked })} />
              Aerial photo
            </label>
          )}
          {/* The block's own switches: they were the Site › 3D tab. */}
          <fieldset className="show-quality show-block">
            <legend>The block</legend>
            <label className="check">
              <input type="checkbox" checked={view.showEarthworks} onChange={e => set({ showEarthworks: e.target.checked })} />
              Cut and fill (finished ground)
            </label>
            <label className="check">
              <input type="checkbox" checked={view.showContours} onChange={e => set({ showContours: e.target.checked })} />
              Contours
            </label>
            <label className="check">
              <input type="checkbox" checked={view.showLevels} onChange={e => set({ showLevels: e.target.checked })} />
              Spot levels
            </label>
            <label className="check">
              <input type="checkbox" checked={view.showReference} onChange={e => set({ showReference: e.target.checked })} />
              Reference points
            </label>
            <label className="check">
              <input type="checkbox" checked={view.showSolid} onChange={e => set({ showSolid: e.target.checked })} />
              Show as a solid block
            </label>
          </fieldset>
          <QualityPick />
          <div className="show-foot muted small">
            {foot}
            <p>
              Floor framing:{' '}
              <button
                type="button"
                className="link"
                onClick={() => {
                  setOpen(false)
                  navigate(tabRoute(useRouter.getState().route, 'design', 'floors'))
                }}
              >
                Design › Levels
              </button>
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

/** How good the 3D view looks against how fast it draws (src/look/quality.ts). */
function QualityPick() {
  const setting = useQuality(s => s.setting)
  return (
    <fieldset className="show-quality">
      <legend>Picture quality</legend>
      {QUALITY_CHOICES.map(c => (
        <label className="check" key={c.id} title={c.tip}>
          <input type="radio" name="look-quality" checked={setting === c.id} onChange={() => useQuality.getState().set(c.id)} />
          {c.label}
        </label>
      ))}
    </fieldset>
  )
}

/**
 * While heights are drawn taller than they are (Site › More's vertical exaggeration), the bar says
 * so, and a click shows them true again. One stored value: nothing is worked out per frame.
 */
function HeightsChip({ exaggeration, reset, phone }: { exaggeration: number; reset: () => void; phone: boolean }) {
  const x = exaggeration.toFixed(1)
  return (
    <button
      type="button"
      className="preset-done heights-chip"
      onClick={reset}
      aria-label={`Heights are drawn ${x} times taller than they are. Show them true`}
      title={`Heights are drawn ${x} times taller than they are (Site › More › View settings). Click to show them true.`}
    >
      {phone ? `×${x}` : `Heights ×${x}`}
    </button>
  )
}

/** Street view, From above and Rear; the camera swings to each. */
/** A preset's name, whose second half goes where the bar is short of room (shell.css). */
function PresetName({ label, long }: { label: string; long: string }) {
  if (!long.startsWith(label) || long === label) return long
  return (
    <span>
      {label}
      <span className="preset-more">{long.slice(label.length)}</span>
    </span>
  )
}

export function PresetBar({ phone, presenting, setPresenting, show, extra }: PresetProps) {
  const active = useCamera(s => s.active)
  const go = useCamera(s => s.go)
  if (presenting)
    return (
      <div className="preset-bar presenting">
        <PresentBar phone={phone} />
      </div>
    )
  return (
    <div className="preset-bar">
      <button className="preset-done present-button" onClick={() => setPresenting(true)} aria-label="Present: full screen, for showing people" title="Present: full screen, for showing people">
        <Icon name="people" size={18} />
        {!phone && <span>Present</span>}
      </button>
      <div className="preset-group" role="group" aria-label="Camera">
        {PRESETS.map(p => (
          <button key={p.id} className={active === p.id ? 'on' : ''} aria-pressed={active === p.id} onClick={() => go(p.id)} title={p.long}>
            {!phone && p.id === 'street' && <Icon name="eye" size={15} />}
            {phone ? p.label : <PresetName {...p} />}
          </button>
        ))}
      </div>
      {show && <ShowMenu {...show} phone={phone} />}
      {show && show.view.exaggeration !== 1 && <HeightsChip exaggeration={show.view.exaggeration} reset={() => show.set({ exaggeration: 1 })} phone={phone} />}
      {extra}
    </div>
  )
}
