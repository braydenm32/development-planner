// The Measure and Note tools on the plan, kept out of PlanEditor itself. PlanEditor hands this the
// pointer, clicks and keys while one of the two tools is picked, and renders what it returns:
// `over` inside the plan's SVG (the ruler line, and every note on the floor), `html` beside it
// (the readout, and the box a note is typed in).
//
// Measure: click a point, then another, and on for a chain; the card shows the flat distance, the
// distance along the ground and the height for the last piece, from the survey's ground (the same
// ground as the RL readout), and the running total. Double-click, Enter or Esc finishes it; with
// "Keep measurements" on (the default) it stays on the plan as a dimension line (src/sketch) until
// it's deleted. Leaving the tool or the floor finishes it too.
// Note: click empty plan to add a short label, click a note to change or delete it.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import type { Terrain } from '../lib/terrain'
import type { Plan, PlanNote } from '../plan/model'
import { addNote, cleanNote, deleteNote, newNote, notesOf, updateNote } from '../plan/notes'
import { snap, type Guides } from '../plan/snap'
import { usePlan, type Tool } from '../plan/store'
import { addSketch, newSketch } from '../sketch/ops'
import { useSketch } from '../sketch/store'
import { measure, measureText } from './measure'
import { forTouch } from '../phone/words'
import { wrapWords } from '../components/declutter'
import { NoteBox, type Editing } from './NoteBox'
import { mmText } from '../shell/format'
import { Following } from '../pointer/Following'
import { useLiveValue } from '../pointer/liveValue'

export interface MeasureArgs {
  plan: Plan
  level: string
  tool: Tool
  survey: Survey
  terrain: Terrain
  /** House frame to screen pixels. */
  S: (p: Vec2) => Vec2
  /** The walls on this floor, which a measured point snaps to the ends of. */
  walls: Plan['walls']
  /** Snap distance in metres. */
  tol: number
  /** The sketch layer's snap points and lines. */
  guides: Guides
  /** A phone in View: nothing can be drawn. */
  viewOnly: boolean
  /** The plan's size in pixels, to keep the note box on screen. */
  size: { w: number; h: number }
  /** The plan's own snapping (wall faces and corners too, Shift for square), when it's handed in. */
  snapAt?: (raw: Vec2, o: { anchor?: Vec2 | null; points?: Vec2[]; free: boolean }) => Vec2
}

/** The ruler's points on one tool and floor; `done` when finished and not kept, shown until the next click. */
interface Ruler {
  key: string
  pts: Vec2[]
  done?: boolean
}

/** Pixels per character of a note's label, and the room round it, for finding the note under a click. */
const CHAR_PX = 6.6
const NOTE_PAD = 10
/** A note goes on another line past this many letters, its lines this far apart (px), so a long one doesn't run across the plan (overlap-16). */
const NOTE_CHARS = 24
const NOTE_LINE = 15

export function useMeasureNotes(a: MeasureArgs) {
  const { plan, level, tool, survey, terrain, S, walls, tol, guides, viewOnly, size } = a
  const active = !viewOnly && (tool === 'measure' || tool === 'note')
  // What is drawn or typed belongs to one tool on one floor; switching either drops it.
  const key = `${tool}|${level}`
  // `done`: finished and not kept (Keep measurements off), so it stays shown until the next click.
  const [pts, setPtsState] = useState<Ruler>({ key: '', pts: [] })
  // The same, for finishing it as the tool or floor changes (an effect's clean-up sees no newer state).
  const ptsRef = useRef<Ruler>(pts)
  const setPts = (v: Ruler) => {
    ptsRef.current = v
    setPtsState(v)
  }
  const keep = useSketch(s => s.keepMeasures)
  /** The measurement just kept, for the card's numbers, until the next click. */
  const [kept, setKept] = useState<{ key: string; pts: Vec2[] } | null>(null)
  /** The snapped pointer: the ruler and its card follow it, and the plan isn't drawn again (src/pointer/liveValue.ts). */
  const cursor = useLiveValue<Vec2 | null>(null)
  const [editState, setEditState] = useState<Editing | null>(null)
  // The box being typed in, also kept here so a blur that arrives as the box closes can't save it twice.
  const editRef = useRef<Editing | null>(null)
  const setEditing = (e: Editing | null) => {
    editRef.current = e
    setEditState(e)
  }
  const edit = editState && editState.key === key ? editState : null
  const placed = pts.key === key ? pts.pts : []
  const done = pts.key === key && !!pts.done
  const notes = notesOf(plan).filter(n => n.level === level)

  /**
   * Finish the measurement being made: kept on the plan (one undo step) when it has two points and
   * Keep measurements is on, else left showing until the next click.
   */
  const finishMeasure = (from: Ruler = ptsRef.current) => {
    const ps = from.pts
    if (from.done || ps.length < 2) return
    if (useSketch.getState().keepMeasures) {
      const lvl = from.key.split('|')[1]
      usePlan.getState().commit(p => addSketch(p, newSketch(lvl, 'measure', ps)))
      setKept({ key: from.key, pts: ps })
      setPts({ key: from.key, pts: [] })
    } else setPts({ ...from, done: true })
  }
  /** Keep the one showing, with Keep measurements off. */
  const keepThis = () => {
    const ps = ptsRef.current.pts
    if (ps.length < 2) return
    usePlan.getState().commit(p => addSketch(p, newSketch(level, 'measure', ps)))
    setKept({ key, pts: ps })
    setPts({ key, pts: [] })
  }
  // Leaving the tool or the floor finishes it (kept, when that's on), then drops it: the clean-up
  // runs as the key changes, so coming back starts afresh.
  useEffect(
    () => () => {
      finishMeasure()
      setPts({ key: '', pts: [] })
      setKept(null)
    },
    // Once for each tool and floor; finishMeasure reads the latest points from its ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  )

  // Where the rooms' names are written on the screen, for the notes to keep off.
  const names = notes.length
    ? plan.rooms.filter(r => r.level === level).map(r => ({ at: S(r.at), half: (Math.min(r.name.length, NOTE_CHARS) * CHAR_PX) / 2 }))
    : []
  /** A note's words in their lines, right of its dot and level with it, or wherever else round the dot they miss the rooms' names. */
  const placeNote = (n: PlanNote): { lines: string[]; x: number; top: number; left: boolean } => {
    const [x, y] = S(n.at)
    const lines = wrapWords(n.text, NOTE_CHARS)
    const w = Math.max(...lines.map(l => l.length)) * CHAR_PX
    const tall = (lines.length - 1) * NOTE_LINE
    const spots = [false, true].flatMap(left => [y - tall / 2, y - tall, y, y - tall - 12, y + 12].map(top => ({ lines, x: left ? x - 8 : x + 8, top, left })))
    const clear = (s: (typeof spots)[number]) => {
      const from = s.left ? s.x - w : s.x
      return names.every(({ at: [rx, ry], half }) => from > rx + half || from + w < rx - half || s.top - 8 > ry - 3 || s.top + tall + 8 < ry - 20)
    }
    return spots.find(clear) ?? spots[0]
  }

  const noteAt = (world: Vec2): PlanNote | undefined => {
    const [px, py] = S(world)
    return [...notes].reverse().find(n => {
      const [x, y] = S(n.at)
      if (Math.abs(px - x) <= NOTE_PAD && Math.abs(py - y) <= NOTE_PAD) return true
      const p = placeNote(n)
      const along = p.left ? p.x - px : px - p.x
      return along >= 0 && along <= Math.max(...p.lines.map(l => l.length)) * CHAR_PX + NOTE_PAD && py >= p.top - NOTE_PAD && py <= p.top + (p.lines.length - 1) * NOTE_LINE + NOTE_PAD
    })
  }

  const finish = (save: boolean) => {
    const e = editRef.current
    setEditing(null)
    if (!e || !save) return
    const text = cleanNote(e.text)
    const st = usePlan.getState()
    if (e.id === null) {
      if (text) st.commit(p => addNote(p, newNote(e.key.split('|')[1], e.at, text)))
    } else if (!text) st.commit(p => deleteNote(p, e.id!))
    else if (text !== notesOf(st.plan!).find(n => n.id === e.id)?.text) st.commit(p => updateNote(p, e.id!, { text }))
  }

  const snapped = (world: Vec2, free: boolean) => {
    const o = { free, anchor: done ? null : (placed.at(-1) ?? null), points: placed.slice(0, 1) }
    return a.snapAt ? a.snapAt(world, o) : snap(world, { walls, tol, guides, ...o }).p
  }

  const move = (world: Vec2, free: boolean) => {
    if (tool !== 'measure') return
    cursor.set(snapped(world, free))
  }

  /** A click on the plan: true when this took it. */
  const click = (world: Vec2, free: boolean): boolean => {
    if (!active) return false
    if (tool === 'measure') {
      const p = snapped(world, free)
      const last = placed.at(-1)
      // The second click of a double-click lands on the point just put down.
      if (!done && last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.005) return true
      // Each click adds a piece; once one is finished, a click starts the next.
      setKept(null)
      setPts({ key, pts: done ? [p] : [...placed, p] })
      return true
    }
    const hit = noteAt(world)
    if (hit) setEditing({ key, id: hit.id, at: hit.at, text: hit.text })
    else setEditing({ key, id: null, at: world, text: '' })
    return true
  }

  /** A double-click finishes the measurement. True when this took it. */
  const dblclick = (): boolean => {
    if (!active || tool !== 'measure') return false
    finishMeasure()
    return true
  }

  /** Enter finishes the measurement; Esc finishes it, then ends the tool. True when this took the key. */
  const onKey = (e: KeyboardEvent): boolean => {
    if (!active) return false
    if (e.key === 'Enter' && tool === 'measure' && placed.length >= 2 && !done) {
      finishMeasure()
      return true
    }
    if (e.key === 'Escape') {
      // As in every drawing tool: the first Esc ends the measurement under way, the next goes back to Select.
      if (tool === 'measure' && placed.length && !done) {
        if (placed.length >= 2) finishMeasure()
        else setPts({ key: '', pts: [] })
        return true
      }
      finishMeasure()
      setPts({ key: '', pts: [] })
      setEditing(null)
      usePlan.getState().setTool('select')
      return true
    }
    return false
  }

  // ---- drawing ----

  // The chain so far, and on to the pointer while it's still being made (or the one just kept).
  const shownPts = kept && kept.key === key && !placed.length ? kept.pts : placed
  /** The points of the measurement with the pointer there. */
  const lineTo = (at: Vec2 | null): Vec2[] => {
    // Straight after a click the pointer is still on the point just put down: the card keeps the piece
    // just finished until the pointer moves, where it used to read 0 for the piece not yet begun.
    const last = placed.at(-1)
    const still = !!at && !!last && Math.hypot(at[0] - last[0], at[1] - last[1]) < 0.005
    return !done && last && at && !still ? [...placed, at] : shownPts
  }

  // The measurement's line, dots and lengths.
  const rulerOf = (drawnLine: Vec2[]) => drawnLine.length > 1 && (
    <g className="measure-line">
      <path d={`M${drawnLine.map(p => S(p).join(' ')).join('L')}`} className={done ? 'done' : 'draft'} />
      {placed.map((p, i) => (
        <circle key={i} cx={S(p)[0]} cy={S(p)[1]} r={4.5} />
      ))}
      {drawnLine.slice(1).map((p, i) => {
        const q = drawnLine[i]
        return (
          <text key={i} x={(S(q)[0] + S(p)[0]) / 2} y={(S(q)[1] + S(p)[1]) / 2 - 8} textAnchor="middle">
            {mmText(Math.hypot(p[0] - q[0], p[1] - q[1]))}
          </text>
        )
      })}
    </g>
  )

  const over: ReactNode = (
    <g className="measure-layer">
      {notes.map(n => {
        const [x, y] = S(n.at)
        const open = edit?.id === n.id
        const p = placeNote(n)
        return (
          <g key={n.id} className={`plan-note${open ? ' open' : ''}`}>
            <circle cx={x} cy={y} r={3.5} />
            <text x={p.x} y={p.top + 4} textAnchor={p.left ? 'end' : undefined}>
              {p.lines.map((l, i) => (
                <tspan key={i} x={p.x} dy={i ? NOTE_LINE : 0}>
                  {i < p.lines.length - 1 ? `${l} ` : l}
                </tspan>
              ))}
            </text>
          </g>
        )
      })}
      {/* A finished measurement stays put: it is part of the plan's drawing (and of a saved picture of it). */}
      {done && tool === 'measure' && rulerOf(placed)}
    </g>
  )

  // What follows the pointer (the measurement being made, the dot before its first point) is drawn
  // on the plan's top sheet, not in the plan: a pointer move then redraws that sheet alone.
  const liveOver: ReactNode = (
    <Following value={cursor}>
      {at => {
        const drawnLine = tool === 'measure' && placed.length > 0 ? lineTo(at) : []
        return (
          <g className="measure-layer">
            {!done && rulerOf(drawnLine)}
            {tool === 'measure' && placed.length === 0 && at && <circle className="measure-cursor" cx={S(at)[0]} cy={S(at)[1]} r={4} />}
            {/* The first point alone (a finger has no pointer to draw on to): marked, so the second tap knows where it's from (PH-29). */}
            {drawnLine.length === 1 && (
              <g className="measure-line">
                <circle cx={S(drawnLine[0])[0]} cy={S(drawnLine[0])[1]} r={4.5} />
              </g>
            )}
          </g>
        )
      }}
    </Following>
  )

  const hint = placed.length ? 'Click the next point.' : 'Click a start point on the plan, then each point after it.'

  /** The card's words: the last piece's numbers and the total, or what to click. */
  const numbers = (at: Vec2 | null) => {
    const line = lineTo(at)
    if (line.length < 2) return <span className="muted">{forTouch(`${hint} Esc finishes.`)}</span>
    const m = measure(line[line.length - 2], line[line.length - 1], plan.placement, survey, terrain.grid)
    const txt = measureText(m)
    const total = line.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0)
    return (
      <>
        <span>
          Flat <b>{txt.flat}</b>
        </span>
        <span>
          Along the ground <b>{txt.sloped}</b>
        </span>
        <span>
          Height <b>{txt.rise}</b>
        </span>
        {m.rlA !== null && m.rlB !== null && (
          <span className="muted">
            Ground RL {m.rlA.toFixed(2)} → {m.rlB.toFixed(2)}
          </span>
        )}
        {line.length > 2 && (
          <span>
            Total <b>{mmText(total)}</b>
          </span>
        )}
        {!keep && placed.length >= 2 && (
          <button className="secondary small" onClick={keepThis}>
            Keep
          </button>
        )}
        {placed.length > 0 && (
          <button className="plain small" onClick={() => setPts({ key: '', pts: [] })}>
            Clear
          </button>
        )}
      </>
    )
  }

  const html: ReactNode = (
    <>
      {tool === 'measure' && !viewOnly && (
        <div className="measure-card" role="status" aria-live="polite">
          <Following value={cursor}>{numbers}</Following>
          <label className="check measure-keep">
            <input type="checkbox" checked={keep} onChange={e => useSketch.getState().setKeepMeasures(e.target.checked)} />
            Keep measurements
          </label>
        </div>
      )}
      {edit && <NoteBox edit={edit} at={((p): Vec2 => [Math.max(8, Math.min(p[0], size.w - 300)), Math.max(8, Math.min(p[1], size.h - 60))])(S(edit.at))} onText={text => setEditing({ ...edit, text })} onDone={finish} />}
    </>
  )

  return {
    active,
    move,
    click,
    dblclick,
    key: onKey,
    over,
    live: liveOver,
    html,
    drawing: tool === 'measure' && placed.length > 0 && !done,
    /** The measurement's last point, while one is under way (a drag from it carries on: src/pointer/dragDraw.ts). */
    last: tool === 'measure' && !done ? (placed.at(-1) ?? null) : null,
    /** Take the last point off, as Undo does part way through. */
    back: () => setPts({ key, pts: placed.slice(0, -1) }),
    /** Drop a measurement's first point, keeping nothing (a drag that turned into a pinch). */
    drop: () => {
      if (ptsRef.current.pts.length < 2) setPts({ key: '', pts: [] })
    },
  }
}
