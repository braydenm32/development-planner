import { describe, expect, it } from 'vitest'
import { MOVED_NOTES } from '../../nav/moved'
import { parseHash } from '../../nav/route'
import { areaById, tabIds } from '../../nav/menu'
import { MOVED_ON, owedMovedNote } from '../MovedSheet'

describe('what has moved', () => {
  it('names each old place once, and every Show me link opens a place the app has', () => {
    expect(new Set(MOVED_NOTES.map(n => n.was)).size).toBe(MOVED_NOTES.length)
    for (const n of MOVED_NOTES) {
      const r = parseHash(`#/${n.at}`)
      expect(r?.kind, n.at).toBe('app')
      if (r?.kind !== 'app') continue
      expect(tabIds(areaById(r.area)!), n.at).toContain(r.tab)
    }
  })

  it('tells someone once whose project is older than the move, and never a new project', () => {
    expect(owedMovedNote(MOVED_ON - 1, null)).toBe(true)
    expect(owedMovedNote(MOVED_ON - 1, '1')).toBe(false)
    expect(owedMovedNote(MOVED_ON + 1, null)).toBe(false)
    expect(owedMovedNote(undefined, null)).toBe(false)
  })
})
