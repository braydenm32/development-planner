// On a touch screen, help and names leave out the keyboard (final check, problem 8).

import { describe, expect, it } from 'vitest'
import { touchWords, withKey } from '../words'

describe('touch wording', () => {
  it('drops the arrow-key sentence from Walls & doors', () => {
    const said = touchWords('Picking a row shows it on the plan. With the plan in focus, the arrow keys move what is picked 10 mm (Shift: 100 mm).')
    expect(said).toBe('Picking a row shows it on the plan.')
  })

  it("says Tap and points to the panel's Delete in the plan's Select hint", () => {
    const said = touchWords('Drag a wall to move it, or its end handles to reshape. Delete removes; right-click for more. Drag empty space to pan.')
    // A finger moves only what is picked (AP-01), so the hint says so rather than "Drag a wall to move it".
    expect(said).toBe('Drag what is picked to move it, or press and hold anything to pick it up and move it; drag a wall’s end handles to reshape. Its panel has Delete. Any other drag moves the plan.')
    expect(touchWords('Click a contour on the plan to put this floor at its level')).toBe('Tap a contour on the plan to put this floor at its level')
  })

  it('words the retaining wall and brush hints for a finger (AP-11)', () => {
    expect(touchWords('Click its start, then each corner; double-click or Esc to finish. Its panel asks once which side it holds back.')).toBe(
      'Tap its start, then each corner; double-tap to finish. Its panel asks once which side it holds back.',
    )
    expect(touchWords('Picking… (Esc stops)')).toBe('Picking… (tap to stop)')
    expect(touchWords('Drag on the plan to paint (a finger on a phone; two fingers move the plan). Each stroke is one Undo. [ and ] change the size.')).toBe(
      'Drag on the plan to paint (a finger on a phone; two fingers move the plan). Each stroke is one Undo.',
    )
  })

  it('names a control without its key on a touch screen', () => {
    expect(withKey('Zoom out', '−', false)).toBe('Zoom out (−)')
    expect(withKey('Zoom out', '−', true)).toBe('Zoom out')
    expect(withKey('Select tool', 'V', true)).toBe('Select tool')
  })
})
