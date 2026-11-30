// Share › Plans: a faint aerial photo under the site plan, once the block is on the map (Site › Map).
// Off unless ticked; the photo and its credit only ever go in the owner's own PDF.

export function PdfAerialToggle({ on, ready, onChange }: { on: boolean; ready: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} />
      Faint aerial photo under the site plan{on && !ready ? ' (getting the photo…)' : ''}
    </label>
  )
}
