// The grading brush's card beside the rail while it's in hand (TI-22), like the other tools' cards:
// Cut, Fill or the eraser, the level, the size, and Done. Cut and fill's fold keeps the painted list.
// On a phone it’s one line, as the other tools’ cards are there, its options a tap away, so
// there’s plan left above it to paint on.

import { useState } from 'react'
import { usePhone } from '../phone/device'
import { usePlan } from '../plan/store'
import { BrushControls } from './GradingPanel'
import { BRUSH_KEY, stopBrush, useBrush } from './store'

export function BrushCard() {
  const on = useBrush(s => s.on)
  if (!on) return null
  return <Card />
}

function Card() {
  const plan = usePlan(s => s.plan)
  const compact = usePhone()
  // Folded each time the brush is picked up.
  const [open, setOpen] = useState(false)
  if (!plan) return null
  return (
    <section className={`float-card tool-card brush-card${compact ? ' compact' : ''}`} aria-label="Grading brush tool">
      <header>
        <h2>
          Grading brush <kbd>{BRUSH_KEY}</kbd>
        </h2>
        {compact && (
          <button className="plain small" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? 'Hide options' : 'Options'}
          </button>
        )}
        <button className="plain small" onClick={stopBrush} title="Put the brush down (Esc)">
          Done
        </button>
      </header>
      {(!compact || open) && (
        <div className="tool-options">
          <BrushControls plan={plan} />
        </div>
      )}
    </section>
  )
}
