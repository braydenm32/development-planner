// The line that says walls lie on one another stays while the wall it names is selected.

import { useEffect, useRef } from 'react'
import type { Wall } from '../plan/model'
import { usePlan, type Selection } from '../plan/store'
import { stackNotice } from '../plan/wallStack'

export function useStackNote(selection: Selection | null) {
  const { notify } = usePlan.getState()
  const stackNote = useRef<{ text: string; id: string } | null>(null)
  const noteStack = (stack: Wall[], id: string) => {
    const text = stackNotice(stack, id)
    stackNote.current = text ? { text, id } : null
    notify(text)
  }
  useEffect(() => {
    const note = stackNote.current
    if (!note || (selection?.type === 'wall' && selection.id === note.id)) return
    stackNote.current = null
    if (usePlan.getState().notice === note.text) notify(null)
  }, [selection, notify])
  return noteStack
}
