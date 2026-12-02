// When the numbers follow the drawing (Design › More › Speed). The earthworks, the checks, the
// key numbers and the sun are worked out again after every change; this says how soon.
//
//   live   at once, on every change, even in the middle of a drag or with the pointer on the move
//   pause  when the pointer rests (src/plan/settled.ts, src/pointer/still.ts): the way it was
//   ask    not until asked: the strip says the numbers are paused and offers Update. They also
//          catch up on leaving the tab, opening the Overview or search, and before printing, so
//          nothing is shared or printed from numbers that are out of date.
//
// Remembered on this device.

import { create } from 'zustand'

export type CalcMode = 'live' | 'pause' | 'ask'

const KEY = 'calc-mode-v1'

function read(): CalcMode {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'live' || v === 'ask' ? v : 'pause'
  } catch {
    return 'pause'
  }
}

export const useCalcMode = create<{ mode: CalcMode }>(() => ({ mode: read() }))

export const calcModeNow = (): CalcMode => useCalcMode.getState().mode

export function setCalcMode(mode: CalcMode): void {
  try {
    if (mode === 'pause') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, mode)
  } catch {
    // Private windows: the choice lasts for this visit.
  }
  useCalcMode.setState({ mode })
}

export const CALC_MODES: { id: CalcMode; label: string; means: string }[] = [
  { id: 'live', label: 'Live', means: 'The numbers follow every change at once, and a drag a metre at a time. Drawing can be less smooth on a large plan.' },
  { id: 'pause', label: 'When I pause', means: 'The numbers catch up when the pointer rests for a moment. The usual setting.' },
  { id: 'ask', label: 'Only when I ask', means: 'Nothing is worked out while you draw. The strip says the numbers are paused and offers Update. They also catch up when you leave the tab, open the Overview or search, or print.' },
]
