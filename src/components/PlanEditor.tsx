import { useLayoutEffect } from 'react'
import { PlanWords } from '../a11y/PlanWords'
import { PLAN_CANVAS } from '../a11y/planCanvas'
import { LevelMenu } from './LevelMenu'
import { PHONE_LABELS_K, useLabelDeclutter } from './declutter'
import { PlanHints } from '../guide/PlanHints'
import { endTyping } from '../nav/keys'
import { EmptyPlanCard } from '../phone/EmptyPlanCard'
import { PhoneLevelChip } from '../phone/PlanChips'
import { PLAN_HATCHES } from '../plancanvas/hatches'
import { PictureSvg } from '../plancanvas/PictureSvg'
import { PlanCanvas } from '../plancanvas/PlanLayer'
import { Along } from '../plancanvas/switch'
import { BlockLayers } from '../planedit/BlockLayers'
import { HouseLayers } from '../planedit/HouseLayers'
import { LiveSheet } from '../planedit/LiveSheet'
import { MarkLayers } from '../planedit/MarkLayers'
import { GroundPin, PlanActions, PlanCompass } from '../planedit/PlanChrome'
import { PlanStatus } from '../planedit/PlanStatus'
import { ScaleBar } from '../planedit/ScaleBar'
import { WordLayers } from '../planedit/WordLayers'
import { planAim } from '../planedit/aim'
import { planDrags } from '../planedit/drags'
import type { PlanEnv } from '../planedit/env'
import { planGrabbing } from '../planedit/grabbing'
import { planHandles } from '../planedit/handles'
import { planMoving } from '../planedit/moving'
import { onPaper } from '../planedit/onPaper'
import { planPlacing } from '../planedit/placing'
import { planPress } from '../planedit/press'
import { planRelease } from '../planedit/release'
import { planSymbols } from '../planedit/symbols'
import { useDraft } from '../planedit/useDraft'
import { useDrawStep } from '../planedit/useDrawStep'
import { useHand } from '../planedit/useHand'
import { usePlanKeys } from '../planedit/usePlanKeys'
import { usePlanScene } from '../planedit/usePlanScene'
import { usePlanState, type PlanEditorProps } from '../planedit/usePlanState'
import { usePlanTools } from '../planedit/usePlanTools'
import { useStackNote } from '../planedit/useStackNote'
import { useViewport } from '../planedit/useViewport'
import { useWallRun } from '../planedit/useWallRun'
import { StillDrawing } from '../plan/settled'
import { spanDone, spanStart } from '../speed/readout'

export function PlanEditor(props: PlanEditorProps) {
  const { onShowGroundChange, setbacksSwitch } = props
  // Timed for the speed readout while it's on (src/speed/readout.ts).
  const drawStart = spanStart()
  useLayoutEffect(() => spanDone('Plan drawn', drawStart))
  const now = usePlanState(props)
  const hand = useHand()
  const draft = useDraft(now.draftKey)
  const scene = usePlanScene(now, hand.dragKind)
  const screen = useViewport(now, hand, scene)
  const handles = planHandles(scene, screen)
  const symbols = planSymbols(now, scene, screen)
  const aim = planAim(now, hand, draft, scene, screen)
  const run = useWallRun(now, draft)
  const tools = usePlanTools({ now, hand, scene, screen, handles, symbols, aim, run })
  const env: PlanEnv = { now, hand, draft, scene, screen, handles, symbols, aim, run, tools }
  // The big drawing goes by the earthworks it was last drawn with while something is dragged (usePlanState.ts).
  const drawnEnv: PlanEnv = now.earth === now.groundDrawn ? env : { ...env, now: { ...now, earth: now.groundDrawn } }
  // What is under the plan's words, the house and all under it, is drawn where it was written, and moved along by a pan (paper.ts).
  const groundEnv = onPaper(drawnEnv)
  const { along } = groundEnv.screen
  const placing = planPlacing(env)
  const noteStack = useStackNote(now.selection)
  const drags = planDrags(env, placing)
  const grabbing = planGrabbing(env, noteStack)
  const press = planPress(env, placing, drags, grabbing)
  const onPointerMove = planMoving(env, drags)
  const { onPointerUp, onPointerCancel } = planRelease(env, placing, drags, press, noteStack)
  usePlanKeys(env, placing, drags)
  useDrawStep(env)
  const { askingStreet, frame, inDesign, level, noFloor, plan, tool, touch, viewOnly } = now
  const { cursor, drag, hoverOpening, pointer } = hand
  const { calmPlan, earthWords, gesturing, grounded, levelMenu, levelRL } = scene
  const { k, svgRef } = screen
  const { brush, comments, flow, habits, mn, sections, site, strip, tm } = tools
  const { onDoubleClick } = placing

  // Labels that would pile up hide the lower of each pair; a phone zoomed out drops the small numbers (C20).
  useLabelDeclutter(svgRef, !!touch?.phone && k < PHONE_LABELS_K, gesturing)

  return (
    <div className={`plan-editor${viewOnly ? ' view-only' : ''}`}>
      <PlanWords plan={gesturing ? calmPlan : plan} level={level} changes={!viewOnly} earth={earthWords} />
      {/* With the plan drawn on canvases, all of it from the block up to the roofs is on these three, and the drawing over them is see-through there. */}
      <PlanCanvas sheet="ground" along={along} />
      <PlanCanvas sheet="tint" along={along} />
      <PlanCanvas sheet="house" along={along} />
      <svg
        ref={svgRef}
        {...PLAN_CANVAS}
        className={`plan-svg tool-${tool}${site.active ? ' site-tool' : ''}${flow.active || sections.active || (brush.active && !brush.painting) ? ' flow-picking' : ''}${brush.painting ? ' grade-brush' : ''}`}
        // A box in the card being typed in keeps its value before the press acts (panels-01), so
        // the value goes to what it was typed for, not to what the press picks, and a drag starts
        // from the plan with it: React draws that change before onPointerDown runs. A finger's waits
        // for its tap (fingerTap).
        onPointerDownCapture={e => {
          if (e.pointerType !== 'touch') endTyping()
        }}
        onPointerDown={press.onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={touch ? onPointerCancel : undefined}
        onPointerLeave={() => {
          flow.leave()
          if (!drag.current) cursor.set(null)
          hoverOpening.set(null)
          pointer.set(null)
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={e => e.preventDefault()}
      >
        <PictureSvg marks={[PLAN_HATCHES]} />
        {/* While something in the plan is dragged this drawing is left as it is: what moves is hidden here, once, and drawn on the sheet over it (Carried.tsx). */}
        <StillDrawing.Provider value={true}>
          <Along.Provider value={along}>
            <BlockLayers env={groundEnv} />
          </Along.Provider>
          <g data-lift="house">
            <Along.Provider value={along}>
              <HouseLayers env={groundEnv} />
            </Along.Provider>
            <WordLayers env={env} />
            <MarkLayers env={drawnEnv} />
            {habits.over}
          </g>
        </StillDrawing.Provider>
      </svg>
      {/*
        What follows the pointer (the wall being drawn, its length tag, guides, snap marks, the
        setback guide) is drawn on a layer of its own over the plan, so a pointer move redraws
        this layer and not the whole plan under it. It takes no clicks: they go to the plan.
      */}
      <LiveSheet env={env} />
      {comments.pins}
      {habits.html}

      <PlanCompass env={env} />
      <GroundPin env={env} />
      {/* On a phone, and anywhere nothing can be drawn (a shared view), the chip picks the floor to look at. */}
      {noFloor ? null : touch?.phone || viewOnly ? (
        <PhoneLevelChip plan={plan} level={level} rl={levelRL} />
      ) : (
        <LevelMenu rows={levelMenu} action={viewOnly || !grounded.has(level) ? undefined : flow.chipAction} />
      )}
      <PlanActions env={env} onShowGroundChange={onShowGroundChange} setbacksSwitch={setbacksSwitch} />
      <ScaleBar k={k} />
      {site.bar}
      {site.chips}
      {flow.html}
      {comments.html}
      {mn.html}
      {tm.html}
      {strip.html}
      {/* In the app's Design area, while things can be drawn: the next step, and the street question after an import. */}
      {/* One thing at a time: the next-step tip waits while the street question is up. */}
      {frame && !viewOnly && !site.active && inDesign && !askingStreet && <PlanHints plan={plan} level={level} phone={!!touch?.phone} />}
      {/* A phone's View of a plan with nothing drawn: where drawing is easier, and the way to Edit (PH-28). */}
      {frame && viewOnly && touch?.phone && !site.active && inDesign && !askingStreet && <EmptyPlanCard plan={plan} />}
      <PlanStatus env={env} />
    </div>
  )
}

