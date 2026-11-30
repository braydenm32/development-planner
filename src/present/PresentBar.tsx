// What shows over the house while presenting: Done, the camera spots, back and next, and a line
// on how to move. The keys (arrows, 1–4, Esc) are taken before the 3D view's own, so an arrow
// steps to the next spot rather than turning the view. The page goes full screen where the
// browser allows it; leaving full screen (the browser's own Esc) ends presenting too.

import { useEffect } from 'react'
import { Icon } from '../nav/icons'
import './present.css'
import { shortcutAllowed } from '../nav/keys'
import { presentKey, SPOTS } from './spots'
import { usePresent } from './store'

const leave = () => usePresent.getState().stop()

export function PresentBar({ phone }: { phone: boolean }) {
  const spot = usePresent(s => s.spot)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !shortcutAllowed(e)) return
      const move = presentKey(e.key)
      if (!move) return
      // A focused button takes Space and Enter as a press.
      if (e.key === ' ' && e.target instanceof HTMLButtonElement) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if ('leave' in move) leave()
      else if ('step' in move) usePresent.getState().step(move.step)
      else usePresent.getState().goTo(move.to)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  useFullScreen()

  const step = usePresent.getState().step
  return (
    <div className="present-bar" role="group" aria-label="Presenting">
      <button className="preset-done" onClick={leave}>
        <Icon name="chevL" size={17} /> Done
      </button>
      <div className="preset-group present-spots" role="group" aria-label="Camera spots">
        <button className="present-step" onClick={() => step(-1)} aria-label="Back a spot" title="Back a spot (←)">
          <Icon name="chevL" size={16} />
        </button>
        {SPOTS.map((s, i) => (
          <button key={s.id} className={i === spot ? 'on' : ''} aria-pressed={i === spot} onClick={() => usePresent.getState().goTo(i)} title={`${s.label} (${i + 1})`}>
            {s.label}
          </button>
        ))}
        <button className="present-step" onClick={() => step(1)} aria-label="Next spot" title="Next spot (→)">
          <Icon name="chevR" size={16} />
        </button>
      </div>
      <p className="present-hint" aria-live="polite">
        <span className="sr-only">{SPOTS[spot].label}. </span>
        {phone ? 'Swipe to move between spots' : '← → or a sideways drag to move · Esc to leave'}
      </p>
    </div>
  )
}

/** Full screen while presenting, where the browser has it; leaving it some other way ends presenting. */
function useFullScreen() {
  useEffect(() => {
    const root = document.documentElement
    if (!root.requestFullscreen || document.fullscreenElement) return
    let entered = false
    const onChange = () => {
      if (document.fullscreenElement) entered = true
      else if (entered) leave()
    }
    document.addEventListener('fullscreenchange', onChange)
    root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
      // Not allowed here (an iPhone, a frame): the app's own full screen still holds.
    })
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (entered && document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])
}
