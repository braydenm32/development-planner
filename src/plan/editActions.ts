// What the plan's edit keys do (arrows, Delete, Ctrl/Cmd+A, C, X, V and D) and the level delete,
// with the toast that says what happened. The keys call these; so can anything else.

import { askReview, dismissToast, showToast, useSafety } from '../safety/store'
import { landById, landName } from '../landscape/model'
import type { Vec2 } from '../lib/geom'
import { allOnLevel, clipCount, copySelection, deleteSelections, pasteClip, selectedList, selectionName, translateSelection, type Clip } from './editing'
import { deleteLevel } from './ops'
import { areaGoesWith, floorRL, isRetaining, type Plan } from './model'
import { goesInYard, isTank } from './library'
import { notesOf } from './notes'
import { usePlan, type Selection } from './store'
import { levelLeftAbove } from './storeys'
import { useSketch } from '../sketch/store'
import { andList, rlText } from '../shell/format'

/** An arrow key moves 10 mm; with Shift, 100 mm. */
const NUDGE = 0.01
const NUDGE_BIG = 0.1
/** Pasted things land this far from where they were (m), a little further for each paste in a row. */
const PASTE_OFFSET = 0.3

/** An Undo toast that goes away on its own once something else changes the plan, so its Undo never undoes another thing. */
export function undoToastFor(text: string, restore?: () => void) {
  const after = usePlan.getState().plan
  let unsub = () => {}
  const id = showToast({
    text,
    undo: () => {
      const st = usePlan.getState()
      if (st.plan !== after) return
      st.undo()
      restore?.()
    },
    settle: () => unsub(),
  })
  unsub = usePlan.subscribe(s => {
    if (s.plan === after) return
    unsub()
    dismissToast(id)
  })
}

/** Say it, unless it is what's showing already: a held key would otherwise start the same message over and over. */
const sayOnce = (text: string) => {
  if (useSafety.getState().toast?.text !== text) showToast({ text })
}

/**
 * Paths, outdoor steps, garden beds and fences are moved by dragging, and can't be copied. True when
 * they are all that is picked, once that's been said: an arrow key or Ctrl+C would do nothing (draw-25).
 */
function onlyDragged(plan: Plan, sels: Selection[]): boolean {
  if (!sels.length || sels.some(s => s.type !== 'land')) return false
  const piece = sels.length === 1 ? landById(plan, sels[0].id) : undefined
  const [name, it, They] = !piece ? ['these one at a time', 'them', 'They'] : piece.kind === 'steps' ? [piece.name?.trim() || 'the outdoor steps', 'them', 'They'] : [piece.name?.trim() || `the ${landName(piece).toLowerCase()}`, 'it', 'It']
  sayOnce(`Drag ${name} to move ${it}. ${They} can’t be copied yet.`)
  return true
}

/** The same for notes, which are never picked: said to someone copying with the Note tool out and a note on this floor. */
function onlyNotes(st: ReturnType<typeof usePlan.getState>): boolean {
  if (st.tool !== 'note' || !st.plan || st.selection || !notesOf(st.plan).some(n => n.level === st.activeLevel)) return false
  sayOnce('A note can’t be moved or copied yet. Click it to change its words.')
  return true
}

/** Move the selection by `dir` (a unit step in the plan's frame), 10 mm or 100 mm. One undo step for a run of presses. */
export function nudgeSelected(dir: Vec2, big: boolean): boolean {
  const st = usePlan.getState()
  const sels = selectedList(st)
  if (!st.plan || !sels.length) return false
  if (onlyDragged(st.plan, sels)) return true
  const d = big ? NUDGE_BIG : NUDGE
  const delta: Vec2 = [dir[0] * d, dir[1] * d]
  st.nudge(sels.map(s => s.id).join(','), p => translateSelection(p, sels, delta))
  return true
}

/** Delete what is selected, and say so, with Undo. */
export function deleteSelected(): boolean {
  const st = usePlan.getState()
  const sels = selectedList(st)
  if (!st.plan || !sels.length) return false
  const name = selectionName(st.plan, sels)
  st.commit(p => deleteSelections(p, sels))
  st.select(null)
  undoToastFor(`${name} deleted`, () => usePlan.getState().selectMany(sels))
  return true
}

let clipboard: Clip | null = null
/** The level the clipboard was copied on: pasting on another level puts things in the same place. */
let copiedOn: string | null = null
let pastes = 0

/** Whether there is something copied to paste (the plan's right-click menu offers Paste only then). */
export const hasCopied = (): boolean => clipboard !== null

/** Empty the clipboard. Only tests call it: opening another project leaves the copy to paste there. */
export function forgetCopied() {
  clipboard = null
  copiedOn = null
  pastes = 0
}

/** Copy what is selected: walls take their doors and windows, and a door or window can be copied on its own. */
export function copySelected(): boolean {
  const st = usePlan.getState()
  const sels = selectedList(st)
  if (onlyNotes(st)) return true
  if (!st.plan || !sels.length) return false
  if (onlyDragged(st.plan, sels)) return true
  const clip = copySelection(st.plan, sels)
  if (!clip) return false
  clipboard = clip
  copiedOn = st.activeLevel
  pastes = 0
  const n = clipCount(clip)
  showToast({ text: n === 1 ? 'Copied. Press Ctrl+V (⌘V on a Mac) to paste.' : `${n} items copied.` })
  return true
}

/**
 * Cut: copy what is selected, then take it away, as one undo step (the toast has Undo). The
 * first paste on the same level puts it back exactly where it was.
 */
export function cutSelected(): boolean {
  const st = usePlan.getState()
  const sels = selectedList(st)
  if (onlyNotes(st)) return true
  if (!st.plan || !sels.length) return false
  if (onlyDragged(st.plan, sels)) return true
  const clip = copySelection(st.plan, sels)
  if (!clip) return false
  clipboard = clip
  copiedOn = st.activeLevel
  pastes = -1
  const name = selectionName(st.plan, sels)
  st.commit(p => deleteSelections(p, sels))
  st.select(null)
  undoToastFor(`${name} cut. Press Ctrl+V (⌘V on a Mac) to paste.`, () => usePlan.getState().selectMany(sels))
  return true
}

/** Why a door or window copied on its own couldn't be pasted. */
const NO_ROOM = 'There’s no room in that wall for another one that size. Make a gap, or pick another wall and paste.'
const NO_WALL = 'Pick the wall to put it in, then paste.'

/**
 * A floor copied to another level leaves what is on the ground where it is: the outdoor areas,
 * retaining walls and yard pieces (a pool, a tank, a pergola) picked along with its house walls
 * would land exactly on themselves, up in the air, and be paid for twice (draw-03). Only the ones still in the plan: cut, or copied into another project, they
 * have to be pasted. Copied without house walls, a deck is meant for the other level.
 */
function leaveOnGround(plan: Plan, clip: Clip): { clip: Clip; left: string } {
  if (!clip.walls.some(w => !isRetaining(w))) return { clip, left: '' }
  const areas = new Set(plan.areas.map(a => a.id))
  const walls = new Set(plan.walls.filter(isRetaining).map(w => w.id))
  const yard = new Set(plan.furniture.filter(f => goesInYard(f.kind)).map(f => f.id))
  const kept: Clip = {
    ...clip,
    areas: clip.areas.filter(a => !areas.has(a.id)),
    walls: clip.walls.filter(w => !walls.has(w.id)),
    furniture: clip.furniture.filter(f => !yard.has(f.id)),
  }
  const pieces = clip.furniture.filter(f => yard.has(f.id))
  const pools = pieces.filter(f => f.kind === 'pool').length
  const tanks = pieces.filter(f => isTank(f.kind)).length
  const left = [
    ...countOf(clip.areas.length - kept.areas.length, 'an outdoor area', 'outdoor areas'),
    ...countOf(clip.walls.length - kept.walls.length, 'a retaining wall', 'retaining walls'),
    ...countOf(pools, 'a pool', 'pools'),
    ...countOf(tanks, 'a tank', 'tanks'),
    ...countOf(pieces.length - pools - tanks, 'an outdoor roof', 'outdoor roofs'),
  ]
  return { clip: kept, left: left.length ? `. Left ${andList(left)} on the ground` : '' }
}

/** "an outdoor area", "3 outdoor areas", or nothing for none. */
const countOf = (n: number, one: string, many: string) => (n ? [n === 1 ? one : `${n} ${many}`] : [])

/**
 * Put a clip on the level being shown, as one undo step, select what was added and say so (`did`:
 * "pasted", "duplicated"), with Undo. False when nothing could be added, which is said instead.
 */
function put(clip: Clip, offset: Vec2, did: string): boolean {
  const st = usePlan.getState()
  const plan = st.plan
  if (!plan) return false
  // A door or window copied on its own goes into the wall that is picked, when one is.
  const picked = selectedList(st)
  const wall = clip.loose?.length && picked.length === 1 && picked[0].type === 'wall' ? picked[0].id : undefined
  const r = pasteClip(plan, clip, st.activeLevel, offset, wall)
  if (!r.added.length) {
    showToast({ text: clip.loose?.some(o => plan.walls.some(w => w.id === (wall ?? o.wall) && w.level === st.activeLevel)) ? NO_ROOM : NO_WALL })
    return false
  }
  st.commit(() => r.plan)
  st.selectMany(r.added)
  const name = selectionName(r.plan, r.added)
  undoToastFor(`${name} ${did}${r.left ? `. ${r.left === 1 ? 'One door or window' : `${r.left} doors and windows`} had no room in the wall` : ''}`)
  return true
}

/**
 * Paste the copied things on the level being shown, and say how many. On the level they came
 * from they land a little off from where they were, so they're seen; on another level, or with
 * `inPlace` (Ctrl+Shift+V), right where they were, lined up with the floor they came from. A
 * door or window copied on its own lands beside the original, or in the wall that is picked.
 */
export function pasteCopied(inPlace = false): boolean {
  if (!clipboard) return false
  const st = usePlan.getState()
  const elsewhere = copiedOn !== null && copiedOn !== st.activeLevel
  if (inPlace || elsewhere) {
    const level = st.plan?.levels.find(l => l.id === st.activeLevel)
    const r = elsewhere && st.plan ? leaveOnGround(st.plan, clipboard) : { clip: clipboard, left: '' }
    put(r.clip, [0, 0], `${elsewhere && level ? `pasted in place on ${level.name}` : 'pasted in place'}${r.left}`)
    return true
  }
  if (put(clipboard, [PASTE_OFFSET * (pastes + 1), PASTE_OFFSET * (pastes + 1)], 'pasted')) pastes += 1
  return true
}

/** Copy and paste in one go, without touching what was copied. A door or window on its own gets a copy beside it in its wall. */
export function duplicateSelected(): boolean {
  const st = usePlan.getState()
  const sels = selectedList(st)
  if (onlyNotes(st)) return true
  if (!st.plan || !sels.length) return false
  if (onlyDragged(st.plan, sels)) return true
  const clip = copySelection(st.plan, sels)
  if (!clip) return false
  put(clip, [PASTE_OFFSET, PASTE_OFFSET], 'duplicated')
  return true
}

/** Select everything on the level being shown. */
export function selectAllOnLevel(): boolean {
  const st = usePlan.getState()
  if (!st.plan) return false
  st.selectMany(allOnLevel(st.plan, st.activeLevel, { sketch: useSketch.getState().shown }))
  return true
}

const count = (n: number, one: string, many = `${one}s`) => (n ? [`${n} ${n === 1 ? one : many}`] : [])

/** What a level holds, in words, for the review before it's deleted. */
function levelContents(plan: Plan, id: string): string[] {
  const walls = new Set(plan.walls.filter(w => w.level === id).map(w => w.id))
  return [
    ...count(walls.size, 'wall'),
    ...count(plan.openings.filter(o => walls.has(o.wall)).length, 'door or window', 'doors and windows'),
    ...count(plan.rooms.filter(r => r.level === id).length, 'room'),
    ...count(plan.areas.filter(a => areaGoesWith(a, id)).length, 'area'),
    ...count(plan.roofs.filter(r => r.level === id).length, 'roof', 'roofs'),
    ...count(plan.stairs.filter(s => s.level === id).length, 'stair'),
    ...count(plan.furniture.filter(f => f.level === id).length, 'piece of furniture', 'pieces of furniture'),
  ]
}

/** Delete a level after the app's own review sheet, then offer Undo. */
export async function deleteLevelWithReview(id: string): Promise<boolean> {
  const plan = usePlan.getState().plan
  const level = plan?.levels.find(l => l.id === id)
  if (!plan || !level || plan.levels.length <= 1) return false
  const contents = levelContents(plan, id)
  // The level built over the lowest one would be left as the lowest, a storey up in the air: say so, and offer to bring it down.
  const left = levelLeftAbove(plan, id)
  const others = plan.levels.length > 2
  const choice = await askReview({
    kind: 'delete-level',
    title: `Delete ${level.name} and everything on it?`,
    facts: [{ label: 'On this level', value: contents.length ? contents.join(', ') : 'Nothing drawn yet' }],
    changes: [`${level.name} is removed, with everything drawn on it.`, ...(left ? [`${left.level.name} becomes the lowest level: the one the ground is shaped for.`] : [])],
    kept: ['Your other levels', 'The block and survey', 'Undo, straight after'],
    ...(left
      ? {
          warning: `${left.level.name} is built over ${level.name}. Without it, ${left.level.name} is the lowest level, ${left.drop.toFixed(2)} m above where ${level.name}’s floor is now.`,
          choicesLegend: `What happens to ${left.level.name}`,
          choices: [
            {
              id: 'lower',
              label: `Bring it down to ${rlText(floorRL(plan, id))}`,
              detail: `It sits where ${level.name}’s floor was${others ? ', and the levels above come down with it' : ''}.${left.level.name === 'First floor' ? ' It’s renamed Ground floor.' : ''}`,
            },
            {
              id: 'keep',
              label: `Leave it at ${rlText(floorRL(plan, left.level.id))}`,
              detail: `Its floor stays ${left.drop.toFixed(2)} m up and is treated as built on the ground there, so expect a lot of fill until you lower it in Design › Levels.`,
            },
          ],
        }
      : {}),
    confirm: 'Delete level',
    replaces: true,
  })
  const st = usePlan.getState()
  // The plan can have changed while the sheet was open (another project opened).
  if (!choice || st.plan !== plan) return false
  // The store goes to the nearest level left when the one showing is deleted.
  st.commit(p => deleteLevel(p, id, choice === 'lower'))
  undoToastFor(choice === 'lower' && left ? `${level.name} deleted, and ${left.level.name} brought down to ${rlText(floorRL(plan, id))}` : `${level.name} deleted`, () => usePlan.getState().setActiveLevel(id))
  return true
}
