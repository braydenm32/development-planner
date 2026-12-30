// "Key numbers": a small sheet at the bottom of the plan and the 3D view on a phone. It has three
// stops (./peekSize.ts): one line, the card, and the Overview with every number. A tap opens the
// Overview; a pull goes a stop up or down. Each number comes from the same helper, in the same
// format, as the strip and the Overview (CALM 8).

import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { RAMP_CSS } from '../lib/colors'
import type { SiteStats } from '../lib/terrain'
import { Icon } from '../nav/icons'
import { shortMoney } from '../costs/format'
import { m2, netText } from '../shell/format'
import { checksName, checksShortName, floorsLabel, floorsText, type ChecksHeadline, type CostHeadline } from '../shell/headline'
import type { KeyNumbers } from '../shell/useKeyNumbers'
import { peekRelease, type PeekSize } from './peekSize'
import { FLOOR_AREA_HOW } from '../plan/floorAreaWords'

interface Props {
  numbers: KeyNumbers
  stats: SiteStats
  /** The sheet's heading ("Key numbers"). */
  title: string
  /** One line, while editing (the tools need the height) or with the phone turned sideways. */
  slim?: boolean
  onOpen: () => void
  /** Pulled to another size: up from the line to the card, down from the card to the line. Left out where it can't change. */
  onSize?: (size: PeekSize) => void
  /** Its height as it changes, so the plan and the 3D camera can keep clear of it. */
  onHeight?: (h: number) => void
  /** Easements and tree zones the plan reaches into (Existing features' amber warnings). */
  checks?: number
  /** The DA or CDC checks' verdict, in Review › Checks' words. */
  verdict?: ChecksHeadline
  /** The estimate's total; left out where there's no estimate (a shared view). */
  cost?: CostHeadline
  /** A shared view: there's no Site features to send the viewer to, so the line says what they are instead. */
  readOnly?: boolean
  /** A shared view: its checks tile opens the list of checks, to read. */
  onChecks?: () => void
  /** In Earthworks: the cut and fill lead the line, since they're what each change there moves (AP-06). */
  earthworks?: boolean
}

export function PeekSheet({ numbers: n, stats, title, slim = false, onOpen, onSize, onHeight, checks = 0, verdict, cost, readOnly = false, earthworks = false, onChecks }: Props) {
  const [pull, setPull] = useState(0)
  const start = useRef<{ y: number; id: number } | null>(null)
  const moved = useRef(false)
  const ref = useRef<HTMLDivElement>(null)

  // Tell what floats on the canvas how tall the sheet is, so it stays clear; the body gets it too,
  // for the toasts that live outside the shell (src/safety).
  useLayoutEffect(() => {
    const el = ref.current
    const shell = el?.closest<HTMLElement>('.app-shell')
    if (!el || !shell || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      const h = Math.round(el.getBoundingClientRect().height)
      shell.style.setProperty('--peek-size', `${h}px`)
      document.body.style.setProperty('--peek-size', `${h}px`)
      onHeight?.(h)
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      shell.style.removeProperty('--peek-size')
      document.body.style.removeProperty('--peek-size')
    }
  }, [onHeight])

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    // A tile that is a button (a shared view's checks) takes its own tap: capturing would send the click to the card.
    if ((e.target as Element).closest?.('button.peek-tile')) return
    start.current = { y: e.clientY, id: e.pointerId }
    moved.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = start.current
    if (!s || s.id !== e.pointerId) return
    const dy = e.clientY - s.y
    if (Math.abs(dy) > 6) moved.current = true
    // The sheet follows the finger up; down, the card follows it towards its line, and the line resists.
    setPull(dy < 0 ? Math.min(-dy, 160) : onSize && !slim ? -Math.min(dy, 120) : -Math.min(dy, 40) * 0.3)
  }
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = start.current
    start.current = null
    if (!s || s.id !== e.pointerId) return
    const pulled = s.y - e.clientY
    setPull(0)
    const what = peekRelease(pulled, moved.current, slim, !!onSize)
    if (what === 'open') onOpen()
    else if (what !== 'stay') onSize?.(what)
  }

  // Building height: roofs and wall tops, the figure the checks give.
  const roof = n.height != null ? `${n.height.toFixed(2)} m` : 'No walls yet'
  const floors = floorsText(n.floors, n.ffl)
  // Easements and tree zones first (Site › Existing features says which), then the balance, then batters.
  const checkText = readOnly ? `${checks} to check: easements and tree zones` : `${checks} to check in Existing features`
  const status =
    checks > 0 ? (
      <span className="chip warn">
        <i className="dot" /> {checkText}
      </span>
    ) : n.earth?.outOfBalance ? (
      <span className="chip attn">
        <Icon name="warn" size={14} /> Out of balance · {netText(n.earth.net)}
      </span>
    ) : n.batters ? (
      <span className="chip warn">
        <i className="dot" /> Earth slopes (batters) cross {n.batters}
      </span>
    ) : null
  const warn = !!status
  const warnTitle = checks > 0 ? checkText : n.earth?.outOfBalance ? `Out of balance · ${netText(n.earth.net)}` : `Earth slopes (batters) cross ${n.batters}`
  return (
    <div
      ref={ref}
      className={`peek-sheet${slim ? ' slim' : ''}${warn ? ' warned' : ''}${pull ? ' pulling' : ''}`}
      // A region, not one big button: a button flattens the heading and the list inside it for a
      // screen reader. A tap or a pull anywhere still opens it; the handle is the button by name.
      role="region"
      aria-label={title}
      style={pull ? { transform: `translateY(${-pull}px)` } : undefined}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null
        setPull(0)
      }}
    >
      {/* A click with no pointer (Enter, Space, a switch) is the keyboard's; a tap is already the sheet's own. */}
      <button type="button" className="sheet-grab" aria-label={`${title}. Open it for every number`} onClick={e => e.detail === 0 && onOpen()} />
      <div className="peek-line" aria-hidden={!slim}>
        {warn && <i className="peek-dot" title={warnTitle} />}
        {earthworks && n.earth && (
          <span>
            Cut · fill{' '}
            <b>
              {n.earth.cut.toFixed(1)} · {n.earth.fill.toFixed(1)} m³
            </b>
          </span>
        )}
        <span title={n.floorArea !== null ? FLOOR_AREA_HOW : undefined}>
          {n.floorArea !== null ? (
            <>
              Floor <b>{m2(n.floorArea)}</b>
            </>
          ) : (
            'No house drawn yet'
          )}
        </span>
        {verdict && (
          <span className={`peek-verdict w-${verdict.word}`}>
            {/* The plain word, as the card's tile and the strip say it; the letters are in the tile's tip. */}
            {checksShortName(verdict.name)} <b>{verdict.verdict.head[0].text}</b>
          </span>
        )}
        {cost?.ready && (
          <span>
            Estimate <b>{shortMoney(cost.total)}</b>
          </span>
        )}
        <span>
          {floorsLabel(n.floors)} <b>{floors}</b>
        </span>
        {n.height != null && !(earthworks && n.earth) && (
          <span>
            Height <b>{n.height.toFixed(2)} m</b>
          </span>
        )}
        <Icon name="chevU" size={16} />
      </div>
      <div className="peek-head">
        <h2>{title}</h2>
        <span className="muted">
          {onSize ? 'Tap for every number' : 'Pull up for every number'} <Icon name="chevU" size={14} />
        </span>
      </div>
      <dl className="peek-numbers">
        {earthworks && n.earth && (
          <div>
            <dt>Cut · fill</dt>
            <dd className="small">
              {n.earth.cut.toFixed(1)} · {n.earth.fill.toFixed(1)} m³, {Math.abs(n.earth.net) < 0.05 ? 'balanced' : netText(n.earth.net)}
            </dd>
          </div>
        )}
        <div>
          <dt>Floor</dt>
          <dd className={n.floorArea === null ? 'small' : undefined}>{n.floorArea !== null ? m2(n.floorArea) : 'None drawn yet'}</dd>
        </div>
        <div>
          <dt>{floorsLabel(n.floors)} (FFL)</dt>
          <dd className={n.floors.length > 2 ? 'small' : undefined}>{floors}</dd>
        </div>
        <div>
          <dt>Building height</dt>
          <dd>{roof}</dd>
        </div>
      </dl>
      {/* The two answers people open the app for: will it get approved, and what will it cost. */}
      {(verdict || cost) && (
        <div className="peek-verdicts">
          {verdict && onChecks ? (
            <button type="button" className={`peek-tile w-${verdict.word}`} onClick={onChecks}
              aria-label={`${checksName(verdict.name)}: ${verdict.head}. Open the list`}>
              <span>{checksName(verdict.name)}</span>
              <b>{verdict.head}</b>
              <small>See each check</small>
            </button>
          ) : (
            verdict && (
              <div className={`peek-tile w-${verdict.word}`}>
                <span data-term={verdict.term}>{checksName(verdict.name)}</span>
                <b>{verdict.head}</b>
                {verdict.rest && <small>{verdict.rest}</small>}
              </div>
            )
          )}
          {cost && (
            <div className="peek-tile">
              <span>Estimate</span>
              <b>{cost.ready ? shortMoney(cost.total) : '–'}</b>
              <small>{cost.ready ? `likely ${shortMoney(cost.low)} to ${shortMoney(cost.high)}${cost.missing.length ? ' · incomplete' : ''}` : 'Draw the outside walls'}</small>
            </div>
          )}
        </div>
      )}
      {/* One line of status at most, so the plan keeps its room: the first that applies. */}
      {status && <div className="peek-status">{status}</div>}
      <div className="peek-range" aria-label={`Ground from RL ${stats.minRL.toFixed(2)} to RL ${stats.maxRL.toFixed(2)}`}>
        <span>RL {stats.minRL.toFixed(2)}</span>
        <i style={{ background: RAMP_CSS.replace('to top', 'to right') }} />
        <span>RL {stats.maxRL.toFixed(2)}</span>
      </div>
    </div>
  )
}
