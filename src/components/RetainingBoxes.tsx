// The retaining wall card's own number boxes (src/components/RetainingWallPanel.tsx): a box with
// its unit beside it and no label of its own, which the card's rows give. They read what was typed
// as every Num does (src/components/readNumber.ts), so "1,2" is 1.2 and a value out of range says why.

import { useId, useRef, useState } from 'react'
import { escOwner, keepAndStay, settled } from './fieldKeys'
import { readNumber } from './readNumber'

interface NumberBoxProps {
  label: string
  value: number | undefined
  decimals: number
  /** Metres, written after the number, or an RL, written before it. */
  unit: 'm' | 'RL'
  onCommit: (v: number | undefined) => void
  placeholder?: string
  min?: number
  max?: number
  /** Clearing the box commits undefined. */
  allowEmpty?: boolean
  onFocus?: () => void
  onBlur?: () => void
}

/**
 * A number box that commits on Enter or when it loses focus; Esc puts it back. A value it can't
 * use stays in the box, in red with the reason, until it's fixed or Esc puts the old one back.
 */
export function NumberBox({ label, value, decimals, unit, onCommit, placeholder, min, max, allowEmpty, onFocus, onBlur }: NumberBoxProps) {
  const shown = value === undefined ? '' : value.toFixed(decimals)
  const [editing, setEditing] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  // Enter was pressed on a value that can't be used: it's flagged though the box still has focus.
  const [tried, setTried] = useState(false)
  const cancelled = useRef(false)
  const hintId = useId()
  const typed = editing?.trim() ?? null
  // Nothing to read: left as it was shown, or emptied where empty is an answer.
  const reading = typed === null || typed === shown || (allowEmpty && typed === '') ? null : readNumber(typed, unit, false, min, max)
  // A box still being typed in says nothing yet; once it's left (or Enter is pressed), a bad value is flagged.
  const bad = reading && !reading.ok && (!focused || tried) ? reading.hint : null
  const commit = () => {
    setFocused(false)
    setTried(false)
    if (cancelled.current) {
      cancelled.current = false
      setEditing(null)
      return
    }
    // Unusable: keep the text and the reason showing.
    if (reading && !reading.ok) return
    setEditing(null)
    if (typed === null || typed === shown) return
    if (reading) onCommit(reading.value)
    else if (value !== undefined) onCommit(undefined)
  }
  return (
    <span className={`rw-field${unit === 'm' ? ' rw-field-num' : ''}${bad ? ' invalid' : ''}`}>
      {unit === 'RL' && <em>RL</em>}
      <input
        aria-label={label}
        aria-invalid={bad ? true : undefined}
        aria-describedby={bad ? hintId : undefined}
        inputMode="decimal"
        placeholder={placeholder}
        value={editing ?? shown}
        onFocus={e => {
          e.target.select()
          setFocused(true)
          onFocus?.()
        }}
        onChange={e => {
          setEditing(e.target.value)
          setTried(false)
        }}
        onBlur={() => {
          onBlur?.()
          commit()
        }}
        data-settled={settled(editing, shown)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            if (reading && !reading.ok) setTried(true)
            else keepAndStay(e.target as HTMLInputElement)
          }
          if (e.key === 'Escape') {
            cancelled.current = true
            const box = e.target as HTMLInputElement
            // Out of the box to the card it belongs to, never to the page itself.
            const owner = escOwner(box)
            if (owner) owner.focus()
            else box.blur()
          }
        }}
      />
      {unit === 'm' && <em>m</em>}
      {bad && (
        <small id={hintId} className="num-hint bad" role="alert">
          {bad}
        </small>
      )}
    </span>
  )
}

/** An RL box that can be left empty (natural ground, or a top that follows the ground). */
export function LevelBox({ label, value, placeholder, onCommit }: { label: string; value: number | undefined; placeholder: string; onCommit: (v: number | undefined) => void }) {
  return <NumberBox label={label} value={value} decimals={2} unit="RL" placeholder={placeholder} allowEmpty onCommit={onCommit} />
}
