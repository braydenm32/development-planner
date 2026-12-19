// The switch between the parts of a combined tab, under the panel's title: Review › Costs is
// Estimate | Quotes. (Design › Ground and Interior draw the same switch in ./tabs/GroundTab.tsx.)

export function PartSwitch<T extends string>({ label, parts, on, go }: { label: string; parts: { id: T; label: string }[]; on: T; go: (p: T) => void }) {
  return (
    <div className="segmented tab-parts" role="tablist" aria-label={label}>
      {parts.map(p => (
        <button key={p.id} type="button" role="tab" aria-selected={on === p.id} className={on === p.id ? 'on' : ''} onClick={() => go(p.id)}>
          {p.label}
        </button>
      ))}
    </div>
  )
}
