// A layer of the plan, drawn from its marks (picture.ts): as SVG where it stands, or, with the switch
// on (switch.ts), on one of the plan's canvas sheets, leaving a place in the drawing where it stood.
// And the canvas a sheet is painted on, which PlanEditor puts between its drawings.

import { useContext, useLayoutEffect, useMemo, useRef } from 'react'
import { sortLabels } from '../components/declutter'
import { joinGlide } from '../plan/glide'
import { anyFelt, kept, matrixOf, type Marks } from './picture'
import { PictureSvg, Unseen } from './PictureSvg'
import { sheetOn, type SheetName } from './sheet'
import { Along, Moved, OnTop, useOnCanvas } from './switch'

interface LayerProps {
  sheet: SheetName
  /** What it draws. Layers of a sheet lie over one another as they stand in the drawing. */
  marks: Marks
}

export function PlanLayer(props: LayerProps) {
  return useOnCanvas() ? <OnSheet {...props} /> : <PictureSvg marks={props.marks} />
}

const stageOf = (el: Element | null) => el?.closest('.plan-editor') ?? null

/** Where nothing is left in the drawing but the place, which its colours are read in; and where unseen copies are, which take the pointer as if they were seen. */
const EMPTY = { display: 'none' } as const
const UNSEEN = { visibility: 'hidden', pointerEvents: 'painted' } as const
/** The same on the top sheet, which takes no pointer: there for the labels' sorting out alone. */
const MEASURED = { visibility: 'hidden' } as const

function OnSheet({ sheet, marks: now }: LayerProps) {
  const stood = useRef<SVGGElement>(null)
  // The marks as they were, while they say the same: then the sheet isn't painted again.
  const was = useRef<Marks>(now)
  // eslint-disable-next-line react-hooks/refs -- what it holds only ever stands for what is being drawn now
  const marks = (was.current = kept(was.current, now))
  const by = useContext(Moved)
  const moved = useMemo(() => matrixOf(by), [by])
  useLayoutEffect(() => {
    const host = stood.current
    const stage = stageOf(host)
    if (host && stage) sheetOn(stage, sheet).put(stood, host, marks, moved)
  }, [sheet, marks, moved])
  useLayoutEffect(() => {
    const stage = stageOf(stood.current)
    return () => {
      if (stage) sheetOn(stage, sheet).take(stood)
    }
  }, [sheet])
  // A layer that is one thing a drag can lift is lifted by its place.
  const one = marks.length === 1 && marks[0]
  const only = one && one.t !== 'defs' && one.t !== 'faded' ? one.lift : undefined
  const words = useContext(OnTop)
  const felt = anyFelt(marks, words)
  const [x, y] = useContext(Along)
  return (
    <g ref={stood} data-lift={only} style={!felt ? EMPTY : words ? MEASURED : UNSEEN} transform={felt && (x || y) ? `translate(${x} ${y})` : undefined}>
      {felt && <Unseen marks={marks} words={words} />}
    </g>
  )
}

const STILL = [0, 0] as const

/** The canvas of a sheet; nothing while the switch is off. `along`: how far along its marks stand (Along). */
export function PlanCanvas({ sheet, along = STILL }: { sheet: SheetName; along?: readonly [number, number] }) {
  const on = useOnCanvas()
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    const stage = stageOf(canvas)
    if (!canvas || !stage) return
    joinGlide(stage as HTMLElement)
    return sheetOn(stage, sheet).mount(canvas)
  }, [on, sheet])
  const [x, y] = along
  useLayoutEffect(() => {
    const stage = on && stageOf(ref.current)
    if (stage) sheetOn(stage, sheet).place([x, y])
  }, [on, sheet, x, y])
  // Turned on or off, the ground's labels are new pieces of the drawing, not yet sorted out.
  const stage = useRef<Element | null>(null)
  useLayoutEffect(() => {
    stage.current = stageOf(ref.current) ?? stage.current
    if (sheet === 'ground') sortLabels(stage.current?.querySelector<SVGSVGElement>(':scope > .plan-svg') ?? null, true)
  }, [on, sheet])
  return on ? <canvas ref={ref} className={`plan-canvas ${sheet}`} aria-hidden="true" /> : null
}
