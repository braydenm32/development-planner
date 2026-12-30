// A layer of the plan, drawn from its marks (picture.ts): as SVG where it stands, or, with the switch
// on (switch.ts), on one of the plan's canvas sheets, leaving a mark in the drawing where it stood.
// And the canvas a sheet is painted on, which PlanEditor puts between its drawings.

import { useLayoutEffect, useRef } from 'react'
import type { Marks } from './picture'
import { PictureSvg } from './PictureSvg'
import { sheetOn, type SheetName } from './sheet'
import { usePlanCanvas } from './switch'

interface LayerProps {
  sheet: SheetName
  /** Its place on the sheet: a higher number is drawn over a lower. */
  order: number
  marks: Marks
}

export function PlanLayer(props: LayerProps) {
  return usePlanCanvas(s => s.on) ? <OnSheet {...props} /> : <PictureSvg marks={props.marks} />
}

const stageOf = (el: Element | null) => el?.closest('.plan-editor') ?? null

function OnSheet({ sheet, order, marks }: LayerProps) {
  const stood = useRef<SVGGElement>(null)
  useLayoutEffect(() => {
    const host = stood.current
    const stage = stageOf(host)
    if (host && stage) sheetOn(stage, sheet).put(stood, host, order, marks)
  }, [sheet, order, marks])
  useLayoutEffect(() => {
    const stage = stageOf(stood.current)
    return () => {
      if (stage) sheetOn(stage, sheet).take(stood)
    }
  }, [sheet])
  return <g ref={stood} style={{ display: 'none' }} />
}

/** The canvas of a sheet; nothing while the switch is off. */
export function PlanCanvas({ sheet }: { sheet: SheetName }) {
  const on = usePlanCanvas(s => s.on)
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    const stage = stageOf(canvas)
    if (canvas && stage) return sheetOn(stage, sheet).mount(canvas)
  }, [on, sheet])
  return on ? <canvas ref={ref} className={`plan-canvas ${sheet}`} aria-hidden="true" /> : null
}
