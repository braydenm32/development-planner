// What sits over the plan's edges: north, the level a tap read, and the Key with its switches.

import { ContoursKey } from '../components/FinishedContours'
import { GroundKey } from '../components/GroundOverlay'
import { SetbacksKey } from '../components/SetbackLines'
import { ZoomButtons } from '../components/ZoomButtons'
import { madeContoursText } from '../lib/madeContours'
import { KeyChip } from '../phone/PlanChips'
import { floorVsGround, groundAtPlan } from '../plan/groundOverlay'
import type { PlanEnv } from './env'
import type { PlanEditorProps } from './usePlanState'
import { SnapKey } from '../pointer/PlanGrid'
import { lazily } from '../shell/lazily'
import { DrawingsKey } from '../site/DrawingsKey'
import { SketchKey } from '../sketch/SketchPanel'
import { ShadowsKey } from '../sun/ShadowPlan'

// Best spot on the block (src/bestspot) brings its search with it: fetched when the Key is first
// opened or a search has a result to draw (src/shell/lazily.tsx).
const BestSpotKey = lazily(() => import('../bestspot/BestSpotPlan').then(m => m.BestSpotKey), null)

/** Which way north is, on the page as it is turned. */
export function PlanCompass({ env }: { env: PlanEnv }) {
  const { plan } = env.now
  const { rho } = env.screen
  const northDeg = plan.placement.rotation - (rho * 180) / Math.PI
  return (
    <div className="plan-compass" title="North">
      <div className="needle" style={{ ['--az' as string]: `${northDeg}deg` }}>
        <span>N</span>
      </div>
    </div>
  )
}

/** A phone's View: the level of the spot of ground last tapped (fingers can't hover, PH-29). */
export function GroundPin({ env }: { env: PlanEnv }) {
  const { noFloor, plan, survey, terrain, viewOnly } = env.now
  const { groundPin } = env.hand
  const { isLowest, levelRL } = env.scene
  const { S } = env.screen
  const { tm } = env.tools
  const pinGround = groundPin && viewOnly ? groundAtPlan(groundPin, plan.placement, survey, terrain.grid) : null
  if (!groundPin || pinGround === null || tm.on) return null
  return (
    <div className="plan-ground-pin" style={{ left: S(groundPin)[0], top: S(groundPin)[1] }}>
      <div className="ground-pin" role="status">
        <div className="ground-pin-tip">
          <b>Ground RL {pinGround.toFixed(2)}</b>
          {!noFloor && <span>{floorVsGround(pinGround, levelRL, isLowest)}</span>}
        </div>
        <i className="ground-pin-dot" aria-hidden="true" />
      </div>
    </div>
  )
}

/** The foot of the plan: its zoom and fit, and the Key with its switches. */
export function PlanActions({ env, onShowGroundChange, setbacksSwitch }: { env: PlanEnv } & Pick<PlanEditorProps, 'onShowGroundChange' | 'setbacksSwitch'>) {
  const { earth, frame, noFloor, plan, showGround, survey, terrain, tool, viewOnly, worksTab } = env.now
  const { changeFinished, contours, finishedOn, houseless, isLowest, setSketchShown, sketchShown } = env.scene
  const { fitView, k, setAround, setView, settle } = env.screen
  const { comments } = env.tools
  const fitButton = (
    <button
      className="secondary"
      onClick={() => {
        setAround(null)
        setView(fitView())
        settle()
      }}
    >
      Fit to view
    </button>
  )
  return (
    <div className="plan-actions">
      {frame ? (
        // The frame has its own Fit and zoom buttons (src/shell/CanvasChrome.tsx).
        fitButton
      ) : (
        <div className="zoom-row">
          <ZoomButtons />
          {fitButton}
        </div>
      )}
      <KeyChip>
        <GroundKey on={showGround} onChange={onShowGroundChange} lowest={isLowest} floor={!noFloor && !houseless} works={worksTab && !!earth && earth.result.cut + earth.result.fill > 0.01}>
          {contours?.any && <ContoursKey on={finishedOn} onChange={changeFinished} interval={contours.minor} />}
          {survey.madeContours && <p className="small muted made-contours">{madeContoursText(survey)}</p>}
          {setbacksSwitch && <SetbacksKey on={setbacksSwitch.on} onChange={setbacksSwitch.onChange} />}
          {comments.key}
          {(!!plan.sketch?.length || tool === 'sketch') && <SketchKey on={sketchShown} onChange={setSketchShown} plan={plan} />}
          {/* A plan picture under the plan: fade, hide or line it up again where it's traced over (SITE-10). */}
          {!viewOnly && <DrawingsKey />}
          <ShadowsKey />
          {!houseless && !viewOnly && <BestSpotKey plan={plan} survey={survey} terrain={terrain} />}
          {!viewOnly && <SnapKey k={k} />}
        </GroundKey>
      </KeyChip>
    </div>
  )
}
