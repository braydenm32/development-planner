// The hand on the plan: where the pointer is and what it has snapped to, the press or drag under
// way, and the fingers down. Kept through a drag; none of it is in the plan or its history.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Vec2 } from '../lib/geom'
import type { Pt, Tap } from '../phone/gestures'
import type { Wall } from '../plan/model'
import type { HouseMove } from '../plan/moveHouse'
import type { SnapResult } from '../plan/snap'
import type { Selection } from '../plan/store'
import type { Drag, View } from './types'
import type { SelectPress } from '../pointer/fingerPress'
import { useLiveValue } from '../pointer/liveValue'

export type Hand = ReturnType<typeof useHand>

export function useHand() {
  // What follows the pointer isn't state: a move over the plan draws only the pieces that show it
  // (src/pointer/liveValue.ts), never the plan.
  /** Where the pointer is with what it has snapped to, for the tool that is out, and where it is on the ground. */
  const cursor = useLiveValue<SnapResult | null>(null)
  const pointer = useLiveValue<Vec2 | null>(null)
  /** The wall a door or window would go in, and how far along: with the tool and level it was found for (`draftKey`). */
  const hoverOpening = useLiveValue<{ key: string; wall: Wall; offset: number } | null>(null)
  /** The box being drawn round things to pick them. */
  const box = useLiveValue<{ a: Pt; b: Pt } | null>(null)
  /** A phone in View: the spot of ground last tapped, whose level shows on a pin (fingers can't hover, PH-29). */
  const [groundPin, setGroundPin] = useState<Vec2 | null>(null)

  const [dragKind, setDragKind] = useState<Drag['type'] | null>(null)
  const drag = useRef<Drag | null>(null)
  const downAt = useRef<{ x: number; y: number } | null>(null)
  const shift = useRef(false)
  // Esc ended the drag under way: the release that follows is neither a click nor a drop.
  const escaped = useRef(false)
  /** Driveways the house move being dragged has left where they were (src/plan/moveHouse.ts), to say once it's let go. */
  const houseKept = useRef<HouseMove['kept']>([])
  // Fingers on the plan, a pinch in progress, and the last tap (for a double tap).
  const fingers = useRef(new Map<number, Pt>())
  // A finger's press with Select that waits to see if it is a tap, a drag (a pan) or a hold (AP-01).
  const fingerHold = useRef<{ world: Vec2; sx: number; sy: number; press: SelectPress; timer: ReturnType<typeof setTimeout> } | null>(null)
  // The hold's timer fires after a render or two: it picks with the plan as it is then.
  const selectPressNow = useRef<(world: Vec2, sx: number, sy: number, e: SelectPress) => void>(() => {})
  // A press that lands a wheel's pan or zoom goes on with the drawing it landed (onPointerDown).
  const pressNow = useRef<(e: ReactPointerEvent<SVGSVGElement>) => void>(() => {})
  useEffect(() => () => clearTimeout(fingerHold.current?.timer), [])
  const pinch = useRef<{ start: View; from: [Pt, Pt] } | null>(null)
  const afterPinch = useRef(false)
  const lastTap = useRef<Tap | null>(null)

  /** A press on a side of the block while the street question is up: a click (not a drag) picks it. */
  const streetPress = useRef<number | null>(null)
  const pressedAt = useRef(-Infinity)
  const lastDown = useRef<{ x: number; y: number; t: number } | null>(null)
  /** What lies flat under a point (src/plan/floorPick.ts): the next of them to pick if this press turns out a click, and when a floor was last pressed. */
  const floorNext = useRef<Selection | null>(null)
  const lastFloorPress = useRef(0)
  return {
    cursor,
    pointer,
    groundPin,
    setGroundPin,
    hoverOpening,
    dragKind,
    setDragKind,
    box,
    drag,
    downAt,
    shift,
    escaped,
    houseKept,
    fingers,
    fingerHold,
    selectPressNow,
    pressNow,
    pinch,
    afterPinch,
    lastTap,
    streetPress,
    pressedAt,
    lastDown,
    floorNext,
    lastFloorPress,
  }
}
