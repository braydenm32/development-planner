// A pad's Edges on Design › Ground › Cut and fill: picking one from the list sets it at once, as one
// undo step with a toast to undo it, and the list only ever shows the choice that's saved. What it
// changed is shown before and after, with a way back.

import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyCosts } from '../../costs/model'
import { exampleProjectText } from '../../example/exampleProject'
import { edgeOf, withEdge } from '../../plan/edges'
import { usePlan } from '../../plan/store'
import { earthFrom, earthInputs } from '../../plan/useEarthworks'
import { readSite } from '../../safety/files'
import { useSafety } from '../../safety/store'
import { parseProjectFile } from '../../share/project'
import { EdgeChooser } from '../ChangePreview'
import { chooseEdge, edgeBack } from '../edgePick'
import { changeFacts, changeMade } from '../previewFigures'
import { levelledThings } from '../things'

const opened = parseProjectFile(exampleProjectText())
const { survey, terrain } = readSite(opened.survey)
const plan = opened.plan
const earthOf = (p: typeof plan) => earthFrom(terrain.grid, survey.boundary, earthInputs(p, survey))
const pad = levelledThings(plan, earthOf(plan)).find(t => t.kind === 'pad' && t.choice)!

beforeEach(() => {
  usePlan.getState().load(plan)
  useSafety.setState({ toast: null })
})

const shown = (p: typeof plan) => {
  const html = renderToStaticMarkup(<EdgeChooser g={{ plan: p, survey, terrain, earth: earthOf(p) }} id={pad.id} />)
  return html.match(/<option value="([^"]+)" selected="">/)?.[1]
}

describe('picking a pad’s Edges from the list', () => {
  it('sets it at once, as one undo step, and says so with Undo', () => {
    expect(edgeOf(plan, pad.id)).toBe('slope')
    const steps = usePlan.getState().past.length
    const made = chooseEdge(pad.id, 'auto')!
    const now = usePlan.getState().plan!
    expect(edgeOf(now, pad.id)).toBe('auto')
    expect(usePlan.getState().past).toHaveLength(steps + 1)
    expect(made).toMatchObject({ from: 'slope', to: 'auto', before: plan, after: now })
    const toast = useSafety.getState().toast!
    expect(toast.text).toBe('Edges set to Walls where needed.')
    toast.undo!()
    expect(usePlan.getState().plan).toBe(plan)
  })

  it('changes nothing when the choice is the one it has', () => {
    expect(chooseEdge(pad.id, 'slope')).toBeNull()
    expect(usePlan.getState().plan).toBe(plan)
    expect(useSafety.getState().toast).toBeNull()
  })

  it('shows only the saved choice in the list', () => {
    expect(shown(plan)).toBe('slope')
    chooseEdge(pad.id, 'walls')
    expect(shown(usePlan.getState().plan!)).toBe('walls')
    usePlan.getState().undo()
    expect(shown(usePlan.getState().plan!)).toBe('slope')
  })

  it('goes back in one click: straight back, or as its own step after another change', () => {
    const made = chooseEdge(pad.id, 'walls')!
    edgeBack(pad.id, made)
    expect(usePlan.getState().plan).toBe(plan)

    const again = chooseEdge(pad.id, 'walls')!
    usePlan.getState().commit(p => ({ ...p, name: 'Another change' }))
    edgeBack(pad.id, again)
    const back = usePlan.getState().plan!
    expect(edgeOf(back, pad.id)).toBe('slope')
    expect(back.name).toBe('Another change')
  })
})

describe('what a change made, before and after', () => {
  it('works the plan before out again and flags what got worse', () => {
    const after = withEdge(plan, pad.id, 'walls')
    const earth = earthOf(after)
    const [before, now] = changeMade(plan, after, { before: 'Before (Slope)', after: 'Now (Walls)' }, survey, terrain, earth, emptyCosts())
    expect(before).toMatchObject({ label: 'Before (Slope)', plan, now: true })
    expect(now).toMatchObject({ label: 'Now (Walls)', plan: after, now: false })
    expect(before.facts).toEqual(changeFacts(plan, survey, earthOf(plan), emptyCosts()))
    expect(now.facts).toEqual(changeFacts(after, survey, earth, emptyCosts()))
  })
})
