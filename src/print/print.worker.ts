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

export type PrintAnswer = { id: number; model: PrintModel } | { id: number; error: string }

const scope = self as unknown as { onmessage: ((e: MessageEvent<PrintJob>) => void) | null; postMessage: (m: PrintAnswer, transfer?: Transferable[]) => void }

scope.onmessage = async e => {
  const { id, input, settings } = e.data
  try {
    const wasm = await loadManifold()
    const model = buildPrintModel(wasm, { ...input, ground: reviveGround(input.ground) }, settings)
    // The parts' own numbers are handed over, not copied.
    const buffers = new Set<ArrayBufferLike>()
    for (const p of model.parts) buffers.add(p.positions.buffer).add(p.indices.buffer)
    scope.postMessage({ id, model }, [...buffers] as Transferable[])
  } catch (err) {
    scope.postMessage({ id, error: (err as Error)?.message || 'The print model could not be made.' })
  }
}
