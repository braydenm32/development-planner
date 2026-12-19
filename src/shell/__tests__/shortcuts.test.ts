// What the Keyboard shortcuts list says about Enter, Esc and Cut.

import { describe, expect, it } from 'vitest'
import { TOOLS } from '../../components/tools'
import { allPlaces } from '../../nav/menu'
import { planHelp } from '../../a11y/summary'
import { framesKey, SHORTCUTS } from '../shortcuts'

describe('the keyboard shortcuts list', () => {
  const rows = SHORTCUTS.flatMap(g => g.rows)
  const row = (k: string) => rows.filter(r => r.keys.includes(k)).map(r => r.what)

  it('says Enter keeps the value and stays in the box', () => {
    expect(row('Enter').join(' ')).toMatch(/stay in the box/)
  })

  it('says what Esc does in every drawing tool: end the run, then Select, then clear', () => {
    expect(row('Esc')[0]).toMatch(/End what you are drawing.*back to Select.*clear the selection/)
  })

  it('lists Cut', () => {
    expect(row('mod+X')[0]).toMatch(/^Cut/)
  })

  // LD-22: the Tool keys hint in search left out L, E, K and B; it's built from this list now.
  it('gives search’s Tool keys hint every tool letter the list has', () => {
    const hint = allPlaces().find(p => p.entry.id === 'kbd-tools')!.entry.hint!
    const letters = SHORTCUTS.find(g => g.title === 'Tools')!.rows.flatMap(r => r.keys).filter(k => /^[A-Z]$/.test(k))
    for (const t of TOOLS) expect(letters, t.label).toContain(t.key)
    for (const k of [...letters, 'X', 'B']) expect(hint, k).toMatch(new RegExp(`\\b${k} [a-z]`))
    expect(hint).toContain('A outdoor area')
  })

  // AX-02, final check 7: the canvas has no keyboard drawing; its description and this list say where the keyboard's way is.
  it('says where to add walls, doors and furniture without a mouse, as the plan’s own description does', () => {
    expect(rows.find(r => /^Without a mouse/.test(r.what))?.what).toMatch(/Design › More › Walls, doors, windows & stairs.*Design › Interior › Furniture/)
    expect(planHelp(true)).toMatch(/add them by typing in Design, More, Walls and doors, and furniture in Design, Interior/)
    // A plan that only reads (Review, Share, a phone's View) adds nothing.
    expect(planHelp(false)).not.toMatch(/add them/)
  })
})

describe('keys pressed in the search box (shell-05)', () => {
  const key = (k: string, mod: 'meta' | 'ctrl' | null = null) => framesKey({ key: k, metaKey: mod === 'meta', ctrlKey: mod === 'ctrl' })

  it('lets ⌘K and ⌘S (Ctrl+K, Ctrl+S) go on to the frame, which closes the search and saves', () => {
    for (const k of ['k', 'K', 's', 'S']) {
      expect(key(k, 'meta'), `meta+${k}`).toBe(true)
      expect(key(k, 'ctrl'), `ctrl+${k}`).toBe(true)
    }
  })

  it('keeps every other key in the search: typing, moving, and ⌘Enter to run', () => {
    for (const k of ['k', 's', 'a', 'Enter', 'ArrowDown', 'Escape']) expect(key(k), k).toBe(false)
    for (const k of ['Enter', 'Home', 'End', 'a', 'z']) expect(key(k, 'ctrl'), `ctrl+${k}`).toBe(false)
  })
})
