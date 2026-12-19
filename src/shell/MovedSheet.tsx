// Help › What has moved: the tabs and menu items that changed place or name, each with a button
// that goes there (src/nav/moved.ts). Someone who knew the app before sees a note about it once.

import { useEffect, useRef } from 'react'
import { MOVED_NOTES } from '../nav/moved'
import { useModal } from '../nav/useModal'
import { dismissToast, showToast } from '../safety/store'
import { closeMovedSheet, openMovedSheet, useMovedSheet } from './keyboardHelpStore'

/** The day these moves went live (19 Dec 2026): a project older than this has seen the old places. */
export const MOVED_ON = Date.UTC(2026, 11, 19)
const SEEN = 'moved-seen-v1'

/** Whether to tell this person once: a project of theirs is older than the moves, and they haven't been told. */
export function owedMovedNote(projectCreated: number | undefined, seen: string | null): boolean {
  return seen === null && projectCreated !== undefined && projectCreated < MOVED_ON
}

/** Tell a returning person once that things have moved, with the way to the list. Nothing for a new project. */
export function useMovedNote(projectCreated: number | undefined) {
  useEffect(() => {
    let seen: string | null = 'unknown'
    try {
      seen = localStorage.getItem(SEEN)
      // Told, or new here: either way this doesn't ask again.
      if (seen === null && projectCreated !== undefined) localStorage.setItem(SEEN, '1')
    } catch {
      return
    }
    if (!owedMovedNote(projectCreated, seen)) return
    const id = showToast({
      text: 'Some tabs and menus have been tidied.',
      ms: 20000,
      link: {
        label: 'See what has moved',
        go: () => {
          dismissToast(id)
          openMovedSheet()
        },
      },
    })
  }, [projectCreated])
}

export function MovedSheet() {
  const open = useMovedSheet(s => s.open)
  const sheet = useRef<HTMLDivElement>(null)
  useModal(sheet, open, closeMovedSheet)
  if (!open) return null
  return (
    <div className="kbd-scrim" onPointerDown={e => e.target === e.currentTarget && closeMovedSheet()}>
      <div ref={sheet} className="kbd-sheet moved-sheet" role="dialog" aria-modal="true" aria-labelledby="moved-title">
        <header>
          <h2 id="moved-title">What has moved</h2>
          <button className="secondary" onClick={closeMovedSheet} data-autofocus>
            Close
          </button>
        </header>
        <p className="muted small">Nothing was removed. Old links still open the right place, and search (⌘K or Ctrl K) finds everything by its old name.</p>
        <ul className="moved-list">
          {MOVED_NOTES.map(n => (
            <li key={n.was}>
              <span>
                <b>{n.was}</b> is now {n.now}.
              </span>
              <a className="link" href={`#/${n.at}`} onClick={closeMovedSheet}>
                Show me
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
