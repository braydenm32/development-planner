// Share › Export, most asked for first (SHARE-11): the door and window schedule (on screen, and as
// a CSV for a spreadsheet), a DXF for a surveyor or engineer, the 3D model, and pictures of the plan
// and the 3D view. In the desktop app, where its files are saved, folded at the foot.

import { useRef, useState } from 'react'
import { toastDownloaded } from '../components/printFiles'
import { DesktopFolders } from '../desktop/DesktopPanel'
import { Waiting } from '../shell/tabs/Waiting'
import { useLoaded } from '../shell/useSite'
import { sortedLevels } from '../plan/model'
import { saveDxf, saveModel, savePicture, saveScheduleCsv, scheduleRows, type ModelFormat } from './files'
import { openingLayer, wallLayer } from './planDxf'
import { mm } from '../shell/format'

// .glb first, the one to pick for most programs; then SketchUp's, BIM's, and the plain ones.
const MODEL_BUTTONS: [ModelFormat, string][] = [
  ['glb', 'Download .glb'],
  ['dae', 'SketchUp (.dae)'],
  ['ifc', 'BIM (.ifc)'],
  ['obj', 'OBJ (.zip)'],
  ['stl', 'Plain mesh (.stl)'],
]

export function ExportTab() {
  const d = useLoaded()
  const [error, setError] = useState<string | null>(null)
  const note = useRef<HTMLParagraphElement>(null)
  const [dxfError, setDxfError] = useState<string | null>(null)
  const [model, setModel] = useState<{ ground: boolean; furniture: boolean; busy: ModelFormat | null; error: string | null }>({ ground: true, furniture: true, busy: null, error: null })
  if (!d) return <Waiting />
  const rows = scheduleRows(d.plan)
  // The floor only helps when there is more than one.
  const floors = d.plan.levels.length > 1
  // The layer names as this plan's file has them, so the list reads like the file.
  const lowest = sortedLevels(d.plan)[0]?.id
  const layers = lowest ? `${wallLayer(d.plan, lowest)}, ${openingLayer(d.plan, lowest)}` : 'WALLS-GROUND-FLOOR, OPENINGS-GROUND-FLOOR'
  const picture = async (which: 'plan' | '3d') => {
    setError(await savePicture(d.plan, which))
    // The note goes under the buttons, which can be the last thing in sight: brought up to be read.
    requestAnimationFrame(() => note.current?.scrollIntoView({ block: 'nearest' }))
  }
  const dxf = () => {
    setDxfError(null)
    try {
      // A plan that can't be drawn throws before anything is saved, and says so here.
      toastDownloaded(saveDxf({ plan: d.plan, survey: d.survey, terrain: d.terrain, earth: d.earth }))
    } catch (err) {
      setDxfError((err as Error).message || 'The DXF could not be written.')
    }
  }
  const saveTheModel = (format: ModelFormat) => {
    setModel(m => ({ ...m, busy: format, error: null }))
    saveModel({ plan: d.plan, survey: d.survey, terrain: d.terrain, earth: d.earth, format, ground: model.ground, furniture: model.furniture })
      .then(name => {
        toastDownloaded(name)
        setModel(m => ({ ...m, busy: null }))
      })
      .catch((err: Error) => setModel(m => ({ ...m, busy: null, error: err.message || 'The 3D model could not be made.' })))
  }
  return (
    <>
      <h3>Door and window schedule</h3>
      {rows.length === 0 ? (
        <p className="muted small">No doors or windows yet. Add some with the Door and Window tools and they list here.</p>
      ) : (
        <div className="schedule-wrap">
          {/* A caption, header scopes and the unit on each size, so a screen reader ties every figure to its column (AX-24). */}
          <table className="schedule">
            <caption>Door and window schedule: each door and window, where it is and its size in millimetres</caption>
            <thead>
              <tr>
                <th scope="col">Mark</th>
                <th scope="col">Type</th>
                <th scope="col">Where</th>
                <th scope="col">
                  <abbr title="Width by height">W × H</abbr> (mm)
                </th>
                <th scope="col">Sill (mm)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <th scope="row">{r.id}</th>
                  <td>{r.type}</td>
                  <td>
                    {r.room}
                    {floors && <span className="muted"> · {r.floor}</span>}
                  </td>
                  <td>
                    {mm(r.width)}{'\u00a0'}× {mm(r.height)}
                  </td>
                  <td>{mm(r.sill)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small explain">Sizes in millimetres; the sill is the height of the bottom above the floor.</p>
      <div className="row">
        <button className="secondary" disabled={rows.length === 0} onClick={() => saveScheduleCsv(d.plan)}>
          Download schedule (CSV)
        </button>
      </div>

      <h3>DXF for your surveyor or engineer</h3>
      <p className="muted small explain">On the survey’s own eastings and northings, so it lays straight over their file.</p>
      <details className="sh-whats">
        <summary>What’s in it</summary>
        <p className="muted small">
          The block boundary, the survey’s contours and the finished contours once the ground is cut or filled. Each level’s walls, doors and windows, and
          stairs, on layers named after the level ({layers}, …). Roofs, retaining walls with their top RLs, the driveway
          and other outdoor areas, section lines, your notes, and each floor level (FFL) and pad level as text. Saved as “your project-design.dxf”, so it can’t be
          mixed up with the survey file.
        </p>
      </details>
      <div className="row">
        <button className="secondary" onClick={dxf}>
          Download DXF
        </button>
      </div>
      {dxfError && <p className="error">{dxfError}</p>}

      <h3>3D model</h3>
      <p className="muted small explain">
        The house and the block as the 3D view shows them, in real metres, for other 3D programs. Which format your program reads is under What’s in it.
      </p>
      <details className="sh-whats">
        <summary>What’s in it</summary>
        <ul className="muted small model-formats">
          <li>
            <b>.glb</b>: Blender, Windows 3D Viewer, web 3D viewers and most renderers. One file with its colours.
          </li>
          <li>
            <b>.dae (COLLADA)</b>: SketchUp Pro (File › Import), 3ds Max, Cinema 4D. Keeps the colours.
          </li>
          <li>
            <b>.ifc (BIM)</b>: Revit, ArchiCAD, SketchUp Pro and free IFC viewers. Walls, slabs, roofs, doors and windows come in as their own kinds, on a storey per level.
          </li>
          <li>
            <b>OBJ</b>: the old standby nearly every 3D program reads, with its .mtl and textures in a ZIP.
          </li>
          <li>
            <b>.stl</b>: one plain mesh in millimetres, no colours. For SketchUp for Web (the free one) and anything else.
          </li>
        </ul>
        <p className="muted small explain">
          The ground and the block with your paths, outdoor steps, garden beds and fences, then each level in its own group: walls with their openings, floors and slabs, roofs, stairs, retaining walls, the
          driveway and outdoor areas, and furniture, each named (“Ground floor outside walls”) and in its own colour. In the .glb and OBJ, Y is up and north is −Z;
          in the .dae, .ifc and .stl, Z is up and north is +Y. The origin is the middle of the block at the bottom of the block’s base; the file notes its easting,
          northing and RL. Only the .glb and OBJ carry the finishes’ textures; the others carry their colours.
        </p>
      </details>
      <label className="check">
        <input type="checkbox" checked={model.ground} onChange={e => setModel(m => ({ ...m, ground: e.target.checked }))} />
        Include the ground and the block
      </label>
      <label className="check">
        <input type="checkbox" checked={model.furniture} onChange={e => setModel(m => ({ ...m, furniture: e.target.checked }))} />
        Include furniture
      </label>
      <div className="row">
        {MODEL_BUTTONS.map(([format, label]) => (
          <button key={format} className="secondary" disabled={!!model.busy} onClick={() => saveTheModel(format)}>
            {model.busy === format ? 'Making the model…' : label}
          </button>
        ))}
      </div>
      {model.error && <p className="error">{model.error}</p>}
      {/* The .stl here is the house at full size: a printer wants the scaled parts (SHARE-4). */}
      <p className="muted small">For a 3D printer use Share › 3D print.</p>


      <h3>Pictures</h3>
      <p className="muted small explain">A PNG of what the plan or the 3D view shows now. For 3D, open it from the top bar first.</p>
      <div className="row">
        <button className="secondary" onClick={() => void picture('plan')}>
          Plan picture (PNG)
        </button>
        <button className="secondary" onClick={() => void picture('3d')}>
          3D picture (PNG)
        </button>
      </div>
      {error && (
        <p ref={note} className="notice small" role="status">
          {error}
        </p>
      )}

      <DesktopFolders folded />
    </>
  )
}
