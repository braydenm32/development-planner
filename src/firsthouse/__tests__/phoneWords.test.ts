import { describe, expect, it } from 'vitest'
import { termById, termTitle } from '../../guide/glossary'
import { touchWords } from '../../phone/words'
import { GUIDE_STEPS, onPhone } from '../steps'

describe('the first-house guide on a phone (phone-35)', () => {
  it('says where 3D is there, and never to click', () => {
    const said = GUIDE_STEPS.map(s => touchWords(onPhone(s.says)))
    expect(said[0]).toContain('The cube button beside the plan shows it in 3D')
    for (const s of said) expect(s).not.toMatch(/3D at the top|click/i)
  })
})

describe('the words explained', () => {
  it('keep a proper name as it is written (shell-18)', () => {
    expect(termTitle(termById('ahd')!)).toBe('AHD: Australian Height Datum')
    expect(termTitle(termById('ffl')!)).toBe('FFL: finished floor level')
  })
})
