// Asking for a room's Name box: the Room tool makes a room (or a room is double-clicked), and
// what is typed next names it instead of picking tools.

import { create } from 'zustand'
import type { Room } from '../plan/model'
import { stillToName } from '../plan/autoRooms'

export const useNameAsk = create<{ id: string | null; n: number }>(() => ({ id: null, n: 0 }))

/** Put the cursor in this item's Name box, its text selected, once its card shows. */
export const askName = (id: string) => useNameAsk.setState(s => ({ id, n: s.n + 1 }))

/** The box has taken the cursor: picking the item again later doesn't ask again. */
export const nameAsked = () => useNameAsk.setState({ id: null })

/**
 * The Room tool's click on a room: only a room nobody has named yet ("Room 3", or blank) takes the
 * cursor for its name. A named one leaves the keyboard alone, so the next shortcut picks a tool
 * instead of replacing the name. A phone never does: its keyboard would cover the plan.
 */
export function askNameIfUnnamed(room: Pick<Room, 'id' | 'name' | 'type'> | undefined, phone: boolean): boolean {
  if (!room || phone || !stillToName(room)) return false
  askName(room.id)
  return true
}
