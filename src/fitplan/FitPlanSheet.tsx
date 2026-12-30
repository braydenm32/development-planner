// Fit a builder's plan, the steps: open a project-home or published floor plan PDF, pick its
// floor plan page, check the scale it's read at (or measure it by two points), then the outline:
// the one read from its walls over the page, another reading, or traced by clicking its corners
// (snapping to the drawing's line ends). Then onto the block as one undo step.

import { useId, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Vec2 } from '../lib/geom'
import { Icon } from '../nav/icons'
import { useModal } from '../nav/useModal'
import { forTouch } from '../phone/words'
import { snapPoints } from '../site/pdfVector'
import { parseLength, scaleLine, titleScale } from './scale'
import {
  addMeasurePoint,
  addTracePoint,
  chooseFile,
  closeFitSheet,
  currentOutline,
  finishTrace,
  measureScale,
  nextReading,
  outlineArea,
  pickPage,
  placeOutline,
  setFitText,
  setScaleFromPoints,
  startTrace,
  undoTracePoint,
  useFit,
  backToTitleScale,
} from './store'
import type { PlanPage } from './pdf'

/** How near a click must be to a line end to snap to it (screen pixels). */
const SNAP_PX = 10

function PageViewer({ page, zoom }: { page: PlanPage; zoom: number }) {
  const s = useFit()
  const svg = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<Vec2 | null>(null)
  const W = page.vector.width
  const H = page.vector.height
  const snaps = useMemo(() => snapPoints(page.vector.paths), [page])
  const outline = currentOutline(s)
  const pointsPerPx = () => (svg.current ? W / Math.max(1, svg.current.getBoundingClientRect().width) : 1)
  const toPage = (e: ReactPointerEvent<SVGSVGElement>): Vec2 | null => {
    const el = svg.current
    const m = el?.getScreenCTM()
    if (!el || !m) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return [p.x, H - p.y]
  }
  const snap = (p: Vec2): Vec2 => {
    const tol = SNAP_PX * pointsPerPx()
    let best = p
    let d = tol
    for (const q of snaps) {
      const e = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (e < d) {
        d = e
        best = q
      }
    }
    return best
  }
  const picking = s.mode === 'trace' || s.mode === 'measure'
  const onUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!picking || e.button !== 0) return
    const p = toPage(e)
    if (!p) return
    const at = snap(p)
    if (s.mode === 'trace') addTracePoint(at, SNAP_PX * 1.5 * pointsPerPx())
    else addMeasurePoint(at)
  }
  const pts = (ring: Vec2[]) => ring.map(p => `${p[0]},${H - p[1]}`).join(' ')
  // Lines and marks stay the same size on screen whatever the zoom.
  const k = W / 900 / zoom
  return (
    <div className="fp-view" style={{ cursor: picking ? 'crosshair' : 'default' }}>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: `${zoom * 100}%` }}
        role="img"
        aria-label={`Page ${page.page} of the plan${outline ? ', with the outline read from it' : ''}`}
        onPointerUp={onUp}
        onPointerMove={e => {
          if (!picking) return setHover(null)
          const p = toPage(e)
          setHover(p ? snap(p) : null)
        }}
        onPointerLeave={() => setHover(null)}
      >
        <image href={page.url} x={0} y={0} width={W} height={H} preserveAspectRatio="none" />
        {s.mode !== 'trace' && outline && <polygon className="fp-outline" points={pts(outline)} strokeWidth={2.2 * k} />}
        {s.mode === 'trace' && s.traced.length > 0 && (
          <>
            <polyline className="fp-trace" points={pts(hover ? [...s.traced, hover] : s.traced)} strokeWidth={2 * k} />
            {s.traced.map((p, i) => (
              <circle key={i} className={i === 0 ? 'fp-corner fp-first' : 'fp-corner'} cx={p[0]} cy={H - p[1]} r={(i === 0 ? 5 : 3.5) * k} />
            ))}
          </>
        )}
        {s.mode === 'measure' && (
          <>
            {s.measure.length === 2 && <line className="fp-measure" x1={s.measure[0][0]} y1={H - s.measure[0][1]} x2={s.measure[1][0]} y2={H - s.measure[1][1]} strokeWidth={2 * k} />}
            {s.measure.map((p, i) => (
              <circle key={i} className="fp-corner fp-first" cx={p[0]} cy={H - p[1]} r={4 * k} />
            ))}
          </>
        )}
        {picking && hover && <circle className="fp-hover" cx={hover[0]} cy={H - hover[1]} r={6 * k} strokeWidth={1.5 * k} />}
      </svg>
    </div>
  )
}

function ScaleRow({ page }: { page: PlanPage }) {
  const s = useFit()
  const [typed, setTyped] = useState('')
  const [bad, setBad] = useState(false)
  const fromTitle = titleScale(s.title, page.vector)
  if (s.mode === 'measure')
    return (
      <div className="fp-step" role="group" aria-label="Measure the scale">
        <p className="small">
          {forTouch(`${fromTitle ? 'Measure the scale instead: click' : 'The page doesn’t say its scale. Click'} the two ends of a dimension written on the drawing (${s.measure.length} of 2 done), then type its length.`)}
        </p>
        <div className="row">
          <label className="fp-field fp-len">
            <span>Length</span>
            <input
              inputMode="decimal"
              placeholder="e.g. 12500 or 12.5 m"
              value={typed}
              onChange={e => {
                setTyped(e.target.value)
                setBad(false)
              }}
            />
          </label>
          <button
            className="cl-btn primary"
            disabled={s.measure.length < 2 || !typed.trim()}
            onClick={() => {
              const m = parseLength(typed)
              if (!m || !setScaleFromPoints(m)) setBad(true)
            }}
          >
            Use this scale
          </button>
          {fromTitle && (
            <button className="cl-btn" onClick={backToTitleScale}>
              Use the title block’s
            </button>
          )}
        </div>
        {bad && <p className="small fp-error">{forTouch('Type the length as written, such as 12500 (millimetres) or 12.5 m, after clicking two different points.')}</p>}
      </div>
    )
  return (
    <p className="fp-line">
      <span>
        <b>Scale</b> {s.scale ? scaleLine(s.scale) : 'not known yet'}
      </span>
      <button className="cl-link" onClick={measureScale}>
        Change
      </button>
    </p>
  )
}

function OutlineRow() {
  const s = useFit()
  const area = outlineArea(s)
  const reading = s.readings[s.pick]
  if (s.mode === 'trace')
    return (
      <div className="fp-step" role="group" aria-label="Trace the outline">
        <p className="small">{forTouch('Click each outside corner in turn, round the house (and its garage, if you want that included). Each one snaps to the ends of the drawing’s lines. Click the first corner again, or Done, to close it.')}</p>
        <div className="row">
          <button className="cl-btn" disabled={!s.traced.length} onClick={undoTracePoint}>
            Undo corner
          </button>
          <button className="cl-btn primary" disabled={s.traced.length < 3} onClick={finishTrace}>
            Done ({s.traced.length} corners)
          </button>
          {s.readings.length > 0 && (
            <button className="cl-btn" onClick={() => useFit.setState({ mode: 'view', traced: [], traceDone: false })}>
              Use the reading
            </button>
          )}
        </div>
      </div>
    )
  if (s.mode === 'measure') return null
  return (
    <div className="fp-line fp-outline-row">
      <span>
        <b>Outline</b>{' '}
        {area !== null
          ? `${area.toFixed(1)} m² to the outside of the walls, ${s.traceDone ? 'as you traced it' : `read from ${reading?.how ?? 'the drawing'}`}.`
          : s.busy
            ? 'reading…'
            : 'nothing read from this page: trace it.'}
      </span>
      <span className="fp-actions">
        {s.readings.length > 1 && !s.traceDone && (
          <button className="cl-link" onClick={nextReading}>
            Try another reading ({s.pick + 1} of {s.readings.length})
          </button>
        )}
        <button className="cl-link" onClick={startTrace}>
          {s.traceDone ? 'Trace again' : 'Trace it'}
        </button>
      </span>
    </div>
  )
}

export function FitPlanSheet() {
  const s = useFit()
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [zoom, setZoom] = useState(1)
  const [over, setOver] = useState(false)
  useModal(ref, s.open, closeFitSheet)
  if (!s.open) return null
  const take = (f: File | undefined | null) => {
    if (!f) return
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      useFit.setState({ error: 'Choose a PDF of the plan: a drawing set or a brochure page.' })
      return
    }
    void chooseFile(f)
  }
  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    take(e.dataTransfer.files?.[0])
  }
  const outline = currentOutline(s)
  return createPortal(
    <div className="cloud-ui cl-scrim" onPointerDown={e => e.target === e.currentTarget && closeFitSheet()}>
      <div
        ref={ref}
        className={`cl-sheet fp-sheet${over ? ' fp-over' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        onDragOver={e => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <header className="cl-head">
          <h2 id={id}>Fit a builder’s plan</h2>
          <button className="cl-x" aria-label="Close" onClick={closeFitSheet} data-autofocus>
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="cl-body fp-body">
          <p className="small muted">A project home’s or a published floor plan PDF: its outline goes on your block, to flip, turn, find its best spot and print a siting report. Only the outline comes in, not its rooms, doors or windows.</p>
          <div className="fp-fields">
            <label className="fp-field">
              <span>Plan name</span>
              <input value={s.name} maxLength={80} placeholder="e.g. The Acacia" onChange={e => setFitText({ name: e.target.value })} />
            </label>
            <label className="fp-field">
              <span>Plan from</span>
              <input value={s.source} maxLength={140} placeholder="Builder or website, and the drawing’s date" onChange={e => setFitText({ source: e.target.value })} />
            </label>
          </div>
          <div className="row">
            <button className={s.pdf ? 'cl-btn' : 'cl-btn primary'} onClick={() => file.current?.click()} disabled={!!s.busy}>
              {s.pdf ? 'Choose another PDF…' : 'Choose a PDF…'}
            </button>
            <span className="small muted">{s.pdf ? s.pdf.name : 'or drop one here'}</span>
            <input
              ref={file}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              onChange={e => {
                take(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </div>
          {s.error && (
            <p className="small fp-error" role="alert">
              {s.error}
            </p>
          )}
          {s.busy && (
            <p className="small muted" role="status">
              {s.busy}
            </p>
          )}
          {s.pdf && (
            <>
              <h3 className="fp-h">Pick the floor plan page</h3>
              <ul className="fp-pages">
                {s.pdf.pages.map(p => (
                  <li key={p.page}>
                    <button className={`fp-page${s.page?.page === p.page ? ' on' : ''}`} aria-pressed={s.page?.page === p.page} disabled={!!s.busy} onClick={() => void pickPage(p.page)}>
                      <img src={p.url} alt="" />
                      <span>
                        {p.page}. {p.title ?? 'Page'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {s.page && (
            <>
              <ScaleRow page={s.page} />
              <OutlineRow />
              <div className="fp-zoom row" role="group" aria-label="Zoom the page">
                {[1, 2, 4].map(z => (
                  <button key={z} className={`cl-btn${zoom === z ? ' on' : ''}`} aria-pressed={zoom === z} onClick={() => setZoom(z)}>
                    {z === 1 ? 'Whole page' : `${z}×`}
                  </button>
                ))}
              </div>
              <PageViewer page={s.page} zoom={zoom} />
              <p className="small muted">
                A builder’s floor area is often measured inside the walls, or leaves out a garage, porch or courtyard: compare it with the area the plan states, and trace it if it isn’t the outline you
                want.
              </p>
            </>
          )}
        </div>
        <footer className="fp-foot">
          <button className="cl-btn" onClick={closeFitSheet}>
            Cancel
          </button>
          <button className="cl-btn primary" disabled={!outline || !s.scale || !!s.busy || s.mode !== 'view'} onClick={() => void placeOutline()}>
            Put it on my block
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
