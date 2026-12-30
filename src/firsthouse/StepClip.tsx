// A short screen recording of each guide step (N8), with captions, so a newcomer can watch it done
// once before trying. The files are in public/clips, recorded from the app itself.

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../nav/icons'
import { CLIP_SECONDS, clipLength, type GuideStepId } from './steps'

export function StepClip({ id, title }: { id: GuideStepId; title: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    ref.current?.querySelector('video')?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [open])
  const base = `${import.meta.env.BASE_URL}clips/${id}`
  return (
    <>
      <button type="button" className="link fh-watch" onClick={() => setOpen(true)}>
        <Icon name="play" size={12} /> Watch how ({clipLength(CLIP_SECONDS[id])})
      </button>
      {/* At the top of the page: the guide's own column sits under the summary bar and the phone's sheets. */}
      {open && createPortal(
        <div className="fh-clip" role="dialog" aria-modal="true" aria-label={`${title}: how it's done`} ref={ref} onClick={e => e.target === e.currentTarget && setOpen(false)}>
          <figure>
            <figcaption>
              <span>{title}</span>
              <button type="button" className="icon-button" onClick={() => setOpen(false)} aria-label="Close the clip">
                <Icon name="x" size={14} />
              </button>
            </figcaption>
            <video src={`${base}.webm`} controls autoPlay muted playsInline preload="metadata">
              <track kind="captions" src={`${base}.vtt`} srcLang="en" label="English" default />
            </video>
          </figure>
        </div>,
        document.body,
      )}
    </>
  )
}
