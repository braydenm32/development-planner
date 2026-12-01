// What floats over the plan takes its own clicks: the questions' pill holds still above the hint
// while the pointer comes and goes (it moved out from under a pointer heading for it, and the
// click started a wall), and the hint's card and the compass take clicks instead of passing them
// to the plan hidden under them.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { tallestSoFar } from '../questions'

describe('the questions’ pill over the plan', () => {
  it('keeps above the tallest the hint has been, so it doesn’t move as the pointer comes and goes', () => {
    const keep = tallestSoFar()
    // Off the plan, the hint has three lines; on it, two; off again, three.
    expect(keep(62)).toBe(62)
    expect(keep(43)).toBeNull()
    expect(keep(62)).toBeNull()
    // A longer hint still lifts it.
    expect(keep(80)).toBe(80)
    // A new tool starts afresh.
    expect(tallestSoFar()(43)).toBe(43)
  })
})

describe('the plan’s hint and compass', () => {
  it('take their own clicks', () => {
    const css = readFileSync('src/shell/shell.css', 'utf8')
    expect(css).toMatch(/\.app-shell \.readout,\s*\.app-shell \.readout button\.link,\s*\.app-shell \.plan-compass \{\s*pointer-events: auto;/)
  })
})
