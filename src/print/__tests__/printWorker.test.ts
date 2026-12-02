// The 3D print parts are built in a background worker. When the build itself fails there, the
// page says so and doesn't build them again on its own thread (which would freeze the page and fail
// the same way). When the worker can't do the job at all, the page still builds the parts itself.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrintInput, PrintModel, PrintSettings } from '../build'
import type { PrintAnswer, PrintJob } from '../print.worker'

const build = vi.hoisted(() => ({ buildPrintModel: vi.fn() }))
const manifold = vi.hoisted(() => ({ loadManifold: vi.fn() }))
vi.mock('../build', () => build)
vi.mock('../manifold', () => manifold)

const MODEL = { parts: [] } as unknown as PrintModel
const input = { ground: { x0: 0, y0: 0, cell: 1, nx: 1, ny: 1, z: new Float32Array([0]) } } as unknown as PrintInput
const settings = {} as PrintSettings

beforeEach(() => {
  build.buildPrintModel.mockReset()
  manifold.loadManifold.mockReset().mockResolvedValue({})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('the print worker', () => {
  /** Runs one job through the worker's own code and gives back what it answers. */
  const answer = async (): Promise<PrintAnswer> => {
    const posted: PrintAnswer[] = []
    const scope: { onmessage?: (e: { data: PrintJob }) => Promise<void>; postMessage: (m: PrintAnswer) => void } = { postMessage: m => posted.push(m) }
    vi.stubGlobal('self', scope)
    await import('../print.worker')
    await scope.onmessage!({ data: { id: 7, input, settings } as PrintJob })
    return posted[0]
  }

  it('marks a failed build as final', async () => {
    build.buildPrintModel.mockImplementation(() => {
      throw new Error('The ground could not be made into a solid for printing.')
    })
    expect(await answer()).toEqual({ id: 7, error: 'The ground could not be made into a solid for printing.', final: true })
  })

  it('leaves a geometry engine that won’t load for the page to try', async () => {
    manifold.loadManifold.mockRejectedValue(new Error('no wasm'))
    expect(await answer()).toEqual({ id: 7, error: 'no wasm' })
    expect(build.buildPrintModel).not.toHaveBeenCalled()
  })

  it('answers with the parts', async () => {
    build.buildPrintModel.mockReturnValue(MODEL)
    expect(await answer()).toEqual({ id: 7, model: MODEL })
  })
})

describe('building the print parts on the page', () => {
  /** A stand-in worker that answers each job with `reply`, or fails to run with `fail`. */
  const fakeWorker = (reply: Partial<PrintAnswer> | null, fail = false) =>
    class {
      onmessage: ((e: { data: PrintAnswer }) => void) | null = null
      onerror: ((e: { message: string }) => void) | null = null
      postMessage(job: PrintJob) {
        queueMicrotask(() => (fail ? this.onerror?.({ message: 'blocked' }) : this.onmessage?.({ data: { id: job.id, ...reply } as PrintAnswer })))
      }
      terminate() {}
    }

  it('doesn’t build a plan again on the page when the worker’s build failed', async () => {
    vi.stubGlobal('Worker', fakeWorker({ error: 'The ground could not be made into a solid for printing.', final: true }))
    const { buildPrintParts } = await import('../usePrintModel')
    await expect(buildPrintParts(input, settings).done).rejects.toThrow('The ground could not be made into a solid for printing.')
    expect(build.buildPrintModel).not.toHaveBeenCalled()
  })

  it('builds on the page when the worker couldn’t load the geometry engine', async () => {
    vi.stubGlobal('Worker', fakeWorker({ error: 'no wasm' }))
    build.buildPrintModel.mockReturnValue(MODEL)
    const { buildPrintParts } = await import('../usePrintModel')
    await expect(buildPrintParts(input, settings).done).resolves.toBe(MODEL)
    expect(build.buildPrintModel).toHaveBeenCalledTimes(1)
  })

  it('builds on the page when the worker can’t run', async () => {
    vi.stubGlobal('Worker', fakeWorker(null, true))
    build.buildPrintModel.mockReturnValue(MODEL)
    const { buildPrintParts } = await import('../usePrintModel')
    await expect(buildPrintParts(input, settings).done).resolves.toBe(MODEL)
    expect(build.buildPrintModel).toHaveBeenCalledTimes(1)
  })
})
