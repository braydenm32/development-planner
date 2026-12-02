// Parts of the app that are fetched when they are first opened, so the first load carries only
// what the plan needs: each area's panels, the sheets, the pages outside a project.
//
// A part made with lazily() is an ordinary component. The first time it is drawn its code is
// fetched and a quiet "Opening…" shows in its place; from then on it draws at once. A few
// seconds after the app opens, warmParts() fetches every part in the background, one at a time
// and only while the page is idle, so in practice a part is already there when it is opened
// (and offline, where the service worker holds every file, none of this waits on the network).

import { Suspense, type ComponentType, type ReactNode } from 'react'

/** Every part's loader, in the order they were declared. */
const loaders: (() => Promise<void>)[] = []
/** The same, for the background warm-up: a failure there isn't kept. */
const warmers: (() => Promise<void>)[] = []

/** What shows in a panel for the moment its part takes to arrive. */
const OPENING = (
  <p className="muted" role="status">
    Opening…
  </p>
)

export type LazyPart<P> = ComponentType<P> & {
  /** Fetch the part now; resolves when it can be drawn at once (or has failed, which drawing it then reports). */
  load: () => Promise<void>
}

/**
 * A component whose code is fetched when it is first drawn. `load` is the import, picking the
 * component out of its module; `waiting` shows meanwhile (pass null for a layer that should show
 * nothing). A fetch that fails is thrown to the nearest error boundary, whose Reload tries again.
 * A fetch that fails in the background warm-up (warmParts) is forgotten instead, so the part is
 * fetched afresh when it is first drawn rather than broken by a request nobody asked for.
 */
export function lazily<P extends object>(load: () => Promise<ComponentType<P>>, waiting: ReactNode = OPENING): LazyPart<P> {
  let Got: ComponentType<P> | null = null
  let failed: { error: unknown } | null = null
  let asked: Promise<void> | null = null
  const fetchPart = (warm: boolean) =>
    (asked ??= load().then(
      c => {
        Got = c
      },
      error => {
        if (warm) asked = null
        else failed = { error }
      },
    ))
  const ask = () => fetchPart(false)
  const warm = () => fetchPart(true)
  function Part(props: P) {
    if (failed) throw failed.error
    // Not here yet: React shows the Suspense fallback and draws again when the fetch settles.
    if (!Got) throw ask()
    const Ready = Got
    return <Ready {...props} />
  }
  const Lazy = ((props: P) => (
    <Suspense fallback={waiting}>
      <Part {...props} />
    </Suspense>
  )) as LazyPart<P>
  Lazy.load = ask
  warmers.push(warm)
  loaders.push(ask)
  return Lazy
}

/** Fetch every part now (the tests, which draw without waiting). */
export async function loadParts(): Promise<void> {
  // A part's module can declare parts of its own, so go round until none are new.
  for (let done = 0; done < loaders.length; ) {
    const batch = loaders.slice(done)
    done = loaders.length
    await Promise.all(batch.map(l => l()))
  }
}

const idle = (): Promise<void> =>
  new Promise(resolve => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 4000 })
    else setTimeout(resolve, 200)
  })

let warming = false

/** Fetch every part in the background, one at a time, each when the page has a quiet moment. */
export async function warmParts(): Promise<void> {
  if (warming) return
  warming = true
  for (let i = 0; i < warmers.length; i++) {
    await idle()
    await warmers[i]()
  }
  warming = false
}
