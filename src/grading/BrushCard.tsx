// The grading brush's card beside the rail while it's in hand (TI-22), like the other tools' cards:
// Cut, Fill or the eraser, the level, the size, and Done. Cut and fill's fold keeps the painted list.

import { usePlan } from '../plan/store'
import { BrushControls } from './GradingPanel'
import { BRUSH_KEY, stopBrush, useBrush } from './store'

export function BrushCard() {
  const on = useBrush(s => s.on)
  const plan = usePlan(s => s.plan)
  if (!on || !plan) return null
  return (
    <section className="float-card tool-card brush-card" aria-label="Grading brush tool">
      <header>
        <h2>
          Grading brush <kbd>{BRUSH_KEY}</kbd>
        </h2>
        <button className="plain small" onClick={stopBrush} title="Put the brush down (Esc)">
          Done
        </button>
      </header>
      <div className="tool-options">
        <BrushControls plan={plan} />
      </div>
    </section>
  )
}
