// Where a stair's UP or DN and its note ("6R to Living level") go on the plan (overlap-13, draw-17).
// They sit just off the step you start on, which is often hard against a wall. There the mark
// slides back along the stair's line until it is clear of the wall, and the note goes on whichever
// side of the mark has room, so neither is printed across a wall. With nothing in the way they
// are where they always were: the mark 0.22 m off the first step and the note under it.

type Pt = [number, number]

/** A label's box on the screen, by its middle (px). */
export interface LabelBox {
  x: number
  y: number
  w: number
  h: number
}

/** About how wide one character of the note is (9.5 px, semibold), in px. */
const NOTE_CHAR_PX = 5.4
/** UP or DN (10 px, bold). */
const MARK: Pick<LabelBox, 'w' | 'h'> = { w: 18, h: 12 }
const NOTE_H = 12
/** The note's line under (or over) the mark's. */
const LINE = 13
/** How far the mark slides back in all, in steps (px). */
const SLIDE = { step: 6, most: 42 }

export const noteWidth = (note: string) => note.length * NOTE_CHAR_PX + 4

/**
 * The middles of the mark and of its note. `start` is the step you start on and `away` the way
 * back from it along the stair's line (a unit vector), both on the screen; `first` is how far off
 * the step the mark sits (px). `blocked` says whether a box lies on a wall.
 */
export function placeStairLabels(start: Pt, away: Pt, first: number, note: string | null, blocked: (b: LabelBox) => boolean): { mark: Pt; note: Pt | null } {
  const at = (d: number): Pt => [start[0] + away[0] * (first + d), start[1] + away[1] * (first + d)]
  let mark = at(0)
  for (let d = 0; d <= SLIDE.most; d += SLIDE.step) {
    const p = at(d)
    if (!blocked({ x: p[0], y: p[1], ...MARK })) {
      mark = p
      break
    }
  }
  if (!note) return { mark, note: null }
  const w = noteWidth(note)
  const beside = MARK.w / 2 + 4 + w / 2
  // Beside the mark, the side away from the stair first.
  const side = away[0] < 0 ? -1 : 1
  const spots: Pt[] = [
    [mark[0], mark[1] + LINE],
    [mark[0], mark[1] - LINE],
    [mark[0] + side * beside, mark[1]],
    [mark[0] - side * beside, mark[1]],
  ]
  const clear = spots.find(p => !blocked({ x: p[0], y: p[1], w, h: NOTE_H }))
  return { mark, note: clear ?? spots[0] }
}
