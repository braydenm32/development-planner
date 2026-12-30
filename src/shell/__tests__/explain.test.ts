// The ⓘ in a panel's heading. On a phone the line under the title waits behind it (phone-21).
import { expect, it } from 'vitest'
import { useExplain } from '../explain'

const now = () => ({ on: useExplain.getState().on, line: useExplain.getState().line })
const tap = (phone?: boolean) => useExplain.getState().toggle(phone)

it('on a phone the first tap shows the line, even while the other explanations show already', () => {
  useExplain.setState({ on: true, line: false })
  tap(true)
  expect(now()).toEqual({ on: true, line: true })
  tap(true)
  expect(now()).toEqual({ on: false, line: false })
  tap(true)
  expect(now()).toEqual({ on: true, line: true })
})

it('on a computer or a tablet it turns the explanations on and off as it did', () => {
  useExplain.setState({ on: true, line: false })
  tap()
  expect(now()).toEqual({ on: false, line: false })
  tap()
  expect(now()).toEqual({ on: true, line: false })
})
