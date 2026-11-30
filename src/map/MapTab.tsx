// Site › Map: put the survey on the NSW map. Find the lot (an address, a Lot and DP, or a click on
// the aerial), fit the survey's boundary to it, nudge it if needed, and read what the NSW planning
// maps say about the lot. While the lot is being found the aerial fills the canvas, beside the
// panel; once it's placed the photo and the lot's lines show under the plan, and the land's flags
// join Approvals › Checks.

import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { tabRoute } from '../nav/route'
import { SKETCH_SIZE_ID } from '../start/SketchNotice'
import { activeCouncil, checkSettingsOf, councilFor } from '../checks/councils'
import { setCheckSettings, setCouncil } from '../checks/settings'
import type { Vec2 } from '../lib/geom'
import type { Survey } from '../lib/survey'
import { navigate, useRouter } from '../nav/router'
import { NeedsConnection } from '../offline/NeedsConnection'
import { useOnline } from '../offline/state'
import { usePlan } from '../plan/store'
import { useShell } from '../shell/context'
import { gridToMga } from './fit'
import { fromMga, middleOf } from './geo'
import { MapPicker, type MapViewState } from './MapPicker'
import type { MapPlace } from './model'
import type { PlanningFacts } from './planning'
import { isSketch } from '../start/sketch'
import { LotSearch } from './LotSearch'
import { StateGround } from './StateGround'
import { PLANNING_CREDIT, type Lot } from './services'
import { adjustPlace, placeOnLot, refreshPlanning, removePlace, setMapOptions, useMap, type SurveyOutline } from './store'
import { fitWords, pointWord } from './words'
import './map.css'

/** Wollongong, where the app starts looking. */
const START: MapViewState = { center: [150.8931, -34.4248], zoom: 15 }

const outlineOf = (survey: Survey): SurveyOutline => ({ boundary: survey.boundary.map(p => [p[0] + survey.origin[0], p[1] + survey.origin[1]] as Vec2), origin: survey.origin })

export function MapTab() {
  const { survey, project } = useShell()
  const noSurvey = isSketch(project) || !!project.dem
  const place = useMap(s => s.place)
  const [view, setView] = useState<MapViewState>(() => (place ? { center: middleOf(place.lot.ring), zoom: 19 } : START))
  const [found, setFound] = useState<Lot[]>([])
  const [picked, setPicked] = useState<Lot | null>(null)
  const [moving, setMoving] = useState(!place)
  const [trouble, setTrouble] = useState(false)
  const online = useOnline()
  const canvas = useCanvasHost()
  const sketch = isSketch(project)

  if (!survey) return <p className="muted">The survey needs to open before it can go on the map.</p>
  const outline = outlineOf(survey)

  const pick = (lot: Lot) => {
    setPicked(lot)
    setFound(f => (f.some(l => l.id === lot.id) ? f : [...f, lot]))
  }
  const show = (lots: Lot[]) => {
    setFound(lots)
    if (lots[0]) {
      setPicked(lots[0])
      setView({ center: middleOf(lots[0].ring), zoom: 19 })
    }
  }
  const place_ = (lot: Lot) => {
    const p = placeOnLot(outline, lot)
    setMoving(false)
    setPicked(null)
    setView({ center: middleOf(p.lot.ring), zoom: 19 })
  }

  return (
    <div className="map-tab">
      {place && !moving ? (
        <Placed place={place} outline={outline} view={view} onView={setView} onMove={() => setMoving(true)} fromLot={!!project.dem} />
      ) : (
        <>
          <p className="muted small explain">
            Find your block to see it on the aerial photo and read its zone and hazards from the NSW planning maps. What you type, and where the block is, go to NSW Government map services; nothing else leaves this browser.
          </p>
          <LotSearch onLots={show} />
          {/* Offline, the search above says why already. */}
          {trouble && online && (
            <p className="notice small map-trouble" role="alert">
              The map isn’t loading: this browser can’t reach the NSW map service just now. Check the connection, or try again in a minute.
              {sketch && (
                <>
                  {' '}
                  <button className="link" onClick={() => navigate(tabRoute(useRouter.getState().route, 'site', 'block'), { focus: SKETCH_SIZE_ID })}>
                    Sketch the block instead
                  </button>
                </>
              )}
            </p>
          )}
          {(() => {
            const map = <MapPicker view={view} onView={setView} lots={found} selected={picked?.id ?? place?.lot.id ?? null} onPick={pick} height={canvas ? 'fill' : 300} onTrouble={setTrouble} />
            // On the canvas beside the panel, where there's room to find the lot; in the panel if the canvas isn't there.
            return canvas ? createPortal(<div className="map-canvas">{map}</div>, canvas) : map
          })()}
          {picked ? (
            <div className="map-picked">
              <b>{picked.label}</b>
              {noSurvey ? (
                // A sketch, or levels from the state's model: nothing of the surveyor's to fit, so the lot can give the block instead.
                <StateGround key={picked.id} lot={picked} into="replace" />
              ) : (
                <>
                  <div className="row">
                    <button className="primary" onClick={() => place_(picked)}>
                      Fit my survey to this lot
                    </button>
                  </div>
                  <p className="muted small explain">The survey’s boundary is laid over the lot’s lines and turned until they match. You can nudge it after.</p>
                </>
              )}
            </div>
          ) : (
            <p className="muted small">{pointWord()} your lot on the map to pick it.</p>
          )}
          {place && (
            <div className="row">
              <button className="link" onClick={() => setMoving(false)}>
                Keep it on {place.lot.label}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** The canvas the panel floats over, for the map to fill while the lot is being found. */
function useCanvasHost(): HTMLElement | null {
  // The panel renders inside it, so it's there by the time the panel's tab opens.
  const [host] = useState(() => (typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.shell-main.viewport')))
  return host
}

function Placed({ place, outline, view, onView, onMove, fromLot }: { place: MapPlace; outline: SurveyOutline; view: MapViewState; onView: (v: MapViewState) => void; onMove: () => void; fromLot: boolean }) {
  const [step, setStep] = useState(0.25)
  const surveyLonLat = useMemo(() => outline.boundary.map(p => fromMga(gridToMga(place.fit, p), place.zone)), [outline, place.fit, place.zone])
  const fit = fitWords(place)
  // A survey replaced since it was placed has a new grid, so the old fit no longer lines up.
  const stale = Math.hypot(place.fit.from[0] - outline.origin[0], place.fit.from[1] - outline.origin[1]) > 0.001 && !place.onGrid
  const handle = place.areaRatio < 0.92 && !fit.loose
  const turn = (deg: number) => adjustPlace(outline, { turn: deg })
  const shift = (e: number, n: number) => adjustPlace(outline, { shift: [e * step, n * step] })
  const north = Math.abs(place.fit.rotation) >= 0.05 && !place.onGrid

  return (
    <>
      <div className="map-placed-head">
        <b>On {place.lot.label}</b>
        <button className="link" onClick={onMove}>
          Pick another lot
        </button>
      </div>
      <MapPicker view={view} onView={onView} lots={[place.lot]} selected={place.lot.id} onPick={() => {}} outline={surveyLonLat} height={260} />
      <NeedsConnection>The aerial photo and Read again wait for it. What the planning maps said is kept with the project.</NeedsConnection>
      {fromLot && !stale ? (
        // The block was made from this lot, so there's no fit to judge or nudge.
        <p className="muted small explain">The block’s boundary is the lot’s own lines from the NSW cadastre, and its ground the state’s elevation model.</p>
      ) : stale ? (
        <div className="notice small">
          The survey has changed since it was put on the map.{' '}
          <button className="link" onClick={() => placeOnLot(outline, place.lot)}>
            Fit it to {place.lot.label} again
          </button>
        </div>
      ) : (
        <p className={fit.loose ? 'notice small' : 'muted small'}>{fit.text}</p>
      )}
      {handle && !fromLot && <p className="muted small">The survey covers {Math.round(place.areaRatio * 100)}% of the lot’s area, so part of the lot isn’t in it. On a battle-axe lot that’s usually the access handle.</p>}
      {north && !fromLot && (
        <p className="muted small">
          Your survey’s north is turned {Math.abs(place.fit.rotation).toFixed(1)}° {place.fit.rotation > 0 ? 'anticlockwise' : 'clockwise'} from grid north.
        </p>
      )}
      {!fromLot && (
        <details className="checks-more map-nudge">
          <summary>Nudge it into place</summary>
          <div className="map-nudge-grid" role="group" aria-label="Move the survey on the map">
            <button className="secondary" onClick={() => turn(0.25)} aria-label="Turn anticlockwise a quarter degree">
              ↺
            </button>
            <button className="secondary" onClick={() => shift(0, 1)} aria-label="Move north">
              ↑
            </button>
            <button className="secondary" onClick={() => turn(-0.25)} aria-label="Turn clockwise a quarter degree">
              ↻
            </button>
            <button className="secondary" onClick={() => shift(-1, 0)} aria-label="Move west">
              ←
            </button>
            <button className="secondary" onClick={() => shift(0, -1)} aria-label="Move south">
              ↓
            </button>
            <button className="secondary" onClick={() => shift(1, 0)} aria-label="Move east">
              →
            </button>
          </div>
          <label className="map-step">
            <span>Each move</span>
            <select value={step} onChange={e => setStep(Number(e.target.value))}>
              <option value={0.05}>5 cm</option>
              <option value={0.25}>25 cm</option>
              <option value={1}>1 m</option>
            </select>
            <span className="muted small">Turns are ¼°.</span>
          </label>
        </details>
      )}

      <label className="check">
        <input type="checkbox" checked={place.aerial} onChange={e => setMapOptions({ aerial: e.target.checked })} />
        Aerial photo under the plan
      </label>
      {place.aerial && (
        <label className="sf-opacity">
          <span>Fade</span>
          <input type="range" min={0.2} max={1} step={0.05} value={place.opacity} aria-label="How strongly the photo shows" onChange={e => setMapOptions({ opacity: Number(e.target.value) })} />
        </label>
      )}
      <Planning place={place} />
      <label className="check">
        <input type="checkbox" checked={place.include} onChange={e => setMapOptions({ include: e.target.checked })} />
        Put the lot in project files I save
      </label>
      <p className="muted small explain">The lot stays with this project in this browser (and your cloud saves). Share links never show it, and project files only when this is ticked.</p>
      <div className="row">
        <button className="secondary" onClick={removePlace}>
          Take it off the map
        </button>
      </div>
    </>
  )
}

const yesNo = (hits: { name: string; middle: boolean }[], none: string) =>
  hits.length ? hits.map(h => `${h.name}${h.middle ? '' : ' (part of the lot)'}`).join(', ') : none

function Planning({ place }: { place: MapPlace }) {
  const reading = useMap(s => s.reading)
  const online = useOnline()
  const error = useMap(s => s.error)
  const plan = usePlan(s => s.plan)
  const settings = checkSettingsOf(plan?.checks)
  const f: PlanningFacts | null = place.planning
  const council = f ? (councilFor(f.lga) ?? councilFor(f.lep)) : null
  const on = activeCouncil(settings)
  // The map's height and floor space ratio feed the checks by themselves; a value typed under Lot facts overrides them.
  const typedOver = (map: number | null, typed: number | undefined) => map !== null && typed !== undefined && typed !== map
  const mapValues = f && (typedOver(f.height, settings.lepHeight) || typedOver(f.fsr, settings.lepFsr))

  return (
    <section className="map-planning" aria-labelledby="map-planning-head">
      <div className="map-placed-head">
        <h3 id="map-planning-head">What the planning maps say</h3>
        <button className="link" onClick={() => void refreshPlanning()} disabled={reading || !online}>
          {reading ? 'Reading…' : 'Read again'}
        </button>
      </div>
      {error && (
        <p className="notice small" role="alert">
          {error}
        </p>
      )}
      {!f && reading && <p className="muted small">Reading the zone and hazard maps for your lot…</p>}
      {f && (
        <>
          <dl className="map-facts">
            <dt>Council</dt>
            <dd>{f.lga ? titleCase(f.lga) : 'Not found'}</dd>
            <dt>Zone</dt>
            <dd>{f.zones.length ? f.zones.map(z => `${z.name}${z.middle ? '' : ' (part)'}`).join(', ') : 'Not found'}</dd>
            {f.height !== null && (
              <>
                <dt>Height of buildings</dt>
                <dd>{f.height} m</dd>
              </>
            )}
            {f.fsr !== null && (
              <>
                <dt>Floor space ratio</dt>
                <dd>{f.fsr}:1</dd>
              </>
            )}
            {f.lotSize && (
              <>
                <dt>Minimum lot size</dt>
                <dd>{f.lotSize}</dd>
              </>
            )}
            <dt>Heritage</dt>
            <dd>{f.heritage.length ? f.heritage.map(h => `${h.name}${h.kind && h.kind !== h.name ? `, ${h.kind.toLowerCase()}` : ''}`).join('; ') : 'None'}</dd>
            <dt>Bushfire prone</dt>
            <dd>{yesNo(f.bushfire, 'No')}</dd>
            <dt>Flood planning</dt>
            <dd>{yesNo(f.flood, f.lga === 'WOLLONGONG' ? 'Not on a map (ask council)' : 'No')}</dd>
            <dt>Landslide risk</dt>
            <dd>{yesNo(f.landslide, 'No')}</dd>
          </dl>
          {f.failed.length > 0 && <p className="notice small">Some maps didn’t answer ({f.failed.length}). Their checks say so; read again in a minute.</p>}
          {council && on?.id !== council.id && (
            <div className="row">
              <button className="secondary" onClick={() => setCouncil(council.id, true)}>
                Check against {council.name}’s rules
              </button>
            </div>
          )}
          {!council && f.lga && <p className="muted small">The checks don’t know {titleCase(f.lga)}’s own rules yet, so the DA checks stay off. The Housing Code checks apply across NSW.</p>}
          {mapValues && (
            <div className="row">
              <button
                className="secondary"
                onClick={() =>
                  setCheckSettings({
                    ...(typedOver(f.height, settings.lepHeight) ? { lepHeight: undefined } : {}),
                    ...(typedOver(f.fsr, settings.lepFsr) ? { lepFsr: undefined } : {}),
                  })
                }
              >
                Use the map’s {[typedOver(f.height, settings.lepHeight) && 'height', typedOver(f.fsr, settings.lepFsr) && 'floor space ratio'].filter(Boolean).join(' and ')} in the checks, not the one typed in
              </button>
            </div>
          )}
          <div className="row">
            <button
              className="link"
              onClick={() =>
                navigate({
                  kind: 'app',
                  area: 'approvals',
                  tab: 'checks',
                  view: 'plan',
                })
              }
            >
              See them in Checks
            </button>
          </div>
          <p className="muted small">
            A guide from the state’s maps, not a planning certificate: the council’s section 10.7 certificate is the final word. {PLANNING_CREDIT}.
          </p>
        </>
      )}
    </section>
  )
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase())
