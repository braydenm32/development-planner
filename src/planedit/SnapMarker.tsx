import type { Vec2 } from '../lib/geom'

/** Where the pointer snapped: a square on a corner, a diamond on a wall, dashed for another level's faint wall. */
export function SnapMarker({ p, kind, faint = false }: { p: Vec2; kind: string; faint?: boolean }) {
  const [x, y] = p
  const cls = faint ? 'snap faint' : 'snap'
  if (kind === 'end') return <rect className={cls} x={x - 5} y={y - 5} width={10} height={10} />
  if (kind === 'wall') return <path className={cls} d={`M${x} ${y - 6}L${x + 6} ${y}L${x} ${y + 6}L${x - 6} ${y}Z`} />
  return <path className="snap cross" d={`M${x - 5} ${y}H${x + 5}M${x} ${y - 5}V${y + 5}`} />
}

