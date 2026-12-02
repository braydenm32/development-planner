import { useEffect, useState } from 'react'
import type { PrintInput, PrintModel, PrintSettings } from './build'
import type { PrintAnswer, PrintJob } from './print.worker'

interface Built {
  input: PrintInput | null
  settings: PrintSettings | null
  model: PrintModel | null
  error: string | null
}

const FAILED = 'The print model could not be made.'

/** Build the parts on this thread: where there are no background workers (and the tests). */
async function buildHere(input: PrintInput, settings: PrintSettings): Promise<PrintModel> {
  const [{ buildPrintModel }, { loadManifold }] = await Promise.all([import('./build'), import('./manifold')])
  return buildPrintModel(await loadManifold(), input, settings)
}

/**
 * Build the parts in a background worker, so the page stays live meanwhile. `stop` ends the
 * worker: a job overtaken by a newer one isn't finished for nothing.
 */
function buildInWorker(input: PrintInput, settings: PrintSettings): { done: Promise<PrintModel>; stop: () => void } {
  const worker = new Worker(new URL('./print.worker.ts', import.meta.url), { type: 'module' })
  const done = new Promise<PrintModel>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<PrintAnswer>) => {
      worker.terminate()
      if ('model' in e.data) resolve(e.data.model)
      else reject(Object.assign(new Error(e.data.error), { final: e.data.final === true }))
    }
    worker.onerror = e => {
      worker.terminate()
      reject(new Error(e.message || FAILED))
    }
    const job: PrintJob = { id: 0, input, settings }
    worker.postMessage(job)
  })
  return { done, stop: () => worker.terminate() }
}

/** The parts for a plan, made off the page's thread where that's possible. */
export function buildPrintParts(input: PrintInput, settings: PrintSettings): { done: Promise<PrintModel>; stop: () => void } {
  if (typeof Worker === 'undefined') return { done: buildHere(input, settings), stop: () => {} }
  try {
    const job = buildInWorker(input, settings)
    // A worker that can't start (an old browser, a blocked script) is no reason to have no parts.
    // A plan that failed to build there would fail here too, after freezing the page: that's final.
    return { done: job.done.catch((e: unknown) => ((e as { final?: boolean }).final ? Promise.reject(e) : buildHere(input, settings))), stop: job.stop }
  } catch {
    return { done: buildHere(input, settings), stop: () => {} }
  }
}

/**
 * The print parts for the plan, rebuilt shortly after the plan or settings change.
 * The geometry engine is only downloaded once this is first used, and runs in a background worker.
 */
export function usePrintModel(input: PrintInput | null, settings: PrintSettings, enabled: boolean) {
  const [built, setBuilt] = useState<Built>({ input: null, settings: null, model: null, error: null })
  useEffect(() => {
    if (!enabled || !input) return
    let cancelled = false
    let stop = () => {}
    const timer = setTimeout(() => {
      const job = buildPrintParts(input, settings)
      stop = job.stop
      job.done.then(
        model => {
          if (!cancelled) setBuilt({ input, settings, model, error: null })
        },
        e => {
          if (!cancelled) setBuilt({ input, settings, model: null, error: (e as Error).message || FAILED })
        },
      )
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
      stop()
    }
  }, [input, settings, enabled])
  const busy = enabled && !!input && (built.input !== input || built.settings !== settings)
  return { model: built.model, error: built.error, busy }
}
