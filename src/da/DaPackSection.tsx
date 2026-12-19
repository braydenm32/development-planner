// Share › DA pack (PDF): the site details and revision for the title blocks, and the
// download. The pack goes to this device only, since it carries the site's address: no share
// sheet, no upload. The details are the project's own (./details.ts), never on a share link.

import { useState, type ReactNode } from 'react'
import { keepAndStay } from '../components/fieldKeys'
import { SteadyNote, TextField } from '../components/fields'
import { saveDaPack, toastDownloaded, type PdfInput } from '../components/printFiles'
import { useMap } from '../map/store'
import { tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'
import { setDaDetail, useDaDetails, type DaDetails } from './details'
import { daOf, setDaRevision } from './model'
import { packRoute } from './route'

/** A detail typed as it should read on the title block; it can be cleared to fall back to the map's. */
function DetailField({ id, label, hint, field }: { id: string; label: string; hint: string; field: keyof DaDetails }) {
  const value = useDaDetails(s => s.details[field])
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <label className="num da-detail" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        className="text"
        value={editing ?? value}
        placeholder={hint}
        maxLength={120}
        onFocus={() => setEditing(value)}
        onChange={e => setEditing(e.target.value)}
        onBlur={() => {
          if (editing !== null && editing.trim() !== value) setDaDetail(field, editing)
          setEditing(null)
        }}
        // Enter keeps it and stays in the box, so the next key typed is never a plan shortcut.
        onKeyDown={e => e.key === 'Enter' && keepAndStay(e.target as HTMLInputElement)}
      />
    </label>
  )
}

/** `settings`: the paper and floor plan scale, the same stored choice as Share › Plans (PDF) (SHARE-7), shown above Download. */
export function DaPackSection({ settings, ...p }: PdfInput & { settings?: ReactNode }) {
  const [error, setError] = useState<string | null>(null)
  const lot = useMap(s => s.place?.lot ?? null)
  const download = () => {
    setError(null)
    try {
      toastDownloaded(saveDaPack(p))
    } catch (err) {
      setError((err as Error).message || 'The DA pack could not be drawn.')
    }
  }
  // The address on the title blocks: the one typed below, or the map's.
  const typed = useDaDetails(s => s.details.address)
  const hasAddress = !!(typed.trim() || lot?.address)
  // Asked for once, as the section opens: typing the address turns the note into a thank-you in the
  // same room, so the fields under it never jump up mid-entry.
  const [askedAddress] = useState(!hasAddress)
  const toMap = () => {
    const r = useRouter.getState().route
    if (r.kind === 'app') navigate(tabRoute(r, 'site', 'map'))
  }
  const route = packRoute(p.plan)
  const toChecks = () => {
    const r = useRouter.getState().route
    if (r.kind === 'app') navigate(tabRoute(r, 'review', 'checks'))
  }
  return (
    <>
      <p className="sh-lede">
        <b>Not ready to lodge.</b> A concept pack to start a development application with a town planner or designer.
      </p>
      <details className="sh-whats">
        <summary>What’s in it</summary>
        <p className="muted small explain">
          A cover checklist of what a DA for a new house usually needs, the plans, elevations and sections, shadow diagrams, a cut and fill plan, the
          stormwater concept and a table of the planning controls, each sheet with a title block. Every page is in it: the pages ticked on Plans (PDF) are for the builder’s set only.
        </p>
      </details>
      {route.pick ? (
        <div className="sh-callout da-route" role="note">
          <p>{route.text}</p>
          <button className="secondary" onClick={toChecks}>
            Pick your council
          </button>
        </div>
      ) : (
        <p className="muted small da-route">{route.text}</p>
      )}
      {askedAddress && (
        <SteadyNote
          className="sh-callout"
          which={hasAddress ? 1 : 0}
          notes={[
            <div key="ask" role="note">
              <p>
                <b>No site address yet.</b> Type it below for the title blocks, or find the block by its street address on the map
                {lot ? '' : ' to add its Lot/DP too'}.
              </p>
              <button className="secondary" onClick={toMap}>
                Go to Site › Map
              </button>
            </div>,
            <p key="done">
              <b>Site address added.</b> It goes on the title blocks.
            </p>,
          ]}
        />
      )}
      <div className="tool-options">
        <DetailField id="da-address" field="address" label="Site address" hint={lot?.address ?? 'Street, suburb, postcode'} />
        <DetailField id="da-lot" field="lot" label="Lot and DP" hint={lot?.label ?? 'Lot 1 DP 123456'} />
        <DetailField id="da-by" field="preparedBy" label="Prepared by" hint="Your name or business" />
        <TextField label="Revision" value={daOf(p.plan).revision} onCommit={setDaRevision} />
      </div>
      <p className="muted small">
        {lot ? 'Left blank, the address and Lot/DP come from Site › Map. ' : ''}These go on the PDF’s title blocks. They’re kept with this project and in the project file you download as a backup; share links never carry them.
      </p>
      {settings}
      <div className="row">
        <button className="secondary" onClick={download}>
          Download DA pack
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      <p className="muted small">The pack is saved to this device only.</p>
    </>
  )
}
