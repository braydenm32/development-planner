// Share's sections: the 3D print settings and parts, the PDF plans, and sending the project
// file. Share › Plans, Send and comments, and 3D print render them (src/shell/tabs).

import { SendToSlicerButton, SlicerPicker } from '../desktop/DesktopPanel'
import { Fragment, useMemo, useState, type ReactNode } from 'react'
import type { SavedProject } from '../lib/storage'
import type { Plan } from '../plan/model'
import { fitsBed, leastWidth, thinnest, type PrintInput, type PrintSettings } from '../print/build'
import { aroundHouseVolume, LITRE, partGroups, plasticOf, scaleThatFits, scaleUnder, type PartGroup } from '../print/fit'
import { pointAtParts, usePrintHover } from '../print/hover'
import { stripFor } from '../da/titleBlock'
import { planPages } from '../share/pages'
import { autoFloorScale, FLOOR_SCALES, floorScaleCutOff, floorScaleOf, sheetFrame, type FloorScale, type Paper } from '../share/plans'
import { projectsNow } from '../projects/session'
import { said, showToast } from '../safety/store'
import { keepStripSection } from '../sectionStrip/keep'
import { sectionName } from '../sections/lines'
import { usePlan } from '../plan/store'
import { Num, Select } from './fields'
import { printReady, save3mf, savePlansPdf, saveProjectFile, saveStls, toastDownloaded, type DownloadProps, type PdfInput, type PrintState } from './printFiles'
import { andList } from '../shell/format'

export type { PrintState }

const SCALES = [50, 75, 100, 150, 200, 250].map(s => ({ id: s, label: `1:${s}` }))
const PAPERS: { id: Paper; label: string }[] = [
  { id: 'A3', label: 'A3 landscape' },
  { id: 'A4', label: 'A4 landscape' },
]

/** Part sizes, all to 0.1 mm so the three in a line read alike. */
const size = (v: number) => v.toFixed(1)

type SetPrint = (patch: Partial<PrintSettings>) => void

const TERRAIN_CHOICES: { id: PrintSettings['terrain']; label: string }[] = [
  { id: 'block', label: 'Whole block' },
  { id: 'house', label: 'Around the house' },
]

export function PrintSettingsFields({ settings, onChange: set }: { settings: PrintSettings; onChange: SetPrint }) {
  return (
    <div className="tool-options">
      <Select label="Scale" value={settings.scale} options={SCALES} onChange={scale => set({ scale })} />
      <div className="print-crop">
        <span className="print-crop-label">Terrain</span>
        <div className="segmented" role="group" aria-label="How much terrain">
          {TERRAIN_CHOICES.map(c => (
            <button key={c.id} className={settings.terrain === c.id ? 'on' : ''} aria-pressed={settings.terrain === c.id} onClick={() => set({ terrain: c.id })}>
              {c.label}
            </button>
          ))}
        </div>
      </div>
      {settings.terrain === 'house' && (
        <Num label="Ground around the house" unit="m" decimals={1} min={1} max={50} value={settings.margin} onCommit={margin => set({ margin })} />
      )}
      <Num label="Printer bed width" unit="mm" decimals={0} min={50} max={2000} value={settings.bedX} onCommit={bedX => set({ bedX })} />
      <Num label="Printer bed depth" unit="mm" decimals={0} min={50} max={2000} value={settings.bedY} onCommit={bedY => set({ bedY })} />
      <label className="check">
        <input type="checkbox" checked={settings.tiles} onChange={e => set({ tiles: e.target.checked })} />
        Cut anything bigger than the bed into pieces that fit
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.hollow} onChange={e => set({ hollow: e.target.checked })} />
        Hollow the terrain underneath, to save plastic
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.furniture} onChange={e => set({ furniture: e.target.checked })} />
        Include furniture
      </label>
      <label className="check">
        <input type="checkbox" checked={!!settings.siteFeatures} onChange={e => set({ siteFeatures: e.target.checked })} />
        Include trees, sheds and fences from Existing features
      </label>
    </div>
  )
}

export function FineTuningFields({ settings, onChange: set }: { settings: PrintSettings; onChange: SetPrint }) {
  return (
    <>
      <div className="tool-options">
        <Num label="Printer line width (nozzle)" unit="mm" decimals={2} min={0.1} max={1.2} value={settings.line} onCommit={line => set({ line, minFeature: Math.max(settings.minFeature, 2 * line) })} />
        <Num label="Thinnest wall or post" unit="mm" decimals={2} min={leastWidth(settings)} max={5} value={thinnest(settings)} onCommit={minFeature => set({ minFeature })} />
        <Num label="Gap between parts" unit="mm" decimals={2} min={0} max={1} value={settings.clearance} onCommit={clearance => set({ clearance })} />
        <Num label="Key depth" unit="mm" decimals={2} min={0} max={5} value={settings.key} onCommit={key => set({ key })} />
        <Num label="Base under the lowest ground" unit="mm" decimals={1} min={1} max={20} value={settings.base} onCommit={base => set({ base })} />
      </div>
      <p className="muted small">
        Nothing is printed narrower than two lines of plastic side by side ({leastWidth(settings)} mm): thin walls, posts, tree trunks and the
        strips between windows are thickened, and the notes under the parts say what was. Raise the gap if parts are too tight to
        fit together.
      </p>
    </>
  )
}

/** A part's box, to 0.1 mm: "120.0 × 80.0 × 12.5 mm". */
const box = (b: readonly number[]) => `${b.map(size).join(' × ')} mm`

/**
 * The print parts, a row for each part with its pieces under it when it was cut ("Terrain · 4
 * tiles"); pointing at a row lights the part up in the preview. Then the plastic, with a warning
 * and a smaller scale above a litre, the largest scale that prints the terrain in one piece, and
 * what doesn't fit.
 */
export function PrintParts({ print, settings, input }: { print: PrintState; settings: PrintSettings; input?: Pick<PrintInput, 'plan' | 'survey' | 'ground'> }) {
  const model = print.model
  const groups = useMemo(() => (model ? partGroups(model) : []), [model])
  const hot = usePrintHover(s => s.ids)
  const [open, setOpen] = useState<string | null>(null)
  if (print.error) return <p className="error">{print.error}</p>
  if (!model) return <p className="muted small">Building the parts…</p>
  const total = plasticOf(model)
  const tooBig = groups.filter(g => !fitsBed(g.biggest[0], g.biggest[1], settings))
  const whole = model.terrainSize ? scaleThatFits(model.terrainSize, settings.scale, settings) : null
  const under = scaleUnder(total, settings.scale)
  // What the smaller terrain would really take, so the hint never promises a litre it can't keep.
  const around = total > LITRE && settings.terrain === 'block' && input ? aroundHouseVolume(model, input, settings) : null
  const point = (g: PartGroup | null) => pointAtParts(g ? g.ids : [])
  return (
    <>
      <h3>
        Parts{print.busy && <span className="muted"> · updating…</span>}
      </h3>
      <p className="muted small">Sizes are each part’s bounding box: width × depth × height.</p>
      <ul className="parts" onMouseLeave={() => point(null)}>
        {groups.map(g => {
          const cut = g.pieces.length > 0
          const lit = hot.length > 0 && g.ids.every(id => hot.includes(id))
          const row = (
            <>
              <span className={`swatch kind-${g.kind}`} aria-hidden="true" />
              <span className="part-name">
                {g.name}
                {cut && <span className="muted"> · {g.pieces.length} {g.kind === 'terrain' ? 'tiles' : 'pieces'}</span>}
              </span>
              <span className="muted part-size">
                {box(g.size)}
                {cut && <span className="part-each">each up to {size(g.biggest[0])} × {size(g.biggest[1])} mm</span>}
              </span>
            </>
          )
          return (
            <li
              key={g.id}
              className={[tooBig.includes(g) ? 'too-big' : '', lit ? 'hot' : '', cut ? 'part-group' : ''].filter(Boolean).join(' ')}
              onMouseEnter={() => point(g)}
            >
              {cut ? (
                <button aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)} onFocus={() => point(g)} onBlur={() => point(null)}>
                  {row}
                </button>
              ) : (
                row
              )}
              {cut && open === g.id && (
                <ul className="part-pieces">
                  {g.pieces.map(x => (
                    <li key={x.id} onMouseEnter={() => pointAtParts([x.id])} onMouseLeave={() => point(g)}>
                      {x.name}: {box(x.size)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      <p className="muted small">About {Math.round(total).toLocaleString('en-AU')} cm³ of plastic if printed solid; far less at normal infill.</p>
      {total > LITRE && (
        <p className="notice small">
          That’s over a litre of plastic.{' '}
          {under ? `At 1:${under} it comes under a litre.` : 'Even the smallest scale takes more than that.'}
          {!settings.hollow ? ' Hollowing the terrain underneath saves a lot.' : ''}
          {around !== null && around < total - 1
            ? ` Printing only the ground around the house, out to ${Number(settings.margin.toFixed(1))} m, would take about ${Math.round(around).toLocaleString('en-AU')} cm³, ${around > LITRE ? 'still over a litre' : 'under a litre'}.`
            : ''}
        </p>
      )}
      {model.terrainSize && (
        <p className="muted small print-hint">
          {whole === settings.scale
            ? 'The terrain prints in one piece at this scale.'
            : whole
              ? `The largest scale that prints the terrain in one piece on this bed is 1:${whole}.`
              : `The terrain doesn’t fit this bed in one piece at any scale offered${settings.tiles ? ', so it is cut into tiles' : ''}.`}
        </p>
      )}
      {tooBig.length > 0 && (
        <p className="notice small">
          {tooBig.map(x => x.name).join(', ')} {tooBig.length > 1 ? "don't" : "doesn't"} fit a {settings.bedX} × {settings.bedY} mm bed.
          Try a smaller scale{settings.tiles ? '' : ' or cut big parts into pieces'}.
        </p>
      )}
      {model.printable.thin.length === 0 && (
        <p className="muted small print-checked">
          Checked: every part is at least {model.printable.least} mm across everywhere (two {model.printable.least / 2} mm lines of plastic), so nothing is too thin to print.
        </p>
      )}
      {model.notes.length > 0 && (
        <ul className="print-notes">
          {model.notes.map(n => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </>
  )
}

/** Download 3MF and STL, pinned at the foot of the panel so a long parts list never hides them. */
export function PrintDownloads(p: DownloadProps) {
  return (
    <div className="print-foot">
      <SlicerPicker />
      <SendToSlicerButton {...p} />
      <Download3mfButton {...p} />
      <DownloadStlsButton {...p} />
      <p className="muted">A 3MF file opens in most slicers (the program that readies a model for a 3D printer) with every part named and set out side by side. The STLs, an older kind of file, come as a ZIP, one file per part.</p>
    </div>
  )
}

function Download3mfButton(p: DownloadProps) {
  return (
    <button className="secondary" disabled={!printReady(p.print)} onClick={() => save3mf(p)}>
      Download 3MF
    </button>
  )
}

function DownloadStlsButton(p: DownloadProps) {
  return (
    <button className="secondary" disabled={!printReady(p.print)} onClick={() => saveStls(p)}>
      Download STLs
    </button>
  )
}

export function PrintInstructions() {
  return (
    <>
      <p className="muted small explain">
        A slicer is the program that readies a model for a 3D printer. The 3MF file opens in most of them (Bambu Studio, PrusaSlicer, Cura) with every part named, coloured and set out side by side: use your
        slicer’s Arrange to fit them to your bed. The STL download is a ZIP with one file per part, and a note of the scale.
      </p>
      <p className="muted small explain">
        Print each part the way up it sits, flat side down; nothing needs supports. The lowest floor drops into a shallow pocket in the
        terrain, walls stand a little proud of their floor and drop into slots under the floor or roof above, so you can lift each one
        off to look inside.
      </p>
    </>
  )
}

export function PaperSelect({ paper, onPaper }: { paper: Paper; onPaper: (p: Paper) => void }) {
  return <Select label="Paper" value={paper} options={PAPERS} onChange={onPaper} />
}

export function PdfFurnitureToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} />
      Furniture on the floor plans
    </label>
  )
}


/** The sketch layer on the PDF floor plans: off unless ticked, since it's a drawing aid, not part of the design. */
export function PdfSketchToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} />
      Show sketch lines (and kept measurements) on the floor plans
    </label>
  )
}

/** What the plan set holds, behind "What's in it". */
export function PlansContents({ children }: { children?: ReactNode }) {
  return (
    <details className="sh-whats">
      <summary>{children ? 'What’s in it, and pages to leave out' : 'What’s in it'}</summary>
      <p className="muted small explain">
        A site plan with boundary distances, key numbers and the site features (with a key, and what to check with council), a floor plan for each level with
        wall lengths, a roof plan, the sections and elevations, and a shadow diagram for 21 June at 9 am, 12 pm and 3 pm, all to a printed scale. The plans
        have a north arrow that follows the view.
      </p>
      {children}
    </details>
  )
}

const scaleLabel = (s: FloorScale) => (s === 'auto' ? 'Auto' : `1:${s}`)

type FloorScaleInput = Pick<PdfInput, 'plan' | 'up' | 'paper' | 'pdfFurniture' | 'floorScale'> & {
  /** For the DA pack, whose taller title block leaves the drawings less room than the plan set's. */
  daPack?: boolean
}

/** The scale Auto prints at, and the sheets the picked scale would really cut off. */
function useFloorScaleFit(p: FloorScaleInput) {
  const picked = p.floorScale ?? 'auto'
  const area = useMemo(() => sheetFrame(p.paper, p.daPack ? stripFor(p.paper) : undefined).area, [p.paper, p.daPack])
  const auto = useMemo(() => autoFloorScale(p.plan, p.up, area, p.pdfFurniture), [p.plan, p.up, area, p.pdfFurniture])
  const cut = useMemo(
    () => (picked === 'auto' || picked >= auto ? [] : floorScaleCutOff(p.plan, p.up, area, picked, p.pdfFurniture)),
    [picked, auto, p.plan, p.up, area, p.pdfFurniture],
  )
  return { picked, auto, cut }
}

/** "the Main level plan", "the Ground floor and Upper floor plans and the roof plan". */
function cutOffSheets(names: string[]): string {
  const floors = names.filter(n => n !== 'roof')
  const parts = []
  if (floors.length) parts.push(`the ${andList(floors)} plan${floors.length === 1 ? '' : 's'}`)
  if (names.includes('roof')) parts.push('the roof plan')
  return parts.join(' and ')
}

/**
 * Under the plan set's buttons: a picked scale that would cut a plan off says which, and what Auto
 * prints at. It sits below Download, so the button doesn't move when it shows.
 */
function FloorScaleNote(p: FloorScaleInput) {
  const { picked, auto, cut } = useFloorScaleFit(p)
  if (picked === 'auto' || !cut.length) return null
  return (
    <p className="muted small pdf-scale-note">
      At 1:{picked} {cutOffSheets(cut)} won’t fit on the {p.paper} sheet and will be cut off at the edges. Auto prints them at 1:{auto}.
    </p>
  )
}

/**
 * The scale of the floor and roof plans: Auto fits them all at one scale; a picked scale prints
 * that, and says when it won't fit (`note`: the note shows here; the plan set puts it under its button).
 */
export function FloorScaleSelect(p: FloorScaleInput & { onFloorScale: (s: FloorScale) => void; note?: boolean }) {
  const { picked, auto } = useFloorScaleFit(p)
  return (
    <>
      <label className="pdf-paper">
        <span>Floor plan scale</span>
        <select value={String(picked)} onChange={e => p.onFloorScale(floorScaleOf(Number(e.target.value)))}>
          {FLOOR_SCALES.map(s => (
            <option key={s} value={String(s)}>
              {s === 'auto' ? `Auto (1:${auto})` : scaleLabel(s)}
            </option>
          ))}
        </select>
      </label>
      {p.note !== false && <FloorScaleNote {...p} />}
    </>
  )
}

/** The line that leads the plan set, on a computer and on a phone alike (PH-23). */
export function PlansCaveat() {
  return (
    <p className="sh-lede">
      <b>Concept plans, not for building or lodging.</b> A set to scale for your builder, designer or a first talk with council.
    </p>
  )
}

/** The pages of the plan set, each with a switch to leave it out; `furniture` adds its own switches under them. */
export function PdfPages(p: Pick<PdfInput, 'plan' | 'survey' | 'terrain' | 'leaveOut'> & { onLeaveOut: (keys: string[]) => void; furniture: ReactNode }) {
  const leaveOut = p.leaveOut ?? []
  const pages = useMemo(() => planPages(p.plan), [p.plan])
  const tick = (key: string, on: boolean) => p.onLeaveOut(on ? leaveOut.filter(k => k !== key) : [...leaveOut, key])
  // The section under the plan (in Design and Earthworks) is a way of looking, not a section line:
  // one click keeps it as Section A–A, which the PDF then draws.
  const hasHouse = pages.some(x => x.key === 'elevation' && x.drawn)
  const useStripSection = () => {
    const line = keepStripSection(p.survey, p.terrain, projectsNow().opened?.id ?? null)
    if (!line) return
    const after = usePlan.getState().plan
    showToast({
      text: `${sectionName(line)} added where the section under the plan cuts. Move it in Design › Sections.`,
      undo: () => {
        if (usePlan.getState().plan === after) usePlan.getState().undo()
      },
    })
  }
  return (
    <fieldset className="pdf-pages">
      <legend>Pages</legend>
      {pages.map(x => (
        <Fragment key={x.key}>
          <label className={`check${x.drawn ? '' : ' undrawn'}`}>
            <input type="checkbox" checked={x.drawn && !leaveOut.includes(x.key)} disabled={!x.drawn} onChange={e => tick(x.key, e.target.checked)} />
            <span>
              {x.label}
              {!x.drawn && <span className="muted"> {x.key === 'section' ? '(no section line yet)' : '(not drawn yet)'}</span>}
            </span>
          </label>
          {x.key === 'section' && !x.drawn && hasHouse && (
            <button className="link small pdf-page-do" onClick={useStripSection} title="Keeps the live section under the plan in Design as Section A–A, so it prints">
              Keep this section
            </button>
          )}
        </Fragment>
      ))}
      {p.furniture}
    </fieldset>
  )
}

/**
 * Share › Plans: the caveat first, the pages as ticks (a page with nothing drawn says so and
 * can't be ticked), then Paper and the floor plan scale beside Download PDF, and what the set
 * holds behind a fold.
 */
export function PdfPlans(p: PdfInput & { onLeaveOut: (keys: string[]) => void; onPaper: (paper: Paper) => void; onFloorScale: (s: FloorScale) => void; furniture: ReactNode }) {
  const [pdfError, setPdfError] = useState<string | null>(null)
  const leaveOut = p.leaveOut ?? []
  const pages = useMemo(() => planPages(p.plan), [p.plan])
  const ticked = pages.filter(x => x.drawn && !leaveOut.includes(x.key)).length
  const downloadPdf = () => {
    setPdfError(null)
    try {
      toastDownloaded(savePlansPdf(p))
    } catch (err) {
      setPdfError((err as Error).message || 'The plans could not be drawn.')
    }
  }
  return (
    <>
      <PlansCaveat />
      <PdfPages plan={p.plan} survey={p.survey} terrain={p.terrain} leaveOut={p.leaveOut} onLeaveOut={p.onLeaveOut} furniture={p.furniture} />
      <div className="pdf-go">
        <label className="pdf-paper">
          <span>Paper</span>
          <select value={p.paper} onChange={e => p.onPaper(e.target.value === 'A4' ? 'A4' : 'A3')}>
            {PAPERS.map(x => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <FloorScaleSelect {...p} note={false} />
        <button className="secondary" onClick={downloadPdf} disabled={ticked === 0}>
          Download PDF
        </button>
        <FloorScaleNote {...p} />
      </div>
      {pdfError && <p className="error">{pdfError}</p>}
      <PlansContents />
    </>
  )
}


/** Download a project file to send, or open one. */
export function SendProject({ plan, project, download = true }: { plan: Plan; project: SavedProject; download?: boolean }) {
  return (
    <>
      <p className="sh-lede">
        <b>Only send it to people you’d show the survey to.</b> One file your builder or architect opens here to see exactly what you see. It’s also your backup of the whole project.
      </p>
      <details className="sh-whats">
        <summary>What’s in it</summary>
        <p className="muted small explain">
          The survey, the plan, the site features and your costs, and the site address, Lot and DP and Prepared by from Share › DA pack if you
          typed them. Drawings go in only where you ticked that under Existing features. Your print and view settings stay on this device. A
          project file you open becomes a new project; this one stays as it is under All projects.
        </p>
      </details>
      {download && (
        <div className="row">
          <button
            className="secondary"
            // Says so when the file can't be made, as the menu's Download project file does.
            onClick={() => void saveProjectFile(project, plan).catch(err => showToast({ text: said(err, 'The project file could not be written.'), error: true }))}
          >
            Download project file
          </button>
        </div>
      )}
      {/* One Open for every kind of file, in the project menu (SHARE-6). */}
      <p className="muted small">Got a file from someone? Open it with Open a file… in the project menu.</p>
    </>
  )
}
