// Builds the 3D print parts off the page's own thread, so the page stays live while they're made
// (a block cut into a dozen tiles takes a while). One job at a time: the page ends this worker
// and starts another when a newer job overtakes the one in hand (src/print/usePrintModel.ts).

import { reviveGround, type PlainGround } from '../lib/reviveGround'
import { buildPrintModel, type PrintInput, type PrintModel, type PrintSettings } from './build'
import { loadManifold } from './manifold'

export interface PrintJob {
  id: number
  input: Omit<PrintInput, 'ground'> & { ground: PlainGround }
  settings: PrintSettings
}

/**
 * The parts, or why not. `final` means the build itself failed: the job is plain data, so the
 * page would fail the same way and doesn't try again. Without it, the page builds the parts itself.
 */
export type PrintAnswer = { id: number; model: PrintModel } | { id: number; error: string; final?: true }

const scope = self as unknown as { onmessage: ((e: MessageEvent<PrintJob>) => void) | null; postMessage: (m: PrintAnswer, transfer?: Transferable[]) => void }

const messageOf = (err: unknown) => (err as Error)?.message || 'The print model could not be made.'

scope.onmessage = async e => {
  const { id, input, settings } = e.data
  try {
    const wasm = await loadManifold()
    const ground = reviveGround(input.ground)
    let model: PrintModel
    try {
      model = buildPrintModel(wasm, { ...input, ground }, settings)
    } catch (err) {
      scope.postMessage({ id, error: messageOf(err), final: true })
      return
    }
    // The parts' own numbers are handed over, not copied.
    const buffers = new Set<ArrayBufferLike>()
    for (const p of model.parts) buffers.add(p.positions.buffer).add(p.indices.buffer)
    scope.postMessage({ id, model }, [...buffers] as Transferable[])
  } catch (err) {
    // The geometry engine didn't load here, or the parts couldn't be handed over: the page builds them.
    scope.postMessage({ id, error: messageOf(err) })
  }
}
