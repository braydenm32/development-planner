import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { CATALOG, catalogItem, familyOf, furnitureName, furnitureSymbol, FURNITURE_GROUPS, isHanded, mirrorFurniture, normDeg, optionsOf, setFurnitureKind, setFurnitureOption, usualSize, type CatalogItem, type FurnitureGroup } from '../plan/furniture'
import { CUSTOM_BOX } from '../plan/furnitureCatalog'
import { searchCatalog } from '../plan/furnitureSearch'
import type { Furniture, Plan } from '../plan/model'
import { insideHouse, isTank, tankHeightFor, tankLitres } from '../plan/library'
import { resizeFurniture, updateFurniture } from '../plan/ops'
import { usePlan } from '../plan/store'
import { Num, Select, TextField } from './fields'
import { forTouch, isTouch } from '../phone/words'
import { followHold } from '../phone/holdDrag'
import { mm } from '../shell/format'

/** A small drawing of a catalog item, fitted to a square. */
function Thumb({ item }: { item: CatalogItem }) {
  const [w, d] = item.size
  const s = 26 / Math.max(w, d)
  const f: Furniture = { id: item.key, level: '', kind: item.key, at: [0, 0], rotation: 0, width: w, depth: d, height: item.size[2] }
  const P = (p: [number, number]) => `${(15 + p[0] * s).toFixed(1)} ${(15 - p[1] * s).toFixed(1)}`
  const parts = furnitureSymbol(f).parts
  return (
    <svg className="furniture-thumb" viewBox="0 0 30 30" aria-hidden="true">
      <path className="fill" d={parts.filter(p => p.closed).map(p => `M${p.pts.map(P).join('L')}Z`).join('')} />
      <path d={parts.filter(p => !p.closed).map(p => `M${p.pts.map(P).join('L')}`).join('')} />
    </svg>
  )
}

/** How far the pointer travels with the button down before a press on a piece becomes a drag (px). */
const DRAG_START = 5

/**
 * Dragging a piece from the list onto the plan (a mouse or pen; a finger scrolls the list and
 * taps to pick, so it presses and holds first: src/phone/holdDrag.ts). Once the pointer has moved, the piece is the one the Furniture tool places, so
 * the plan draws it under the pointer and puts it down where the button is let go, exactly as a
 * click there would. Until the pointer reaches the plan a small tag follows it.
 */
function useCatalogDrag() {
  const [tag, setTag] = useState<{ item: CatalogItem; x: number; y: number } | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  const pick = (item: CatalogItem) => {
    const st = usePlan.getState()
    st.setFurnitureDefaults({ ...st.furnitureDefaults, kind: item.key })
    st.setTool('furniture')
    document.body.classList.add('dragging-furniture')
  }
  const start = (item: CatalogItem, e: ReactPointerEvent) => {
    if (e.pointerType === 'touch') {
      stop.current?.()
      stop.current = followHold(e.clientX, e.clientY, {
        begin: () => pick(item),
        move: (x, y, overPlan) => setTag(overPlan ? null : { item, x, y }),
        end: () => {
          document.body.classList.remove('dragging-furniture')
          stop.current = null
          setTag(null)
        },
      })
      return
    }
    if (e.button !== 0) return
    const [x0, y0] = [e.clientX, e.clientY]
    let dragging = false
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_START) return
      if (!dragging) {
        dragging = true
        pick(item)
      }
      const overPlan = !!(ev.target as Element | null)?.closest?.('.plan-svg')
      setTag(overPlan ? null : { item, x: ev.clientX, y: ev.clientY })
    }
    const end = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      document.body.classList.remove('dragging-furniture')
      stop.current = null
      setTag(null)
    }
    stop.current?.()
    stop.current = end
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  return { tag, start }
}

/** The Furniture tool's options: which piece to place, found by typing or picked from the catalog by room. */
export function FurniturePicker() {
  const defaults = usePlan(s => s.furnitureDefaults)
  const st = usePlan.getState()
  const [query, setQuery] = useState('')
  const drag = useCatalogDrag()
  const group = catalogItem(defaults.kind)?.group ?? 'bedroom'
  const searching = query.trim() !== ''
  const items = searching ? searchCatalog(query) : CATALOG.filter(c => c.group === group)
  // The option Tab lands on: the one last focused, else the piece picked, else the first.
  const [active, setActive] = useState<string | null>(null)
  const roving = (items.find(c => c.key === active) ?? items.find(c => c.key === defaults.kind) ?? items[0])?.key
  // A new search picks the first piece it finds, unless the one picked is among them: what is
  // placed next, and what "Put it in a room" adds, is a piece the list shows, not the old pick.
  const find = (q: string) => {
    setQuery(q)
    const found = q.trim() ? searchCatalog(q) : []
    if (found.length && !found.some(c => c.key === defaults.kind)) st.setFurnitureDefaults({ ...defaults, kind: found[0].key })
  }
  return (
    <div className="tool-options">
      <label className="num furniture-search">
        <span>Find a piece</span>
        <input className="text" type="search" value={query} placeholder="bed, couch, fridge…" onChange={e => find(e.target.value)} onKeyDown={e => e.key === 'Escape' && query && (e.stopPropagation(), setQuery(''))} />
      </label>
      {!searching && (
        <Select<FurnitureGroup>
          label="Room"
          said="Room to show pieces for"
          value={group}
          options={FURNITURE_GROUPS}
          onChange={g => st.setFurnitureDefaults({ ...defaults, kind: CATALOG.find(c => c.group === g)!.key })}
        />
      )}
      <p className="furniture-found" role="status">
        {searching ? (items.length === 1 ? '1 piece found' : `${items.length} pieces found`) : ''}
      </p>
      {searching && !items.length && (
        <p className="muted small">
          Nothing called “{query.trim()}”. Clear the box to browse by room, or use the{' '}
          <button
            className="link"
            onClick={() => {
              st.setFurnitureDefaults({ ...defaults, kind: CUSTOM_BOX })
              setQuery('custom')
            }}
          >
            Custom box
          </button>{' '}
          and give it a name and a size.
        </p>
      )}
      <div className="furniture-items" role="listbox" aria-label="Furniture to place">
        {items.map(c => (
          <button
            key={c.key}
            role="option"
            aria-selected={c.key === defaults.kind}
            // One Tab stop for the whole list, as the tool rail is; the arrow keys move within it (src/nav/arrowKeys.ts).
            tabIndex={c.key === roving ? 0 : -1}
            onFocus={() => setActive(c.key)}
            className={c.key === defaults.kind ? 'on' : ''}
            onClick={() => st.setFurnitureDefaults({ ...defaults, kind: c.key })}
            onPointerDown={e => drag.start(c, e)}
            title={`${c.name}, ${mm(c.size[0])} × ${mm(c.size[1])} mm`}
          >
            <Thumb item={c} />
            <span>{c.name}</span>
          </button>
        ))}
      </div>
      <p className="muted small">
        {forTouch('Click a piece, then click on the plan to place it')}
        {isTouch() ? ', or press and hold it, then drag it onto the plan' : ', or drag it straight onto the plan'}.{forTouch(' Press Q to turn the next piece a quarter turn before you place it.')}
        {defaults.kind === CUSTOM_BOX && ' A custom box stands in for anything else: place it, then give it a name and a size on its card.'}
      </p>
      {drag.tag && (
        <div className="furniture-drag-tag" style={{ left: drag.tag.x, top: drag.tag.y }} aria-hidden="true">
          <Thumb item={drag.tag.item} />
          <span>{drag.tag.item.name}</span>
        </div>
      )}
    </div>
  )
}

/** What a piece's width is called on its card: a kitchen run's is its length along the wall. */
const widthLabel = (kind: string) => (kind === 'kitchen-run' ? 'Length' : 'Width')

/** Settings for a selected piece of furniture. */
export function FurnitureSelection({ item: f, ground, plan }: { item: Furniture; ground?: ReactNode; plan?: Plan }) {
  const st = usePlan.getState()
  const size = (patch: Partial<Pick<Furniture, 'width' | 'depth' | 'height'>>) => st.commit(p => resizeFurniture(p, f.id, patch))
  const turn = (rotation: number) => st.commit(p => updateFurniture(p, f.id, { rotation: normDeg(rotation) }))
  const item = catalogItem(f.kind)
  const opts = optionsOf(item, f.opts)
  const usual = item && usualSize(item, opts)
  const original = usual && (usual[0] !== f.width || usual[1] !== f.depth || usual[2] !== f.height)
  const family = familyOf(item)
  return (
    <section className="selection">
      <TextField label="Name" value={furnitureName(f)} onCommit={label => st.commit(p => updateFurniture(p, f.id, { label: label === item?.name ? undefined : label }))} />
      {/* A round or slimline tank, a single or double vanity: swapped where it stands. */}
      {family.length > 1 && (
        <Select label="Type" value={f.kind} options={family.map(c => ({ id: c.key, label: c.variant ?? c.name }))} onChange={kind => st.commit(p => setFurnitureKind(p, f.id, kind))} />
      )}
      {item?.options?.map(o =>
        o.choices ? (
          <Select key={o.key} label={o.label} value={String(opts[o.key])} options={o.choices} onChange={v => st.commit(p => setFurnitureOption(p, f.id, o.key, v))} />
        ) : (
          <label key={o.key} className="check">
            <input type="checkbox" checked={opts[o.key] === true} onChange={e => st.commit(p => setFurnitureOption(p, f.id, o.key, e.target.checked))} />
            {o.label}
          </label>
        ),
      )}
      <Num label={widthLabel(f.kind)} unit="mm" value={f.width} min={0.05} max={10} onCommit={width => size({ width })} />
      <Num label="Depth" unit="mm" value={f.depth} min={0.05} max={10} onCommit={depth => size({ depth })} />
      <Num label="Height" unit="mm" value={f.height} min={0.02} max={5} onCommit={height => size({ height })} />
      {isTank(f.kind) && (
        <>
          {/* What it holds goes with its size: typing litres sets its height. */}
          <Num label="Holds about" unit="L" decimals={0} value={tankLitres(f)} min={100} max={100000} onCommit={l => size({ height: Math.max(0.3, Math.min(5, tankHeightFor(f, l))) })} />
          <p className="muted small">From its size. Review › Stormwater and BASIX can use it as the tank you’re planning.</p>
        </>
      )}
      {/* Clockwise, as the house's own turn is given (Design › Ground › Place); the plan keeps it anticlockwise. */}
      <Num label="Turned clockwise" unit="°" value={normDeg(-f.rotation)} onCommit={cw => turn(-cw)} />
      <div className="row">
        <button className="secondary" onClick={() => turn(f.rotation - 90)} title="Turn a quarter turn clockwise (Q)">
          Turn 90°
        </button>
        {isHanded(f) && (
          <button className="secondary" aria-pressed={!!f.mirrored} onClick={() => st.commit(p => mirrorFurniture(p, f.id))} title="Mirror it left to right (H)">
            Mirror
          </button>
        )}
        {usual && original && (
          <button className="secondary" onClick={() => size({ width: usual[0], depth: usual[1], height: usual[2] })}>
            Usual size
          </button>
        )}
      </div>
      {ground}
      <PieceNote item={f} plan={plan} />
      <p className="muted small">
        Drag it to move it{item?.wall ? '; its back snaps flush to a wall, and into a corner' : ''}. Drag the round handle to turn it{isTouch() ? '' : ', or press Q'}. The
        distances to the walls show on the plan. Changing the depth keeps its back where it is.
      </p>
    </section>
  )
}

/** A word on where a piece goes, for the pieces that belong outside or against the house. */
function PieceNote({ item: f, plan }: { item: Furniture; plan?: Plan }) {
  if (f.kind === 'ac-outdoor')
    return plan && insideHouse(plan, f) ? (
      <p className="notice small" role="note">
        It’s inside the house. An outdoor unit goes outside, against an outside wall: drag it out and its back snaps to the wall’s outside face.
      </p>
    ) : (
      <p className="muted small">Keep it 300 mm or so clear of the wall at its sides and a metre clear in front, so it can breathe and be serviced. Its pipes run through the wall to the indoor unit.</p>
    )
  if (f.kind === 'alfresco' || f.kind === 'pergola')
    return (
      <p className="muted small">
        Its back snaps to the house wall. Draw the floor under it with the Outdoor area tool (a slab or a deck); the dashed outline is the {f.kind === 'alfresco' ? 'roof' : 'pergola'} over it. Its height is to the top of the roof.
      </p>
    )
  if (f.kind === 'kitchen-run') return <p className="muted small">Its height is to the top of the wall cupboards (dashed on the plan), the benchtop at 900. Mirror it to swap the sink and the cooktop.</p>
  return null
}
