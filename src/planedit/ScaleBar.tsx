// The plan's scale: a bar of a round number of metres, as wide as they are on the screen.

import { useHintHeight } from '../shell/hintHeight'

export function ScaleBar({ k }: { k: number }) {
  const steps = [0.5, 1, 2, 5, 10, 20, 50]
  const m = steps.find(s => s * k >= 60) ?? 50
  const ref = useHintHeight<HTMLDivElement>()
  return (
    <div ref={ref} className="scalebar">
      <div style={{ width: m * k }} />
      <span>{m} m</span>
      <span className="scalebar-units">· lengths in mm</span>
    </div>
  )
}
