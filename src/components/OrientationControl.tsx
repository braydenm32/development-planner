import { useRef, useState } from 'react'
import { escOwner, keepAndStay, settled } from './fieldKeys'
import { readNumber } from './readNumber'

const CHOICES: { id: string; label: string; bearing: number | null }[] = [
  { id: 'house', label: 'Square to the house', bearing: null },
  { id: 'n', label: 'North', bearing: 0 },
  { id: 'e', label: 'East', bearing: 90 },
  { id: 's', label: 'South', bearing: 180 },
  { id: 'w', label: 'West', bearing: 270 },
]

/** Picks what sits at the top of the view: square to the house, a compass point, or any bearing. */
export function OrientationControl({ value, onChange }: { value: 'house' | number; onChange: (v: 'house' | number) => void }) {
  const preset = CHOICES.find(c => (c.bearing === null ? value === 'house' : value === c.bearing))
  // 'Another bearing…' picked (or a bearing typed) here: the bearing it was at. The view can be
  // turned elsewhere too (North up, the house's turn handle, a section's line-up), so the box
  // shows for any bearing that is no preset, and a preset set elsewhere puts the list back on it.
  const [pickedAt, setPickedAt] = useState<'house' | number | null>(null)
  if (pickedAt !== null && pickedAt !== value) setPickedAt(null)
  const custom = !preset || pickedAt === value
  // While the bearing box has focus it shows what is typed; otherwise the current bearing.
  const shown = typeof value === 'number' ? String(value) : '0'
  const [editing, setEditing] = useState<string | null>(null)
  const cancelled = useRef(false)

  const commit = () => {
    const typed = editing
    setEditing(null)
    if (cancelled.current) {
      cancelled.current = false
      return
    }
    if (typed === null) return
    const r = readNumber(typed, '°', false)
    if (!r.ok) return
    const v = Math.round((((r.value % 360) + 360) % 360) * 10) / 10
    setPickedAt(v)
    onChange(v)
  }

  return (
    <div className="orientation">
      <label>
        <span>Top of view</span>
        <select
          value={custom ? 'custom' : preset.id}
          onChange={e => {
            const c = CHOICES.find(x => x.id === e.target.value)
            if (c) {
              setPickedAt(null)
              onChange(c.bearing === null ? 'house' : c.bearing)
            } else setPickedAt(value)
          }}
        >
          {CHOICES.map(c => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
          <option value="custom">Another bearing…</option>
        </select>
      </label>
      {custom && (
        <label className="bearing">
          <span>Bearing</span>
          <input
            inputMode="decimal"
            value={editing ?? shown}
            onChange={e => setEditing(e.target.value)}
            onBlur={commit}
            data-settled={settled(editing, shown)}
            onKeyDown={e => {
              if (e.key === 'Enter') keepAndStay(e.target as HTMLInputElement)
              // Esc puts the bearing back and leaves the box, as it does in a number box.
              if (e.key === 'Escape') {
                cancelled.current = true
                const box = e.target as HTMLInputElement
                const owner = escOwner(box)
                if (owner) owner.focus()
                else box.blur()
              }
            }}
          />
          <em>°</em>
        </label>
      )}
    </div>
  )
}
