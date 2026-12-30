// Help › Speed: when the numbers follow the drawing (./mode.ts), and the speed readout
// (./readout.ts), which records every moment the page stopped answering and what it was doing.

import { useState } from 'react'
import { isDesktop } from '../desktop/bridge'
import { usePlan } from '../plan/store'
import { copyText } from '../safety/surveyor'
import { drawTestLines, runDrawTest, useDrawTest } from './drawTest'
import { CALC_MODES, setCalcMode, useCalcMode } from './mode'
import { clearReadout, setReadout, speedReport, stopText, STOP_MS, useSpeed } from './readout'

/** What the report says about the app and the plan: sizes only, no names. */
function reportFacts(): string[] {
  const plan = usePlan.getState().plan
  const mode = CALC_MODES.find(m => m.id === useCalcMode.getState().mode)!.label
  return [
    `App: ${isDesktop() ? 'desktop app' : 'in a browser'}, numbers: ${mode}, background workers: ${typeof Worker === 'undefined' ? 'no' : 'yes'}`,
    plan ? `Plan: ${plan.walls.length} walls, ${plan.rooms.length} rooms, ${plan.levels.length} levels, ${plan.roofs.length} roofs, ${plan.areas.length} areas` : 'Plan: none open',
    ...drawTestLines(useDrawTest.getState()),
  ]
}

export function SpeedSection() {
  const mode = useCalcMode(s => s.mode)
  const speed = useSpeed()
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const copy = async () => {
    const ok = await copyText(speedReport(reportFacts()))
    setCopied(ok ? 'yes' : 'no')
  }
  const test = useDrawTest()
  const [testCopied, setTestCopied] = useState<'yes' | 'no' | null>(null)
  const copyTest = async () => {
    const ok = await copyText(speedReport(reportFacts()))
    setTestCopied(ok ? 'yes' : 'no')
  }
  const recent = speed.stops.slice(-8).reverse()
  return (
    <div className="speed-section">
      <fieldset className="speed-modes">
        <legend>The numbers follow the drawing</legend>
        {CALC_MODES.map(m => (
          <label key={m.id} className="speed-choice">
            <input type="radio" name="calc-mode" checked={mode === m.id} onChange={() => setCalcMode(m.id)} />
            <span>
              <b>{m.label}</b>
              <span className="muted small">{m.means}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="muted small explain">The earthworks, the checks, the key numbers and the winter sun are worked out on spare processor cores either way. This sets when their answers are shown. Remembered on this device.</p>

      <label className="speed-choice speed-record">
        <input type="checkbox" checked={speed.on} onChange={e => setReadout(e.target.checked)} />
        <span>
          <b>Record where the app is slow</b>
          <span className="muted small">
            Notes every moment the page stops for more than {STOP_MS} ms, what you were doing, and what it was working out. Nothing is sent anywhere: copy the report and paste it where you ask for help.
          </span>
        </span>
      </label>
      {speed.on && (
        <div className="speed-readout" aria-live="polite">
          <p className="small">
            {speed.frames.toLocaleString()} frames drawn, {speed.stops.length === 0 ? 'no stops yet' : `${speed.stops.length} ${speed.stops.length === 1 ? 'stop' : 'stops'}`}. Draw as you usually do, then come back here.
          </p>
          {recent.length > 0 && (
            <ol className="speed-stops small">
              {recent.map(s => (
                <li key={s.at}>{stopText(s)}</li>
              ))}
            </ol>
          )}
          <div className="speed-actions">
            <button onClick={() => void copy()}>Copy report</button>
            <button className="link" onClick={clearReadout}>
              Clear
            </button>
            {copied === 'yes' && <span className="muted small">Copied.</span>}
            {copied === 'no' && <span className="muted small">Couldn’t copy. Select the lines above instead.</span>}
          </div>
        </div>
      )}

      <div className="speed-draw">
        <p>
          <b>Test how fast the plan draws</b>
          <span className="muted small">
            Moves a dot on the plan for about twenty seconds and times each frame, then again with the survey picture, the aerial photo, the ground tint and the other layers hidden one at a time, so the slow one can be named. Nothing in your plan
            changes. Leave the pointer still while it runs.
          </span>
        </p>
        <div className="speed-actions">
          <button className="secondary" onClick={() => void runDrawTest()} disabled={test.running}>
            {test.running ? 'Testing…' : test.rows.length ? 'Run it again' : 'Run the drawing test'}
          </button>
          {!test.running && test.rows.length > 0 && <button className="secondary" onClick={() => void copyTest()}>Copy report</button>}
          {testCopied === 'yes' && <span className="muted small">Copied.</span>}
          {testCopied === 'no' && <span className="muted small">Couldn’t copy. Select the lines below instead.</span>}
        </div>
        {test.problem && <p className="small">{test.problem}</p>}
        {test.running && (
          <p className="muted small" aria-live="polite">
            {test.step}
          </p>
        )}
        {test.rows.length > 0 && (
          <table className="speed-draw-rows small">
            <tbody>
              {test.rows.map((r, i) => (
                <tr key={i}>
                  <td className="num">{r.ms} ms</td>
                  <td>{r.label.trim()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
