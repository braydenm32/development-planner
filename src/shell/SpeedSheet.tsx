// Help › Speed, as a sheet over whatever is open: when the numbers follow the drawing, and the
// speed readout (src/speed). It was Design › More › Speed, though it sets every area's numbers.

import { useRef } from 'react'
import { useModal } from '../nav/useModal'
import { closeSpeedSheet, useSpeedSheet } from './keyboardHelpStore'
import { lazily } from './lazily'

// Fetched when the sheet first opens, as it was under More.
const SpeedSection = lazily(() => import('../speed/SpeedSection').then(m => m.SpeedSection))

export function SpeedSheet() {
  const open = useSpeedSheet(s => s.open)
  const sheet = useRef<HTMLDivElement>(null)
  // Tab stays in the sheet, Esc closes it and focus goes back where it was (src/nav/useModal.ts).
  useModal(sheet, open, closeSpeedSheet)
  if (!open) return null
  return (
    <div className="kbd-scrim" onPointerDown={e => e.target === e.currentTarget && closeSpeedSheet()}>
      <div ref={sheet} className="kbd-sheet speed-sheet" role="dialog" aria-modal="true" aria-labelledby="speed-title">
        <header>
          <h2 id="speed-title">Speed</h2>
          <button className="secondary" onClick={closeSpeedSheet} data-autofocus>
            Close
          </button>
        </header>
        <SpeedSection />
      </div>
    </div>
  )
}
