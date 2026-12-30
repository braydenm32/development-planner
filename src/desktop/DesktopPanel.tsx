// What only the desktop app shows: where its files go (Share › Export), the slicer prints go to
// (Share › Print), the project files in the projects folder (All projects), and the copy of the
// open project it keeps in that folder as you work. Each renders nothing on the website.

import { useEffect, useMemo, useState } from 'react'
import type { DownloadProps } from '../components/printFiles'
import { Select } from '../components/fields'
import { findSlicers, isDesktop, listFiles, pickFile, pickFolder, type FolderFile, type Slicer } from './bridge'
import { openPathAsNew, sendToSlicer, show } from './files'
import { chooseProjectsFolder, keepCopyOf, setKeepCopy } from './keeper'
import { useProjectsState } from '../projects/session'
import { exportsDir, keptFor, projectsDir, setDesktop, useDesktop } from './settings'
import { checkAndTell } from './updates'
import { Icon } from '../nav/icons'

// What writes the files is fetched when one is first written (the app's frame doesn't carry it).
const printFiles = () => import('../components/printFiles')

function FolderRow({ label, dir, onPick }: { label: string; dir: string; onPick: () => void }) {
  return (
    <div className="dk-folder">
      <div className="dk-folder-text">
        <span className="dk-label">{label}</span>
        <code className="dk-path" title={dir}>
          {/* The box runs right to left to cut a long path at its start; the path itself doesn't. */}
          <bdi dir="ltr">{dir || '…'}</bdi>
        </code>
      </div>
      <div className="row">
        <button className="secondary" onClick={onPick}>
          Change…
        </button>
        <button className="secondary" disabled={!dir} onClick={() => void show(dir, true)}>
          Show
        </button>
      </div>
    </div>
  )
}

/** Where the desktop app saves: the projects folder and the exports folder. `folded`: a fold that starts closed, at the foot of Share › Export (SHARE-14). */
export function DesktopFolders({ folded = false }: { folded?: boolean }) {
  const s = useDesktop()
  if (!isDesktop()) return null
  const Box = folded ? 'details' : 'section'
  return (
    <Box className={`dk-panel${folded ? ' sh-whats' : ''}`} aria-label="Where files are saved">
      {folded ? <summary>Where files are saved</summary> : <h3>Where files are saved</h3>}
      <p className="muted small explain">The desktop app saves straight into these folders, with no save box: project files in the first, everything else here (PDFs, DXFs, 3D models, prints) in the second.</p>
      <FolderRow label="Projects folder" dir={s.projectsDir ?? ''} onPick={() => void chooseProjectsFolder()} />
      <FolderRow label="Exports folder" dir={s.exportsDir ?? ''} onPick={() => void pickFolder('exports', exportsDir()).then(d => d && setDesktop({ exportsDir: d }))} />
      <label className="check">
        <input type="checkbox" checked={s.keepCopy} onChange={e => void setKeepCopy(e.target.checked)} />
        Keep each project’s file in the projects folder up to date as I work
      </label>
      {s.info && (
        <div className="row dk-version">
          <p className="muted small">Contour &amp; Gable for {s.info.os === 'macos' ? 'Mac' : s.info.os === 'windows' ? 'Windows' : 'Linux'}, version {s.info.version}.</p>
          <CheckUpdatesButton />
        </div>
      )}
    </Box>
  )
}

/** Check for updates: a note at the bottom says this is the latest, or offers to install the new version in the app. */
export function CheckUpdatesButton({ menu, onRun }: { menu?: boolean; onRun?: () => void }) {
  const [busy, setBusy] = useState(false)
  if (!isDesktop()) return null
  const run = () => {
    onRun?.()
    setBusy(true)
    void checkAndTell().finally(() => setBusy(false))
  }
  if (menu)
    return (
      <button data-item="check-updates" className="menu-item" disabled={busy} onClick={run}>
        <Icon name="download" size={16} />
        <span>{busy ? 'Checking for updates…' : 'Check for updates'}</span>
      </button>
    )
  return (
    <button className="secondary" disabled={busy} onClick={run}>
      {busy ? 'Checking…' : 'Check for updates'}
    </button>
  )
}

/** Pick the slicer prints go to: one found on this computer, the computer's own app for 3MF, or any other app. */
export function SlicerPicker() {
  const s = useDesktop()
  const [found, setFound] = useState<Slicer[] | null>(null)
  useEffect(() => {
    if (isDesktop()) void findSlicers().then(setFound, () => setFound([]))
  }, [])
  if (!isDesktop()) return null
  const chosen = s.slicer
  const value = chosen === 'default' ? 'default' : chosen ? chosen.path : found?.[0]?.path ?? 'default'
  const options: Slicer[] = [...(found ?? [])]
  if (chosen && chosen !== 'default' && !options.some(o => o.path === chosen.path)) options.push(chosen)
  const other = async () => {
    const path = await pickFile('slicer')
    if (!path) return
    const name = (path.split(/[\\/]/).pop() ?? path).replace(/\.(app|exe|AppImage)$/i, '')
    setDesktop({ slicer: { name, path } })
  }
  return (
    <div className="dk-slicer">
      <Select
        label="Slicer"
        value={value}
        options={[...options.map(o => ({ id: o.path, label: o.name })), { id: 'default', label: 'My computer’s app for 3MF files' }, { id: 'other', label: 'Another app…' }]}
        onChange={v => {
          if (v === 'other') return void other()
          setDesktop({ slicer: v === 'default' ? 'default' : (options.find(o => o.path === v) ?? null) })
        }}
      />
      {found && found.length === 0 && !chosen && <p className="muted small">No slicer found in the usual places. Pick yours with Another app…, or prints open in your computer’s app for 3MF files.</p>}
    </div>
  )
}

/** Open in slicer: the 3MF saved into the exports folder and opened in the slicer, in one go. */
export function SendToSlicerButton(p: DownloadProps) {
  const slicer = useDesktop(s => s.slicer)
  const [busy, setBusy] = useState(false)
  if (!isDesktop()) return null
  // As printFiles' printReady has it.
  const ready = !!p.print.model && !p.print.busy && p.print.model.parts.length > 0
  const label = slicer && slicer !== 'default' ? `Open in ${slicer.name}` : 'Open in slicer'
  return (
    <button
      className="primary"
      disabled={!ready || busy}
      onClick={() => {
        setBusy(true)
        void printFiles()
          .then(m => m.print3mfFile(p))
          .then(f => f && sendToSlicer(f))
          .finally(() => setBusy(false))
      }}
    >
      {busy ? 'Sending…' : label}
    </button>
  )
}

const ago = (ms: number) => new Date(ms).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/**
 * The project files in the projects folder, newest first, each one opened as a new project with a
 * click (All projects). The files the app itself keeps for projects still in the app are left out:
 * those projects are on the cards above, and opening one's file would make a second copy of it.
 */
export function FolderProjects() {
  const dir = useDesktop(s => s.projectsDir)
  const [files, setFiles] = useState<FolderFile[] | null>(null)
  const keptFiles = useDesktop(s => s.keptFiles)
  const projects = useProjectsState(s => s.list)
  const ready = useProjectsState(s => s.ready)
  const kept = useMemo(() => keptFor(keptFiles, projects.map(p => p.id)), [keptFiles, projects])
  useEffect(() => {
    if (!isDesktop() || !dir) return
    let live = true
    const load = () => void listFiles(dir, '.project.json').then(f => live && setFiles(f), () => live && setFiles([]))
    load()
    // Files dropped into the folder (or saved by another window) show up when you come back.
    window.addEventListener('focus', load)
    return () => {
      live = false
      window.removeEventListener('focus', load)
    }
  }, [dir])
  // Until both are read, a project's own file would flash up in the list.
  if (!isDesktop() || !files || !ready) return null
  const others = files.filter(f => !kept.has(f.name.toLowerCase()))
  return (
    <section className="dk-folder-projects" aria-label="In your projects folder">
      <h2 className="dk-h">In your projects folder</h2>
      {others.length > 0 && (
        <ul>
          {others.map(f => (
            <li key={f.path}>
              <button className="ph-link" onClick={() => void openPathAsNew(f.path)}>
                {f.name.replace(/\.project\.json$/i, '')}
              </button>
              <span className="muted small"> · saved {ago(f.modified)}</span>
            </li>
          ))}
        </ul>
      )}
      <button className="ph-link small" onClick={() => void show(projectsDir(), true)}>
        Show the folder
      </button>
    </section>
  )
}

/** Keeps the open project's file in the projects folder up to date, a few seconds after each save to it (./keeper.ts). */
export function ProjectCopyKeeper({ projectId }: { projectId: string | null }) {
  const keep = useDesktop(s => s.keepCopy)
  // Another project opened is told by its id.
  useEffect(() => {
    if (!isDesktop() || !keep || !projectId) return
    return keepCopyOf(projectId)
  }, [keep, projectId])
  return null
}
