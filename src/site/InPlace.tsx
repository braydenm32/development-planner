import type { ReactNode } from 'react'
import { useFollowed } from '../pointer/liveValue'
import { followed, liningUp, type Overlay } from './store'

/** What the plan shows of a drawing where it is kept: told when the drawing goes off after the pointer and when it is back, and nothing between. */
export function InPlace({ o, children }: { o: Overlay; children: (away: boolean) => ReactNode }) {
  return children(useFollowed(liningUp, at => followed(o, at)))
}
