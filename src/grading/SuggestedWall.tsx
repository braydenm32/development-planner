// A suggested retaining wall on the plan: a dashed line with its number and height, and Add and
// Dismiss beside it (none on a phone in View). An implied wall (a vertical edge of the cut and
// fill) says so, and has Add only: it's in the design already.

import { pathLength, type Vec2 } from '../lib/geom'
import type { WallSuggestion } from './suggest'
import { tagSize } from './tags'

/** One suggested wall's tag: its number and height, with Add and Dismiss beside it. Its dashed line is drawn under every tag. */
export function Suggested({ n, s, at, readOnly, onAdd, onDismiss, onSlope }: { n: number; s: WallSuggestion; at: Vec2; readOnly: boolean; onAdd: () => void; onDismiss: () => void; onSlope?: () => void }) {
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()
  const implied = s.rule === 'implied'
  // An open edge of a retaining wall's level ground: Add walls it, Slope batters it back to the ground.
  const open = s.edge === 'open' && !!onSlope
  const { label, w } = tagSize(s.height, !readOnly, implied, open)
  // What Add makes, said before it's pressed (TI-16): its length, turning corners as it does, and the height it'll hold back.
  const makes = `${pathLength(s.path).toFixed(1)} m${s.path.length > 2 ? ' round the corner' : ''}, holding back ${(s.adds ?? s.height).toFixed(2)} m`
  return (
    <g className={`grade-suggest ${s.kind}${implied ? ' implied' : ''}${open ? ' open' : ''}`} aria-label={`${open ? 'Open edge' : implied ? 'Implied retaining wall' : 'Suggested retaining wall'} ${n}: ${s.why}`}>
      <title>{`${s.why}. Add makes a wall ${makes}.${open ? ' Slope batters it back to the natural ground instead.' : ''}`}</title>
      <g transform={`translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})`}>
        <rect className="grade-suggest-tag" x={-w / 2} y={-10} width={w} height={20} rx={3} />
        <rect className="grade-suggest-n" x={-w / 2 + 3} y={-7} width={14} height={14} rx={2} />
        <text className="grade-suggest-n-text" x={-w / 2 + 10} y={1} textAnchor="middle" dominantBaseline="middle">
          {n}
        </text>
        <text className="grade-suggest-text" x={10} y={1} textAnchor="middle" dominantBaseline="middle">
          {label}
        </text>
        {!readOnly && (
          <>
            <g className="grade-suggest-btn add" role="button" aria-label={implied ? `Add implied wall ${n} as a retaining wall, ${makes}` : `Add suggested wall ${n}, ${makes}`} transform={`translate(${w / 2 + 4} -12)`} onPointerDown={stop} onPointerUp={stop} onClick={onAdd}>
              {/* 24 px high, and Dismiss 24 px square: the least a pointer target should be (WCAG 2.5.8). An unseen
                  band round each takes a finger's tap 44 px tall, the two meeting in the gap between them (AP-15). */}
              <rect width={34} height={24} rx={3} />
              <rect className="hit" x={-2} y={-10} width={38} height={44} />
              <text x={17} y={13} textAnchor="middle" dominantBaseline="middle">
                Add
              </text>
            </g>
            {open && (
              <g className="grade-suggest-btn" role="button" aria-label={`Slope open edge ${n} back to the natural ground`} transform={`translate(${w / 2 + 42} -12)`} onPointerDown={stop} onPointerUp={stop} onClick={onSlope}>
                <rect width={44} height={24} rx={3} />
                <rect className="hit" x={-2} y={-10} width={48} height={44} />
                <text x={22} y={13} textAnchor="middle" dominantBaseline="middle">
                  Slope
                </text>
              </g>
            )}
            {!implied && (
            <g className="grade-suggest-btn" role="button" aria-label={`Dismiss suggested wall ${n}`} transform={`translate(${w / 2 + 42} -12)`} onPointerDown={stop} onPointerUp={stop} onClick={onDismiss}>
              <rect width={24} height={24} rx={3} />
              <rect className="hit" x={-2} y={-10} width={28} height={44} />
              <text x={12} y={13} textAnchor="middle" dominantBaseline="middle">
                ×
              </text>
            </g>
            )}
          </>
        )}
      </g>
    </g>
  )
}
