// The review sheet, the layer review, the Undo toast and the one file picker, mounted once by the
// app in both layouts (and over the start screen and the Projects home).

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { enterSubmits } from '../nav/enterSubmits'
import { useModal } from '../nav/useModal'
import { useRouter } from '../nav/router'
import type { ProjectThumbnail } from '../projects/types'
import { importPlanFrom, openFile } from './flows'
import { LayersSheet } from './LayersSheet'
import { OtherTabSheet } from '../projects/OtherTab'
import { chooseInReview, dismissToast, pickedFor, registerPicked, registerPicker, toastSpot, undoToast, useSafety, type PickMode, type Toast } from './store'
import { sayFileError } from './surveyor'

/** A north-up drawing of the block with the house on it. */
function BlockThumb({ t, label }: { t: ProjectThumbnail | null | undefined; label?: string }) {
  if (!t) return null
  return (
    <svg className="sf-thumb" viewBox={t.viewBox} preserveAspectRatio="xMidYMid meet" role="img" aria-label={label ?? 'The block with the house on it'}>
      <path className="sf-block" d={t.block} />
      {t.house && <path className="sf-house" d={t.house} />}
    </svg>
  )
}

function ReviewSheet() {
  const review = useSafety(s => s.review)
  const answer = useRef(review?.answer)
  useLayoutEffect(() => {
    answer.current = review?.answer
  })
  const sheet = useRef<HTMLDivElement>(null)
  // Focus starts on Cancel and Tab stays in the sheet; Esc cancels; focus goes back where it was (src/nav/useModal.ts).
  useModal(sheet, !!review, () => answer.current?.(null))
  if (!review) return null
  const choice = review.choices?.find(c => c.id === review.choice)
  return (
    <div className="sf-scrim" onPointerDown={e => e.target === e.currentTarget && review.answer(null)}>
      <div ref={sheet} className={`sf-sheet sf-${review.kind}`} role="dialog" aria-modal="true" aria-labelledby="sf-title" onKeyDown={enterSubmits}>
        <div className="sf-grab" aria-hidden="true" />
        <header className="sf-head">
          <span className="sf-step">{review.replaces ? 'Review before it changes' : review.kind === 'starter' ? 'Check before it goes in' : 'Check before it opens'}</span>
          <h2 id="sf-title">{review.title}</h2>
        </header>
        <div className="sf-body">
          {review.facts.length > 0 && (
            <dl className="sf-facts">
              {review.facts.map(f => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {review.warning && (
            <p className="sf-warn" role="note">
              {review.warning}
            </p>
          )}
          {review.choices && review.choices.length > 0 && (
            <fieldset className="sf-choices">
              <legend>{review.choicesLegend ?? 'How the block and house line up'}</legend>
              <div className={`sf-choice-row${review.choices.some(c => c.thumb !== undefined) ? '' : ' plain'}`}>
                {/* Choices with nothing to picture (what happens to a level) are just the list. */}
                {review.choices.some(c => c.thumb !== undefined) && (
                  <div className="sf-pic">
                    <BlockThumb t={choice?.thumb} label={choice?.label} />
                  </div>
                )}
                <div className="sf-options">
                  {review.choices.map((c, i) => (
                    <label key={c.id} className={`sf-option${review.choice === c.id ? ' on' : ''}`}>
                      <input type="radio" name="sf-choice" checked={review.choice === c.id} onChange={() => chooseInReview(c.id)} />
                      <span>
                        <b>
                          {c.label}
                          {i === 0 && review.choices!.length > 1 && <em className="sf-tag">Suggested</em>}
                        </b>
                        {c.detail && <span className="sf-detail">{c.detail}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </fieldset>
          )}
          {!review.choices?.length && review.thumb && (
            <div className="sf-pic solo">
              <BlockThumb t={review.thumb} />
            </div>
          )}
          <div className="sf-lists">
            <section>
              <h3>What changes</h3>
              <ul>
                {review.changes.map(c => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
            <section>
              <h3>What’s kept</h3>
              <ul className="kept">
                {review.kept.map(c => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
          </div>
        </div>
        <footer className="sf-actions">
          <button className="sf-btn" onClick={() => review.answer(null)} data-autofocus>
            Cancel
          </button>
          <button className="sf-btn primary" onClick={() => review.answer(review.choice ?? 'ok')}>
            {review.confirm}
          </button>
        </footer>
      </div>
    </div>
  )
}

/**
 * Where a message goes on a computer's layout, as its style: over the plan beside the open panel
 * (./store.ts toastSpot), and above the hint at its foot (--toast-foot, read by safety.css and shell.css).
 */
export function useToastSpot(): CSSProperties | undefined {
  const [spot, setSpot] = useState<{ left: number; maxWidth: number; foot: number } | null>(null)
  // Again when the place changes: a panel opens or closes with it.
  const route = useRouter(s => s.route)
  useLayoutEffect(() => {
    const place = () => {
      const main = document.querySelector<HTMLElement>('.app-shell:not(.phone) .shell-main')
      if (!main) return setSpot(null)
      const css = getComputedStyle(main)
      const px = (name: string) => parseFloat(css.getPropertyValue(name)) || 0
      const at = toastSpot(main.getBoundingClientRect(), px('--free-left'), px('--free-right'))
      const hint = main.querySelector('.readout')?.getBoundingClientRect()
      setSpot(at && { ...at, foot: hint?.height ? Math.round(window.innerHeight - hint.top) + 8 : 0 })
    }
    place()
    // And once the new place has drawn, its canvas a moment after.
    const frame = requestAnimationFrame(place)
    const later = setTimeout(place, 600)
    window.addEventListener('resize', place)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(later)
      window.removeEventListener('resize', place)
    }
  }, [route])
  return useMemo(() => (spot ? ({ left: spot.left, maxWidth: spot.maxWidth, '--toast-foot': `${spot.foot}px` } as CSSProperties) : undefined), [spot])
}

function UndoToast() {
  const toast = useSafety(s => s.toast)
  // Keyed, so each toast starts with its own full time.
  return toast ? <ToastNote key={toast.id} toast={toast} /> : null
}

export function ToastNote({ toast }: { toast: Toast }) {
  const [held, setHeld] = useState(false)
  const spot = useToastSpot()
  // Time runs only while the toast isn't being pointed at or focused, and starts again in full after.
  // An error has no time limit: it goes when it's dismissed.
  useEffect(() => {
    if (held || toast.error) return
    const t = setTimeout(() => dismissToast(toast.id), toast.ms)
    return () => clearTimeout(t)
  }, [toast, held])
  return (
    <div
      className={`sf-toast${toast.error ? ' sf-error' : ''}`}
      style={spot}
      role={toast.error ? 'alert' : 'status'}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{toast.text}</span>
      {toast.link && (
        <button className="sf-link" onClick={toast.link.go}>
          {toast.link.label}
        </button>
      )}
      {toast.undo && (
        <button className="sf-undo" onClick={() => void undoToast(toast.id)}>
          Undo
        </button>
      )}
      <button className="sf-close" onClick={() => dismissToast(toast.id)} aria-label="Dismiss">
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  )
}

/** A picked file, opened the way it was picked for: a plan to import, or anything else to open. */
function openPicked(f: File, mode: PickMode) {
  const run = mode === 'plan' ? importPlanFrom(f) : openFile(f)
  run.catch(sayFileError)
}
registerPicked(openPicked)

/** The one hidden file input every Open, Replace survey and Import plan shows. */
function Picker() {
  return (
    <input
      ref={registerPicker}
      type="file"
      hidden
      aria-hidden="true"
      tabIndex={-1}
      onChange={e => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        openPicked(f, pickedFor())
      }}
    />
  )
}

export function SafetyLayer() {
  return (
    <>
      <Picker />
      <ReviewSheet />
      <LayersSheet />
      <OtherTabSheet />
      <UndoToast />
    </>
  )
}
