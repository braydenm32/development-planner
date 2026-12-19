// Ground vs this floor has its own colour pair (NU-21): violet and ochre, never the orange and blue
// that mean earth really cut and filled on Design › Ground and Driveway.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CUT_RGB, FILL_RGB, rgbCss } from '../../lib/colors'
import { FLOOR_ABOVE, FLOOR_BELOW, GroundKey } from '../GroundOverlay'

describe('the ground tint’s key', () => {
  const floor = renderToStaticMarkup(<GroundKey on onChange={() => {}} lowest />)
  const works = renderToStaticMarkup(<GroundKey on onChange={() => {}} lowest works />)

  it('keys Ground vs this floor in its own pair', () => {
    expect(floor).toContain('Ground vs this floor, before the works')
    expect(floor).toContain(`background-color:${FLOOR_ABOVE}`)
    expect(floor).toContain(`background-color:${FLOOR_BELOW}`)
    expect(floor).not.toContain(`background-color:${rgbCss(CUT_RGB)}`)
    expect(floor).not.toContain(`background-color:${rgbCss(FILL_RGB)}`)
  })

  it('says which ground each tint is of, as they swap by tab (GROUND-14)', () => {
    expect(works).toContain('Cut and fill, after the works')
  })

  it('keeps orange and blue for the cut and fill', () => {
    expect(works).toContain(`background-color:${rgbCss(CUT_RGB)}`)
    expect(works).toContain(`background-color:${rgbCss(FILL_RGB)}`)
  })
})
