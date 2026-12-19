// The grading brush's part of Design › Ground › Cut and fill: Cut, Fill or the eraser, the level and the
// brush size, and the painted areas with their own cut and fill.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Num, Select } from '../components/fields'
import { AREA_KINDS, areaKind, type Plan } from '../plan/model'
import { showToast } from '../safety/store'
import { levelByTyping, type TypedShape } from './typedLevel'
import { housePadRL } from '../plan/platforms'
import { usePlan } from '../plan/store'
import type { Earth } from '../plan/useEarthworks'
import { areaM2, areaName, BRUSH_MAX, BRUSH_MIN, type BrushMode, type GradeArea, type GradeMode } from './model'
import { ownVolumes } from './ownVolumes'
import { beginBrush, BRUSH_KEY, setBrushLevel, setBrushMode, setBrushRadius, startLevelPick, stopBrush, stopLevelPick, useBrush } from './store'
import { brushNow } from './words'
import { forTouch } from '../phone/words'
import { usePhone } from '../phone/device'

const MODES: { id: BrushMode; label: string }[] = [
  { id: 'cut', label: 'Cut' },
  { id: 'fill', label: 'Fill' },
  { id: 'erase', label: 'Eraser' },
]

const m3 = (v: number) => (v < 0.05 ? 'none' : `${v.toFixed(1)} m³`)

const useOwnVolumes = (earth: Earth | null, areas: GradeArea[]) => useMemo(() => ownVolumes(earth, areas), [earth, areas])

const removeArea = (id: string) =>
  usePlan.getState().commit(p => {
    const g = p.grading
    if (!g) return p
    const areas = g.areas.filter(a => a.id !== id)
    if (areas.length || g.dismissed?.length) return { ...p, grading: { ...g, areas } }
    const rest = { ...p }
    delete rest.grading
    return rest
  })

/**
 * The brush's controls: Cut, Fill or the eraser, the level, the size, and Paint or Done. In the
 * brush's card beside the rail while it's in hand (TI-22), and in Cut and fill's fold while it isn't.
 */
export function BrushControls({ plan }: { plan: Plan }) {
  const brush = useBrush()
  // Until one is set, the level shown (and painted to) is the house pad's.
  const level = brush.rl ?? Math.round(housePadRL(plan) * 100) / 100
  // On a phone the sheet shows its top, a long way above the brush: picking the brush brings its controls into the sheet (AP-07).
  const phone = usePhone()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (brush.on && phone) box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [brush.on, phone])
  return (
    <div ref={box} className="grade-controls">
      {brush.on && (
        <p className="grade-now" role="status">
          {brushNow(brush.mode, brush.picking, level)} {forTouch('Drag on the plan to paint (a finger on a phone; two fingers move the plan). Each stroke is one Undo. [ and ] change the size.')}
        </p>
      )}
      {/* With the brush in hand, the line above says what it does and the controls come next (AP-07). */}
      {!brush.on && (
        <p className="muted small explain">
          Paint ground to bring it to a level. Cut lowers ground above the level and leaves lower ground alone; Fill raises ground below it and leaves higher ground alone.
          Batters slope from the painted edge at the slopes above.
        </p>
      )}
      <div className="grade-seg" role="radiogroup" aria-label="Brush">
        {MODES.map(m => (
          <button key={m.id} type="button" role="radio" aria-checked={brush.mode === m.id} className={brush.mode === m.id ? 'on' : ''} onClick={() => setBrushMode(m.id)}>
            {m.id !== 'erase' && <span className={`sw ${m.id}`} aria-hidden="true" />}
            {m.label}
          </button>
        ))}
      </div>
      {brush.mode !== 'erase' && (
        <>
          <Num label={brush.mode === 'cut' ? 'Cut down to' : 'Fill up to'} unit="RL" value={level} onCommit={setBrushLevel} />
          <div className="row">
            <button className="secondary" aria-pressed={brush.picking} onClick={() => (brush.picking ? stopLevelPick() : (beginBrush(), startLevelPick()))}>
              {brush.picking ? forTouch('Picking… (Esc stops)') : 'Pick a level'}
            </button>
            <span className="muted small">A contour, or a spot on the ground.</span>
          </div>
        </>
      )}
      <label className="grade-size">
        <span>Brush size</span>
        <input type="range" min={BRUSH_MIN} max={BRUSH_MAX} step={0.25} value={brush.radius} onChange={e => setBrushRadius(Number(e.target.value))} aria-label="Brush radius in metres" />
        <span>{(brush.radius * 2).toFixed(1)} m across</span>
      </label>
      <div className="row">
        {brush.on && !brush.picking ? (
          <button className="primary" onClick={stopBrush}>
            Done painting
          </button>
        ) : (
          <button className="primary" onClick={() => beginBrush()} aria-keyshortcuts={BRUSH_KEY}>
            {brush.mode === 'erase' ? 'Rub out on the plan' : 'Paint on the plan'} <kbd aria-hidden="true">{BRUSH_KEY}</kbd>
          </button>
        )}
      </div>

    </div>
  )
}

/** The grading brush in Cut and fill's fold: its controls while it's down, and the painted areas with their own cut and fill. */
export function BrushSection({ plan, earth }: { plan: Plan; earth: Earth | null }) {
  const brush = useBrush()
  const areas = plan.grading?.areas ?? []
  const own = useOwnVolumes(earth, areas)
  return (
    <section className="grade-panel" aria-label="Grading brush">
      {brush.on ? (
        <p className="muted small">The brush’s settings are in its card beside the tools. Painted ground is picked on the plan, and Delete takes it away.</p>
      ) : (
        <BrushControls plan={plan} />
      )}
      <LevelByTyping plan={plan} />

      {areas.length > 0 && (
        <>
          <h4>Painted ground</h4>
          <ul className="grade-list">
            {areas.map(a => {
              const v = own.get(a.id)
              return (
                <li key={a.id}>
                  <div className="head">
                    <span className={`sw ${a.mode}`} aria-hidden="true" />
                    <strong>{areaName(a)}</strong>
                    <span className="muted">{areaM2(a, plan.grading?.cell).toFixed(0)} m²</span>
                  </div>
                  {v && (
                    <span className="muted small">
                      Its own cut {m3(v.cut)}, fill {m3(v.fill)}, batters included
                    </span>
                  )}
                  <div className="actions">
                    <button
                      className="link"
                      onClick={() => {
                        setBrushMode(a.mode)
                        setBrushLevel(a.rl)
                        beginBrush()
                      }}
                    >
                      Paint more
                    </button>
                    <button className="link" onClick={() => removeArea(a.id)}>
                      Remove
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          {own.get('') && (
            <p className="muted small">
              All painted ground: cut {m3(own.get('')!.cut)}, fill {m3(own.get('')!.fill)}. The totals above include it.
            </p>
          )}
        </>
      )}
    </section>
  )
}

type TypedWhat = 'rect' | string

/**
 * Level an area by typing (AP-02): the brush's work from the keyboard. Pick an outdoor area or give
 * a rectangle (its middle from the house's middle, and its size), then Cut or Fill and a level.
 */
function LevelByTyping({ plan }: { plan: Plan }) {
  const brush = useBrush()
  const [what, setWhat] = useState<TypedWhat>(() => plan.areas[0]?.id ?? 'rect')
  const [mode, setMode] = useState<GradeMode>('cut')
  const [rl, setRl] = useState<number>(() => brush.rl ?? Math.round(housePadRL(plan) * 100) / 100)
  const [rect, setRect] = useState({ east: 0, north: -12, width: 8, depth: 6 })
  const options = [...plan.areas.map(a => ({ id: a.id, label: a.name.trim() || AREA_KINDS.find(k => k.id === areaKind(a))?.label || 'Outdoor area' })), { id: 'rect', label: 'A rectangle' }]
  const shape: TypedShape = what === 'rect' || !plan.areas.some(a => a.id === what) ? { kind: 'rect', ...rect } : { kind: 'area', id: what }
  const go = () => {
    const before = usePlan.getState().plan
    if (!before) return
    const next = levelByTyping(before, shape, mode, rl)
    if (next === before) {
      showToast({ text: 'That covers no ground on the block: nothing was levelled.' })
      return
    }
    usePlan.getState().commit(() => next)
    const after = usePlan.getState().plan
    const made = after?.grading?.areas.find(a => a.mode === mode && Math.abs(a.rl - rl) < 0.0005)
    if (made) usePlan.getState().select({ type: 'grade', id: made.id })
    showToast({
      text: `Ground ${mode === 'cut' ? 'cut down' : 'filled up'} to RL ${rl.toFixed(2)}. Delete takes it away.`,
      undo: () => {
        if (usePlan.getState().plan === after) usePlan.getState().undo()
      },
    })
  }
  return (
    <details className="cf-fold grade-typed">
      <summary>Level an area by typing</summary>
      <div className="grade-typed-body">
        <Select<TypedWhat> label="Ground to level" value={shape.kind === 'rect' ? 'rect' : shape.id} options={options} onChange={setWhat} />
        {shape.kind === 'rect' && (
          <>
            <Num label="Its middle, east of the house’s middle (west below 0)" unit="m" value={rect.east} onCommit={east => setRect({ ...rect, east })} />
            <Num label="Its middle, north of the house’s middle (south below 0)" unit="m" value={rect.north} onCommit={north => setRect({ ...rect, north })} />
            <Num label="Width, east to west" unit="m" min={0.5} value={rect.width} onCommit={width => setRect({ ...rect, width })} />
            <Num label="Depth, north to south" unit="m" min={0.5} value={rect.depth} onCommit={depth => setRect({ ...rect, depth })} />
          </>
        )}
        <Select<GradeMode>
          label="Cut or fill"
          value={mode}
          options={[
            { id: 'cut', label: 'Cut down to the level' },
            { id: 'fill', label: 'Fill up to the level' },
          ]}
          onChange={setMode}
        />
        <Num label="Level" unit="RL" value={rl} onCommit={setRl} />
        <div className="row">
          <button className="secondary" onClick={go}>
            Level it
          </button>
        </div>
      </div>
    </details>
  )
}
