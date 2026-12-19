// The plan's Key: a row for each plan picture or drawing laid under the plan (SITE-10), so the
// one being traced over in Design can be faded, hidden or lined up again without going to Site.
// Shown only when the project has one. It reads the drawings' settings, never their pictures.

import { tabRoute } from '../nav/route'
import { navigate, useRouter } from '../nav/router'
import { updateOverlay, useSiteStore, type Overlay } from './store'
import { DRAWINGS_ID } from './sync'

const NONE: Overlay[] = []

/** Go to Site › Existing features, where lining up is done on the plan, and start lining this one up. */
function lineUp(o: Overlay) {
  navigate({ ...tabRoute(useRouter.getState().route, 'site', 'features'), view: 'plan' }, { focus: DRAWINGS_ID })
  if (o.locked) updateOverlay(o.id, { locked: false }, false)
  useSiteStore.setState({ focus: true })
  useSiteStore.getState().setTool({ kind: 'align', overlay: o.id, pairs: [], start: o.transform, keepScale: !!o.scale })
}

export function DrawingsKey({ lineUpHere = true }: { lineUpHere?: boolean }) {
  const overlays = useSiteStore(s => s.data.overlays ?? NONE)
  if (!overlays.length) return null
  return (
    <div className="drawings-key">
      {overlays.map(o => (
        <div key={o.id} className="drawings-key-row">
          <label className="check" title={o.name}>
            <input type="checkbox" checked={o.visible} onChange={e => updateOverlay(o.id, { visible: e.target.checked })} />
            <span className="drawings-key-name">{overlays.length > 1 ? o.name : 'Plan picture'}</span>
          </label>
          {o.visible && (
            <span className="drawings-key-tools">
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={o.opacity}
                aria-label={`Fade ${o.name}`}
                title="Fade"
                onChange={e => updateOverlay(o.id, { opacity: Number(e.target.value) }, false)}
              />
              {lineUpHere && (
                <button type="button" className="link" onClick={() => lineUp(o)}>
                  Line up
                </button>
              )}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}
