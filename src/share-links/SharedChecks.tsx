// The checks, for someone reading a shared project: every row with what was measured beside what
// is allowed, the ones to fix and to confirm first, and nothing to change. The owner's list
// (src/shell/tabs/ChecksTab.tsx) sends each row to where it's fixed; a reader has nowhere to go,
// so this one only says. It opens from the checks count on the strip, the Overview or the phone's card.

import { useEffect, useMemo, useRef } from 'react'
import { groupChecks, WORD_OF, WORD_TEXT } from '../checks/topics'
import type { CheckResult } from '../checks/types'
import { Icon } from '../nav/icons'
import { useModal } from '../nav/useModal'
import { checksName, type ChecksHeadline } from '../shell/headline'

/** The map's facts stay with the owner, so the owner's list can hold failures this one doesn't: a reader is told. */
export const NOT_SHOWN = 'Not shown here: what the planning maps say about the land (zone, height limit, bushfire, flood, heritage, landslide).'

const needsWork = (r: CheckResult) => r.status === 'fail' || r.status === 'warn'

/** A row's badge, in a reader's words: "Fix" and "Confirm" are the owner's jobs. */
const BADGE: Partial<Record<CheckResult['status'], string>> = { fail: 'Does not meet', warn: 'To be confirmed' }

function Row({ r, group }: { r: CheckResult; group?: string }) {
  const word = WORD_OF[r.status]
  return (
    <li className={`vc-row w-${word}`}>
      <div className="vc-head">
        <b>{r.title}</b>
        <span className={`vc-badge w-${word}`}>{BADGE[r.status] ?? WORD_TEXT[word]}</span>
      </div>
      {(r.value || r.limit) && (
        <p className="vc-fig">
          {r.value}
          {r.value && r.limit && <span className="muted"> · allowed: </span>}
          {!r.value && r.limit && <span className="muted">Allowed: </span>}
          {r.limit}
        </p>
      )}
      {r.note && <p className="vc-note">{r.note}</p>}
      <p className="vc-src muted">
        {group && `${group} · `}
        {r.source.clause}
      </p>
    </li>
  )
}

export function SharedChecks({ results, verdict, against, onClose }: { results: CheckResult[]; verdict: ChecksHeadline; against: string; onClose: () => void }) {
  const sheet = useRef<HTMLDivElement>(null)
  useModal(sheet, true, onClose, { focus: 'none' })
  useEffect(() => sheet.current?.focus(), [])
  const groups = useMemo(() => groupChecks(results), [results])
  const first = useMemo(() => groups.flatMap(g => g.rows.filter(needsWork).map(r => ({ r, group: g.title }))), [groups])
  const rest = useMemo(() => groupChecks(results.filter(r => !needsWork(r))), [results])
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div ref={sheet} className="overview-sheet shared-checks" role="dialog" aria-modal="true" aria-label="Checks" tabIndex={-1}>
        <div className="sheet-grab" aria-hidden="true" />
        <header>
          <h2>{checksName(verdict.name)}</h2>
          <span className="muted">{verdict.head}</span>
          <button className="icon-button" onClick={onClose} aria-label="Close the checks">
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="vc-body">
          <p className="vc-missing small">{NOT_SHOWN}</p>
          <p className="muted small">{against}. These are the planner’s own checks on a concept design, for reading: a council or certifier decides.</p>
          {first.length > 0 && (
            <ul className="vc-list" aria-label="To fix and to confirm">
              {first.map(({ r, group }) => (
                <Row key={r.id} r={r} group={group} />
              ))}
            </ul>
          )}
          {rest.map(g => (
            // Folded to start, as every fold is.
            <details key={g.id} className="vc-group">
              <summary>
                {g.title} <span className="muted">· {g.rows.length}</span>
              </summary>
              <ul className="vc-list">
                {g.rows.map(r => (
                  <Row key={r.id} r={r} />
                ))}
              </ul>
            </details>
          ))}
        </div>
      </div>
    </>
  )
}
