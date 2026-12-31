import type { ReactNode } from 'react'
import { useFollowed, type LiveValue } from './liveValue'

/** What is drawn from a value that follows the pointer: drawn again, and nothing round it, each time the value changes. */
export function Following<T>({ value, children }: { value: LiveValue<T>; children: (now: T) => ReactNode }) {
  return children(useFollowed(value))
}
