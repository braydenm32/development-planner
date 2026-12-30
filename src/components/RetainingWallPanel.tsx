import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Survey } from '../lib/survey'
import { bearingName, type Terrain } from '../lib/terrain'
import { DEFAULT_BENCH, earthworksOf, levelById, sortedLevels, wallLength, type Plan, type Retain, type SideLevel, type Wall } from '../plan/model'
import { moveWall, setWallLength, updateWall } from '../plan/ops'
import { wallLengthProblem } from '../plan/wallJoins'
import { housePadRL, MIN_BENCH, sideRL } from '../plan/platforms'
import { batterText } from '../plan/batters'
import { earthSideOf, workOutSide } from '../plan/earthSide'
import { wallsOnTop } from '../plan/wallOnRetaining'
import { gapShift, HOUSE_WALL_NOTE } from '../plan/retainOffer'
import { ENGINEER_TEXT, needsEngineer } from '../checks/engineer'
import {
  besideLevel,
  offersHouseOnTop,
  engineerNote,
  exposedHeight,
  heightNote,
  heldByPad,
  highestOn,
  houseGap,
  insideHouse,
  INSIDE_HOUSE_NOTE,
  levelsForHeight,
  lowestOn,
  otherSide,
  padLevels,
  retainingProfile,
  retainingSection,
  RETAINING_FREEBOARD,
  sideBearing,
  sideChange,
  sideChangeAt,
  type RetainingSection,
  type Side,
} from '../plan/retaining'
import { retainingTitle } from './inspector'
import { answerRunHeight, keepAskedHeights, keepNewRetaining, setEarthSide, startSidePick, stopSidePick, tidyRetain, useRetaining } from '../plan/retainingSession'
import { wallChange, wallChangeText } from '../plan/wallChange'
import { showChanged } from '../plan/wallFocus'
import { useCosts } from '../costs/store'
import { money } from '../costs/format'
import { usePlan } from '../plan/store'
import { useSettledPlan } from '../plan/settled'
import type { Earth } from '../plan/useEarthworks'
import { Num, Select } from './fields'
import { LevelBox, NumberBox } from './RetainingBoxes'
import { benchNote, EARTH_SIDE_NOTE, earthSideNote, otherWayNote, retainingTypes } from './retainingWords'
import { holdsBackSentence, levelLabel, SIDE_WORDS, sideLabel as sideWords } from './retainingWords'
import { WallsHere } from './WallsHere'
import { HouseOnTop, houseOnTopNote } from './HouseOnTop'
import { RetainingSetNotes } from './RetainingSetNotes'
import { forTouch } from '../phone/words'
import { runBend } from '../plan/wallList'
import { focusLost } from '../a11y/rowFocus'
import { wallPanelOpened } from '../plan/wallFocus'
import { metres, rlText } from '../shell/format'

interface Props {
  wall: Wall
  plan: Plan
  survey: Survey
  terrain: Terrain
  earth: Earth | null
}

/**
 * A retaining wall's panel. The simple flow first: the earth side (a click on the plan, or the
 * uphill and downhill buttons), how high the earth behind it is, a live section, then Done. A wall
 * is kept as soon as it's drawn: Delete (or Undo) takes it off.
 * Exact levels either side, the levelled benches and the wall's size and kind wait under one
 * disclosure. Asks about a wall just drawn, and edits one selected.
 */
export function RetainingWallPanel({ wall, plan: livePlan, survey, terrain, earth }: Props) {
  // While a drag is under way the card reads the plan as it last rested, as the plan's words do
  // (src/plan/settled.ts): its profiles, section and earthworks change follow when the drag ends,
  // not on every pointer move. A wall the drag itself made reads the plan as it is.
  const gesturing = usePlan(s => s.gestureStart !== null)
  const calmPlan = useSettledPlan(livePlan)
  const calmWall = gesturing ? calmPlan.walls.find(x => x.id === wall.id) : undefined
  const plan = calmWall ? calmPlan : livePlan
  const w = calmWall ?? wall
  const isNew = useRetaining(s => s.newWall === w.id)
  const pieces = useRetaining(s => (s.newWall === w.id ? s.run.length : 1))
  const picking = useRetaining(s => s.sidePick === w.id)
  const costs = useCosts(s => s.data)
  const [details, setDetails] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const st = usePlan.getState()
  const finished = earth?.result.grid ?? terrain.grid
  const prof = useMemo(() => retainingProfile(w, plan, survey.origin, finished), [w, plan, survey, finished])
  const nat = useMemo(() => retainingProfile({ ...w, retain: undefined }, plan, survey.origin, terrain.grid), [w, plan, survey, terrain])
  const section = useMemo(() => retainingSection(w, plan, survey.origin, terrain.grid, finished), [w, plan, survey, terrain, finished])
  const gaps = useMemo(() => ({ left: houseGap(w, plan, 'left'), right: houseGap(w, plan, 'right') }), [w, plan])
  const inside = useMemo(() => insideHouse(w, plan), [w, plan])
  // What the wall changes, against the plan without it: the line under the height box.
  // The lit ground goes with the panel.
  useEffect(() => () => showChanged(null), [])
  // Opened from the keyboard (a list row, Add wall, typed add), focus would drop to the page as the
  // list goes: it lands on the panel's heading instead (AP-08).
  // The heading is the inspector's own (src/components/InspectorHead.tsx), above this panel.
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    wallPanelOpened(w.id)
    if (focusLost()) ref.current?.closest('.inspector')?.querySelector<HTMLElement>('.inspector-head h2')?.focus()
  }, [w.id])
  const change = useMemo(() => (earth && !insideHouse(w, plan) ? wallChange(plan, w, survey, terrain.grid, earth, costs) : null), [plan, w, survey, terrain, earth, costs])

  // Walls from older plans have no levels: show the side the ground says, and write nothing until asked.
  const r: Retain = w.retain ?? { high: prof.high ?? 'left' }
  const low = otherSide(r.high)
  // The part of the house the wall is beside: the level whose pad its levels follow, when they follow
  // one; otherwise the nearest part of the house, wherever it was drawn (a wall by the garage on an
  // upper split level is beside that level, not the lowest).
  const beside = useMemo(() => besideLevel(plan, w), [plan, w])
  const wl = beside.level
  const pad = housePadRL(plan, wl)
  // The parts of the house on the ground it could be beside: asked only when there's more than one.
  const besides = padLevels(plan)
  const split = besides.length > 1 || (plan.levels.length > 1 && sortedLevels(plan)[0]?.id !== wl)
  const padName = split ? `${levelById(plan, wl)?.name ?? 'this level'} pad` : 'house pad'
  const levelRL = (lv: SideLevel) => sideRL(plan, lv, wl)
  const ew = earthworksOf(plan)
  // Clears the flag older saves left on a drawn wall that was waiting for Keep.
  const set = (next: Retain) => st.commit(p => updateWall(p, w.id, { retain: tidyRetain({ ...next, draft: undefined }) }))
  // Setting a level or the top by hand overrides the height question's answer.
  const setExact = (next: Retain) => set({ ...next, askedHeight: undefined, filledSide: undefined })

  // Uphill and downhill by the natural ground, named by compass.
  const uphill: Side | null = nat.high
  const sides: Side[] = uphill ? [uphill, otherSide(uphill)] : ['left', 'right']
  const compass = (s: Side) => bearingName(sideBearing(w, s, plan))
  // A new run that turns corners: one compass name can't hold for every piece, so its sides are
  // named by the bend (TI-15), the same for each piece; uphill still shows by the arrow.
  // The same empty list each time, or the store's selector never settles (React loops on a new array).
  const run = useRetaining(s => (s.newWall === w.id ? s.run : NO_RUN))
  const bend = useMemo(() => runBend(run.map(id => plan.walls.find(x => x.id === id)).filter((x): x is Wall => !!x)), [run, plan])
  const sideName = (s: Side) =>
    bend ? `${s === bend ? 'Inside' : 'Outside'} of the bend` : uphill ? `${s === uphill ? 'Uphill' : 'Downhill'} (${compass(s)})` : `${cap(compass(s))} side`
  const slopeWord = (s: Side) => (uphill ? (s === uphill ? 'Uphill' : 'Downhill') : `${cap(compass(s))} side`)

  // With the house on it, the levels either side say which side the earth is on (src/plan/earthSide.ts).
  const found = useMemo(() => (wallsOnTop(plan, w.id).length ? earthSideOf(w, plan, survey.origin, terrain.grid) : null), [plan, w, survey, terrain])
  const foundNote = found && earthSideNote(r, found)
  // The end of the wall that wants a wall of its own: along the wall is a quarter turn on from its left side.
  const endOf = found?.other?.end ? bearingName((sideBearing(w, 'left', plan) + (found.other.end === 'b' ? 90 : 270)) % 360) : null
  const splitNote = found && otherWayNote(found, endOf)

  const chooseSide = (s: Side) => {
    stopSidePick()
    // Picking the lower side fills it: by the height asked, or the one showing now.
    setEarthSide(w.id, s, survey.origin, terrain.grid, prof.maxHeight)
  }

  const levelOf = (s: Side): SideLevel | undefined => (s === r.high ? r.highLevel : r.lowLevel)
  const benchOf = (s: Side): number | undefined => (s === r.high ? r.highBench : r.lowBench)
  // A side taken to the pad takes the pad of the part of the house it's beside.
  const padPick = (v: SideLevel | undefined): Partial<Retain> => (v === 'pad' && r.pad === undefined && wl !== w.level ? { pad: wl } : {})
  const setLevel = (s: Side, v: SideLevel | undefined) => setExact(s === r.high ? { ...r, ...padPick(v), highLevel: v } : { ...r, ...padPick(v), lowLevel: v })
  const setBench = (s: Side, v: number) => set(s === r.high ? { ...r, highBench: v } : { ...r, lowBench: v })
  /** How a side's ground is finished at the wall, against the natural ground there. */
  const depth = (s: Side): string => {
    const lv = levelOf(s)
    if (lv === undefined) {
      // Batters round the wall's ends, or the house's, can still reach it.
      const down = Math.max(...prof.samples.map((x, i) => nat.samples[i][s] - x[s]))
      const up = Math.max(...prof.samples.map((x, i) => x[s] - nat.samples[i][s]))
      if (down > 0.03 || up > 0.03) return "Natural, with earth slopes (batters) round the wall's ends"
      return 'Natural ground'
    }
    const level = levelRL(lv)
    const cut = highestOn(nat, s) - level
    const fill = level - lowestOn(nat, s)
    if (cut > 0.005 && fill > 0.005) return `Cut up to ${metres(cut)}, filled up to ${metres(fill)}`
    if (cut > 0.005) return `${lv === 'pad' ? 'Cut to pad, up' : 'Cut up'} to ${metres(cut)} deep`
    if (fill > 0.005) return `${lv === 'pad' ? 'Filled to pad, up' : 'Filled up'} to ${metres(fill)} deep`
    return 'Level with the ground'
  }
  const faces = (s: Side) => gaps[s] !== null

  const height = prof.maxHeight
  const exposed = exposedHeight(prof)
  const tall = needsEngineer(height)
  const highGround = highestOn(prof, r.high)
  const len = wallLength(w)

  // The house pad on one side, with the house beside it: the gap between them is the levelled bench.
  const houseSide: Side | null = r.lowLevel === 'pad' && gaps[low] !== null ? low : r.highLevel === 'pad' && gaps[r.high] !== null ? r.high : null
  const gapNow = houseSide ? gaps[houseSide] : null
  const setGap = (g: number) => {
    if (!houseSide || gapNow === null) return
    const by = gapShift(w, houseSide, g, gapNow)
    const bench = Math.max(MIN_BENCH, Math.round(g * 1000) / 1000)
    st.commit(p => {
      const moved = moveWall(p, w.id, by, p)
      const next: Retain = houseSide === r.high ? { ...r, highBench: bench } : { ...r, lowBench: bench }
      return keepAskedHeights(p, updateWall(moved, w.id, { retain: tidyRetain(next) }), survey.origin, finished)
    })
  }

  /**
   * A side's label under the section: read from the finished ground against the natural where the
   * section is drawn, so it says what the drawing shows there (NU-12). What happens elsewhere along
   * the wall (the batters round its ends) goes in a line of its own (alongNote).
   */
  const sideLabel = (s: Side) => {
    const lv = levelOf(s)
    const ch = sideChangeAt(prof, nat, s, section.at)
    // With no level of its own, what changed it: the house pad when the ground there is at the pad.
    let most = 0
    prof.samples.forEach((x, i) => {
      if (Math.abs(x.s - section.at) < Math.abs(prof.samples[most].s - section.at)) most = i
    })
    const byPad = Math.abs(prof.samples[most][s] - pad) < 0.02
    return sideWords({
      slope: slopeWord(s),
      level: lv === undefined ? null : lv === 'pad' ? `${padName}, ${rlText(pad)}` : rlText(lv),
      ...ch,
      by: byPad ? padName : null,
    })
  }

  /** Along the wall, beyond the section: the most a side is cut or filled when that's more than the section shows. */
  const alongNote = (s: Side, words: string) => {
    const here = sideChangeAt(prof, nat, s, section.at)
    const all = sideChange(prof, nat, s)
    if (all.cut > here.cut + 0.05) return `Along the wall the ground ${words} is cut up to ${metres(all.cut)}, where the earth slopes (batters) wrap round its ends.`
    if (all.fill > here.fill + 0.05) return `Along the wall the ground ${words} is filled up to ${metres(all.fill)}, where the earth slopes (batters) wrap round its ends.`
    return ''
  }
  const along = [alongNote(r.high, 'behind it'), alongNote(low, 'in front of it')].filter(Boolean).join(' ')

  const levelsSummary = [
    r.lowLevel === undefined ? 'Low side kept natural' : r.lowLevel === 'pad' ? `Low side cut to the ${padName}, ${rlText(pad)}` : `Low side finished at ${rlText(r.lowLevel)}`,
    r.highLevel === undefined ? 'earth side kept natural' : `earth side finished at ${rlText(levelRL(r.highLevel))}`,
  ].join(', ')
  // The height box shows the wall's real height, the one its tag, sentence and list give; the note
  // under it says what was typed and why the ground gives another height when it does (TI-06).
  const note = heightNote(w.retain, prof, plan, nat)
  const padHeight = heldByPad(w.retain, prof, plan, nat)
  // A new run's answer goes to every piece of it.
  const askHeight = (h: number) => (isNew && pieces > 1 ? answerRunHeight(w.id, h, survey.origin, finished) : set(levelsForHeight(r, plan, prof, h)))
  // The earth side still ends up lower than the low side: nothing has raised it yet.
  const lean = prof.samples.reduce((t, x) => t + x[r.high] - x[low], 0) / prof.samples.length
  // A side worked out from the levels isn't asked to be filled: where it reads level, a pad beyond it was cut to the same level.
  const wrongWay = lean < -0.02 && !(r.sideBy === 'house' && found?.side === r.high)
  const filledTo = uphill && r.high !== uphill && !wrongWay && r.highLevel !== undefined ? levelRL(r.highLevel) : null

  const benchField = (s: Side) => {
    const lv = levelOf(s)
    if (lv === undefined) return null
    const cuts = levelRL(lv) < highestOn(nat, s)
    return (
      <span className="rw-bench">
        Level for
        <NumberBox
          label={`Width of level ground beside the wall, ${s === r.high ? 'earth side' : 'low side'}`}
          value={Math.max(benchOf(s) ?? DEFAULT_BENCH, MIN_BENCH)}
          decimals={1}
          unit="m"
          min={MIN_BENCH}
          max={30}
          onCommit={v => v !== undefined && setBench(s, v)}
        />
        {r.slopes ? <>then {batterText(cuts ? ew.cutBatter : ew.fillBatter)}</> : 'then an open edge'}
      </span>
    )
  }

  const notes = [
    !inside && found ? EARTH_SIDE_NOTE : null,
    !inside && offersHouseOnTop(plan, w) ? houseOnTopNote(plan, w) : null,
    !inside && houseSide && gapNow !== null ? `Gap to the house: ${gapNow < 0.05 ? HOUSE_WALL_NOTE : benchNote(gapNow, houseSide === low ? (change?.cut ?? 0) : 0)}` : null,
    along || null,
  ].filter((t): t is string => !!t)
  return (
    <section ref={ref} className="rw-panel" aria-label={retainingTitle(isNew, pieces)}>
      <header className="rw-head">
        <p>
          {picking
            ? forTouch('Click the plan on the side the earth is on.')
            : isNew
              ? `${pieces > 1 ? 'Drawn end to end: the answers here go to every piece. ' : ''}It’s on the plan with the side and height the ground gives. Check which side the earth is on and how high it is.`
              : `${len.toFixed(1)} m long${split && beside.near ? ` · beside the ${levelLabel(levelById(plan, wl)?.name ?? 'house')}` : ''}.`}
        </p>
        {!isNew && <WallsHere wall={w} plan={plan} />}
      </header>
      <RetainingSetNotes wall={w} plan={plan} survey={survey} />

      {inside && <p className="rw-note rw-warn-text rw-inside">{INSIDE_HOUSE_NOTE}</p>}

      <div className="rw-group rw-side">
        <div className="rw-side-head">
          <h3>Earth side</h3>
          {picking ? (
            <button type="button" className="rw-link" onClick={stopSidePick}>
              Stop picking
            </button>
          ) : (
            <span className="rw-side-ways">
              {found && (r.sideBy !== 'house' || (found.side !== null && found.side !== r.high)) && (
                <button
                  type="button"
                  className="rw-link"
                  title="Work out the earth side from the floor and the ground either side"
                  onClick={() => st.commit(p => workOutSide(p, w.id, survey.origin, terrain.grid))}
                >
                  Work it out
                </button>
              )}
              <button type="button" className="rw-link" onClick={() => startSidePick(w.id)}>
                Pick on the plan
              </button>
            </span>
          )}
        </div>
        <div className="rw-seg rw-seg-full" role="radiogroup" aria-label="Which side is the earth on?">
          {sides.map(s => (
            <button key={s} type="button" role="radio" aria-checked={r.high === s} className={r.high === s ? 'on' : ''} onClick={() => chooseSide(s)}>
              {s === uphill && (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6.5 14.5 5.5-5.5 5.5 5.5" />
                </svg>
              )}
              {sideName(s)}
            </button>
          ))}
        </div>
        {foundNote && <p className="rw-note rw-side-from">{foundNote}</p>}
        {splitNote && <p className="rw-note rw-warn-text rw-side-split">{splitNote}</p>}
        {/* Asked only where it matters: the wall's levels follow a pad, and there's more than one part of the house it could be. */}
        {besides.length > 1 && beside.follows && (
          <div className="rw-beside">
            <Select
              label="Beside"
              value={besides.includes(wl) ? wl : besides[0]}
              options={besides.map(id => ({ id, label: levelById(plan, id)?.name ?? id }))}
              onChange={id => set({ ...r, pad: id === w.level ? undefined : id })}
            />
            <p className="rw-note">The part of the house this wall is next to: “the pad” here means the {padName}, {rlText(pad)}.</p>
          </div>
        )}
        {wrongWay && <p className="rw-note rw-warn-text">The earth side is still lower than the low side. Say how high the earth behind it is, and that side is filled up.</p>}
        {filledTo !== null && <p className="rw-note">The downhill side is filled up to {rlText(filledTo)} behind the wall.</p>}
      </div>

      {/* Only for a wall within reach of the house, or one a house wall already stands on: not for a wall out in the yard (GROUND-10). */}
      {!inside && offersHouseOnTop(plan, w) && <HouseOnTop wall={w} plan={plan} />}

      {!inside && (
        <div className="rw-group">
          <Row label={SIDE_WORDS.question} hint={note ? <NoteWithHeight note={note} use={padHeight} onUse={askHeight} /> : undefined} warn={!!note}>
            <NumberBox
              label={SIDE_WORDS.question}
              value={height}
              decimals={2}
              unit="m"
              min={0.05}
              max={10}
              onCommit={h => {
                if (h === undefined) return
                askHeight(h)
              }}
              // While the box has focus, the ground the wall changes is lit on the plan.
              onFocus={() => change && showChanged({ cells: change.cells, cell: change.cell })}
              onBlur={() => showChanged(null)}
            />
          </Row>
          {change && <p className="rw-note rw-change">{wallChangeText(change, n => money(Math.round(n / 100) * 100))}</p>}
          {houseSide && gapNow !== null && (
            <Row label="Gap to the house">
            <NumberBox label="Gap between the wall and the house" value={gapNow} decimals={2} unit="m" min={0} max={8} onCommit={g => g !== undefined && setGap(g)} />
            </Row>
          )}
        </div>
      )}

      {/* The drawing folds away too (the owner's choice, 22 Dec 2026), and starts closed. Opening the exact
          levels opens it with them: their numbers are the tags on it. */}
      <details className="rw-more rw-drawing" open={drawing || details} onToggle={e => setDrawing((e.target as HTMLDetailsElement).open)}>
        <summary>Section through the wall</summary>
        <SectionDrawing section={section} highLabel={sideLabel(r.high)} lowLabel={sideLabel(low)} tags={details} />
      </details>

      <div className="rw-sum">
        <p className="rw-sentence">{holdsBackSentence(height, exposed)}</p>
        {tall && (
          <span className="rw-warnchip" title={engineerNote(height)} tabIndex={0}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 4.2 21 19.5H3z" />
              <path d="M12 10v4.2M12 16.8v.3" />
            </svg>
            Engineer needed over {ENGINEER_TEXT}
          </span>
        )}
      </div>

      <details className="rw-more" open={details} onToggle={e => setDetails((e.target as HTMLDetailsElement).open)}>
        <summary>{notes.length ? 'Notes, exact levels and wall details' : SIDE_WORDS.details}</summary>
        {/* The explanations, folded away with the details (the owner's choice, 21 Dec 2026): one fold fewer, so the
            card shows its answers without scrolling. */}
        {notes.map(t => (
          <p key={t} className="rw-note">
            {t}
          </p>
        ))}
        <p className="rw-note">The numbers match the tags on the section. Leave a box empty to keep the natural ground.</p>
        <Row
          n={1}
          label={SIDE_WORDS.top}
          hint={
            r.top === undefined
              ? `Now ${prof.top[1] - prof.top[0] < 0.01 ? rlText(prof.top[1]) : `RL ${prof.top[0].toFixed(2)}–${prof.top[1].toFixed(2)}`}, ${Math.round(RETAINING_FREEBOARD * 1000)} mm above the earth`
              : r.top < highGround - 0.005
                ? `Below the earth behind it (${rlText(highGround)}), so it stands at the earth there: a wall can’t hold back earth above its top`
                : undefined
          }
          warn={r.top !== undefined && r.top < highGround - 0.005}
        >
          <LevelBox
            label="Top of wall RL"
            value={r.top}
            placeholder="follows ground"
            // Never below the earth it holds back (TI-08): a lower top is raised to it.
            onCommit={v => setExact({ ...r, top: v === undefined ? undefined : Math.max(v, Math.round(highGround * 1000) / 1000) })}
          />
        </Row>
        <Row
          n={2}
          label={SIDE_WORDS.earth}
          hint={
            <>
              {depth(r.high)}
              {faces(r.high) && r.highLevel !== 'pad' && (
                <>
                  {' · '}
                  <button type="button" className="rw-link" onClick={() => setLevel(r.high, 'pad')}>
                    to the {padName}
                  </button>
                </>
              )}
              {benchField(r.high)}
            </>
          }
        >
          <LevelBox
            label="Ground behind the wall, finished RL"
            value={r.highLevel === undefined ? undefined : levelRL(r.highLevel)}
            placeholder="keep natural"
            onCommit={v => setLevel(r.high, v)}
          />
        </Row>
        <Row
          n={3}
          label={SIDE_WORDS.open}
          hint={
            <>
              {depth(low)}
              {r.lowLevel !== 'pad' && (
                <>
                  {' · '}
                  <button type="button" className="rw-link" onClick={() => setLevel(low, 'pad')}>
                    cut to the {padName} ({rlText(pad)})
                  </button>
                </>
              )}
              {benchField(low)}
            </>
          }
        >
          <LevelBox
            label="Ground in front of the wall, finished RL"
            value={r.lowLevel === undefined ? undefined : levelRL(r.lowLevel)}
            placeholder="keep natural"
            onCommit={v => setLevel(low, v)}
          />
        </Row>
        {(r.highLevel !== undefined || r.lowLevel !== undefined) && (
          <div className="rw-slopes">
            <Select<'flag' | 'slope'>
              label="Open edges of the level ground"
              value={r.slopes ? 'slope' : 'flag'}
              options={[
                { id: 'flag', label: 'Flag them, dig nothing' },
                { id: 'slope', label: 'Slope back to the ground' },
              ]}
              onChange={v => set(withoutSlopes(r, v === 'slope'))}
            />
            <p className="rw-note">
              {r.slopes
                ? 'Past the ends and outer edge of the level ground, earth slopes (batters) back to the natural ground.'
                : 'The wall only holds its own step. Where the level ground meets the natural ground at another level, it’s flagged as an open edge and nothing past it is dug or filled.'}
            </p>
          </div>
        )}
        <p className="rw-note">
          {levelsSummary}. {r.top === undefined ? `Its top stands ${Math.round(RETAINING_FREEBOARD * 1000)} mm above the earth.` : `Its top is at ${rlText(r.top)}.`}
        </p>
        <dl className="rw-kv">
          <div>
            <dt>Length · face</dt>
            <dd>
              {len.toFixed(1)} m · {prof.faceArea.toFixed(1)} m²
            </dd>
          </div>
        </dl>
        <div className="rw-size">
          <Num label="Length" unit="mm" value={len} min={0.05} max={200} check={l => wallLengthProblem(plan, w.id, l)} onCommit={l => st.commit(p => setWallLength(p, w.id, l))} />
          <Num label="Thickness" unit="mm" value={w.thickness} min={0.05} max={1} onCommit={thickness => st.commit(p => updateWall(p, w.id, { thickness }))} />
          {/* The retaining wall's own types, as the tool's card offers them; never a house wall's kind (TI-07). */}
          <Select label="Type" value={w.thickness} options={retainingTypes(w.thickness)} onChange={thickness => st.commit(p => updateWall(p, w.id, { thickness }))} />
        </div>
      </details>

      <footer className="rw-foot">
        {isNew ? (
          <>
            <button type="button" className="rw-btn rw-pri" onClick={keepNewRetaining}>
              Done
            </button>
          </>
        ) : (
          <>
            <button type="button" className="rw-btn rw-pri" onClick={() => st.select(null)}>
              Done
            </button>
          </>
        )}
      </footer>
    </section>
  )
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const NO_RUN: string[] = []


/** A side's two-line label under the section. */
type SideText = { head: string; change: string }

/** Characters of those labels that fit across the section, with a gap between the two. */
const HEAD_CHARS = 60

function fitHeads(a: string, b: string): [string, string] {
  if (a.length + b.length <= HEAD_CHARS) return [a, b]
  const half = HEAD_CHARS / 2
  // The level at its end stays: only the name before it is cut.
  const cut = (t: string, n: number) => {
    if (t.length <= n) return t
    const end = /, RL [\d.]+$/.exec(t)?.[0] ?? ''
    return `${t.slice(0, n - 1 - end.length).trimEnd()}…${end}`
  }
  return [cut(a, Math.max(half, HEAD_CHARS - b.length)), cut(b, Math.max(half, HEAD_CHARS - a.length))]
}

/** Why the wall isn't the height asked for and, where the house pad is why, the height it comes to as a button. */
function NoteWithHeight({ note, use, onUse }: { note: string; use: number | null; onUse: (h: number) => void }) {
  if (use === null) return note
  return (
    <>
      {note}{' '}
      <button type="button" className="rw-link" onClick={() => onUse(use)}>
        Use {use.toFixed(2)} m
      </button>
    </>
  )
}

function Row({ n, label, hint, warn, children }: { n?: number; label: string; hint?: ReactNode; warn?: boolean; children: ReactNode }) {
  return (
    <div className={`rw-row${n ? '' : ' rw-row-plain'}`}>
      {n && <span className="rw-tag">{n}</span>}
      <span className="rw-row-label">{label}</span>
      {children}
      {hint && <span className={`rw-hint${warn ? ' rw-warn-text' : ''}`}>{hint}</span>}
    </div>
  )
}

/**
 * The ground across the wall at its tallest point: natural (dashed where it changes), finished,
 * the cut and fill between them, the wall, and the house slab where the section passes under it.
 * The earth side is on the left, the low side on the right. With `tags`, numbers 1 to 3 match the
 * exact level fields.
 */
function SectionDrawing({ section: c, highLabel, lowLabel, tags }: { section: RetainingSection; highLabel: SideText; lowLabel: SideText; tags: boolean }) {
  const W = 400
  const H = 188
  // The two sides' lines share the width: a long level name on one is cut with … before it runs into the other.
  const heads = fitHeads(highLabel.head, lowLabel.head)
  const base = H - 34
  const top = 26
  const reach = c.xs[c.xs.length - 1]
  const sx = (W / 2 - 2) / reach
  const shown = (i: number) => c.xs[i] >= -reach && c.xs[i] <= reach
  const zs = [...c.natural, ...c.finished, c.top, ...(c.house.length ? [c.pad, c.floor] : [])]
  const zMin = Math.min(...zs) - 0.35
  const zMax = Math.max(...zs) + 0.25
  const sy = Math.min((base - top) / Math.max(zMax - zMin, 0.1), sx * 3)
  const mid = (base - top) / 2 + top
  const zc = (zMin + zMax) / 2
  const X = (x: number) => W / 2 - x * sx
  const Y = (z: number) => mid - (z - zc) * sy
  const sideIdx = (hi: boolean) => c.xs.map((_, i) => i).filter(i => shown(i) && (hi ? c.xs[i] >= c.half : c.xs[i] <= -c.half))
  const pts = (idx: number[], f: (i: number) => number) => idx.map(i => `${X(c.xs[i]).toFixed(1)} ${Y(f(i)).toFixed(1)}`)
  const band = (idx: number[], upper: (i: number) => number, lower: (i: number) => number) =>
    idx.length ? `M${[...pts(idx, upper), ...pts([...idx].reverse(), lower)].join('L')}Z` : ''
  const line = (idx: number[], f: (i: number) => number) => (idx.length ? `M${pts(idx, f).join('L')}` : '')
  const earth = (idx: number[]) =>
    idx.length ? `M${pts(idx, i => c.finished[i]).join('L')}L${X(c.xs[idx[idx.length - 1]]).toFixed(1)} ${base}L${X(c.xs[idx[0]]).toFixed(1)} ${base}Z` : ''
  const hi = sideIdx(true)
  const lo = sideIdx(false)
  const parts = [hi, lo]
  const nat = (i: number) => c.natural[i]
  const fin = (i: number) => c.finished[i]
  const wx0 = X(c.half)
  const wx1 = X(-c.half)
  const ww = Math.max(wx1 - wx0, 7)
  const wTop = Y(c.top)
  // Where the tags sit: on each side's finished ground, clear of the wall.
  const at = (x: number) => {
    let best = 0
    for (let i = 0; i < c.xs.length; i++) if (Math.abs(c.xs[i] - x) < Math.abs(c.xs[best] - x)) best = i
    return { x: X(c.xs[best]), y: Y(c.finished[best]) }
  }
  const t2 = at(Math.min(reach * 0.45, c.half + 1.6))
  const t3 = at(-Math.min(reach * 0.45, c.half + 1.6))
  const tag = (x: number, y: number, n: number) => (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} className="rw-sec-tag">
      <circle r={8.5} />
      <text y={0.5} textAnchor="middle" dominantBaseline="central">
        {n}
      </text>
    </g>
  )
  // An arrow on the earth side pushing at the wall.
  const ay = Math.min(Math.max(Y(c.top) + 18, top + 8), base - 12)
  return (
    <figure className="rw-section">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Section through the wall at its tallest point. Earth side, on the left: ${highLabel.head}, ${highLabel.change}. Low side, on the right: ${lowLabel.head}, ${lowLabel.change}.`}
      >
        {parts.map((idx, k) => (
          <g key={k}>
            <path className="rw-sec-earth" d={earth(idx)} />
            <path className="rw-sec-cut" d={band(idx, i => Math.max(nat(i), fin(i)), fin)} />
            <path className="rw-sec-fill" d={band(idx, fin, i => Math.min(nat(i), fin(i)))} />
            <path className="rw-sec-natural" d={line(idx, nat)} />
            <path className="rw-sec-finished" d={line(idx, fin)} />
          </g>
        ))}
        {c.house
          .filter(([a, b]) => b > -reach && a < reach)
          .map(([a, b], i) => {
            const x0 = X(Math.min(b, reach))
            const x1 = X(Math.max(a, -reach))
            return <rect key={i} className="rw-sec-slab" x={Math.min(x0, x1)} y={Y(c.floor)} width={Math.abs(x1 - x0)} height={Math.max(Y(c.pad) - Y(c.floor), 3)} />
          })}
        <rect className="rw-sec-wall" x={(wx0 + wx1) / 2 - ww / 2} y={wTop} width={ww} height={base - wTop} />
        <path className="rw-sec-push" d={`M${(wx0 - 40).toFixed(1)} ${ay.toFixed(1)}H${(wx0 - 8).toFixed(1)}m-6 -5l6 5l-6 5`} />
        <text className="rw-sec-side" x={6} y={16}>
          Earth side
        </text>
        <text className="rw-sec-side" x={W - 6} y={16} textAnchor="end">
          Low side
        </text>
        {tags && (
          <>
            {tag((wx0 + wx1) / 2, Math.max(wTop - 10, 10), 1)}
            {tag(t2.x, t2.y - 11, 2)}
            {tag(t3.x, t3.y - 11, 3)}
          </>
        )}
        <text className="rw-sec-label" x={6} y={H - 20}>
          {heads[0]}
        </text>
        <text className="rw-sec-label" x={6} y={H - 6}>
          {highLabel.change}
        </text>
        <text className="rw-sec-label" x={W - 6} y={H - 20} textAnchor="end">
          {heads[1]}
        </text>
        <text className="rw-sec-label" x={W - 6} y={H - 6} textAnchor="end">
          {lowLabel.change}
        </text>
      </svg>
    </figure>
  )
}

/** A wall's Retain with its open edges sloped, or flagged (the default, so the field goes). */
function withoutSlopes(r: Retain, slopes: boolean): Retain {
  const { slopes: _, ...rest } = r
  return slopes ? { ...rest, slopes: true } : rest
}
