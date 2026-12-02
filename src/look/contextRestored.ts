// The graphics card can take the 3D view's drawing away and give it back (a laptop switching
// graphics, a driver reset, a phone reclaiming memory). three sets itself up again but draws
// nothing, and what it drew into pictures of its own (the sky's reflection) is gone. These say
// when that happens, so a resting view draws again and the reflection is made again.

import { useEffect, useState } from 'react'

/** Call `fn` each time the canvas is given back; returns the way to stop listening. */
export function onContextRestored(canvas: EventTarget, fn: () => void): () => void {
  const restored = () => fn()
  canvas.addEventListener('webglcontextrestored', restored)
  return () => canvas.removeEventListener('webglcontextrestored', restored)
}

/** How many times the canvas has been given back: a key for what has to be made again then. */
export function useRestores(canvas: EventTarget): number {
  const [n, setN] = useState(0)
  useEffect(() => onContextRestored(canvas, () => setN(k => k + 1)), [canvas])
  return n
}
