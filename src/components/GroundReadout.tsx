// The line under the 3D view that reads the ground the pointer is over. What it reads is kept
// here, not in the app's own state, so pointing at the ground redraws this line and nothing else.

import { usePointed } from './groundPointed'

export function GroundReadout() {
  const hover = usePointed(s => s.hover)
  return (
    <div className="readout">
      {hover ? (
        <>
          <span>E {hover.e.toFixed(2)}</span>
          <span>N {hover.n.toFixed(2)}</span>
          <span>
            <b>RL {hover.rl.toFixed(2)}</b>
          </span>
          {hover.label && <span className="muted">{hover.label}</span>}
        </>
      ) : (
        <span className="muted">
          Point at the ground to read its level.
          <span className="controls-hint"> Drag to orbit, scroll to zoom, right-drag to pan; or use the arrow keys, + and −.</span>
        </span>
      )}
    </div>
  )
}
