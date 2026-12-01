// Number and text boxes: Enter keeps the value where the cursor is, and a box with nothing typed
// in it leaves Undo to the app.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { settled } from '../fieldKeys'
import { Num, TextField } from '../fields'

describe('a box with nothing typed since its value was kept', () => {
  it('is marked settled, so Ctrl+Z there undoes in the app', () => {
    expect(renderToStaticMarkup(<Num label="Pitch" unit="°" value={22.5} onCommit={() => {}} />)).toContain('data-settled=""')
    expect(renderToStaticMarkup(<TextField label="Name" value="Room 1" onCommit={() => {}} />)).toContain('data-settled=""')
  })

  it('stops being settled once something different is typed', () => {
    expect(settled(null, '22.5')).toBe('')
    expect(settled('22.5', '22.5')).toBe('')
    expect(settled('25', '22.5')).toBeUndefined()
  })
})

describe('a number box whose 0 means nothing is set', () => {
  it('is empty with the words in grey, not a 0 that reads as a limit of zero', () => {
    const html = renderToStaticMarkup(<Num label="LEP floor space ratio" unit=":1" decimals={2} value={0} unset="Not set" onCommit={() => {}} />)
    expect(html).toContain('placeholder="Not set"')
    expect(html).toContain('value=""')
  })

  it('shows a value that is set, and a plain box still shows its 0', () => {
    expect(renderToStaticMarkup(<Num label="LEP floor space ratio" unit=":1" decimals={2} value={0.5} unset="Not set" onCommit={() => {}} />)).toContain('value="0.5"')
    expect(renderToStaticMarkup(<Num label="Sill height" unit="mm" value={0} onCommit={() => {}} />)).toContain('value="0"')
  })
})
