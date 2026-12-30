// "Is this survey in metres?": asked before a survey opens when the unit it's marked with makes a
// block of next to nothing and metres make a sensible one (./units.ts).

import { useLayoutEffect, useRef } from 'react'
import { enterSubmits } from '../nav/enterSubmits'
import { useModal } from '../nav/useModal'
import { useSafety } from './store'

const area = (m2: number) => (m2 < 1 ? 'less than 1 m²' : `${Math.round(m2).toLocaleString()} m²`)

export function UnitsSheet() {
  const ask = useSafety(s => s.units)
  const answer = useRef(ask?.answer)
  useLayoutEffect(() => {
    answer.current = ask?.answer
  })
  const sheet = useRef<HTMLDivElement>(null)
  // Focus starts on Cancel and Tab stays in the sheet; Esc cancels (src/nav/useModal.ts).
  useModal(sheet, !!ask, () => answer.current?.(null))
  if (!ask) return null
  return (
    <div className="sf-scrim" onPointerDown={e => e.target === e.currentTarget && ask.answer(null)}>
      <div ref={sheet} className="sf-sheet sf-units" role="dialog" aria-modal="true" aria-labelledby="sf-units-title" onKeyDown={enterSubmits}>
        <div className="sf-grab" aria-hidden="true" />
        <header className="sf-head">
          <span className="sf-step">Check before it opens</span>
          <h2 id="sf-units-title">Is this survey in metres?</h2>
        </header>
        <div className="sf-body">
          <p className="sf-lede">
            <b>{ask.fileName}</b> says it’s drawn in {ask.unit}, which makes the block {area(ask.asMarked)}. In metres the block is {area(ask.inMetres)}.
          </p>
        </div>
        <footer className="sf-actions">
          <button className="sf-btn" onClick={() => ask.answer(null)} data-autofocus>
            Cancel
          </button>
          <button className="sf-btn" onClick={() => ask.answer('marked')}>
            No, {ask.unit}
          </button>
          <button className="sf-btn primary" onClick={() => ask.answer('metres')}>
            Yes, metres
          </button>
        </footer>
      </div>
    </div>
  )
}
