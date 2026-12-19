// Whether the keyboard shortcuts overlay is open.

import { create } from 'zustand'

export const useKeyboardHelp = create<{ open: boolean }>(() => ({ open: false }))
export const openKeyboardHelp = () => useKeyboardHelp.setState({ open: true })
export const closeKeyboardHelp = () => useKeyboardHelp.setState({ open: false })

/** Whether the Speed sheet (Help › Speed) is open. */
export const useSpeedSheet = create<{ open: boolean }>(() => ({ open: false }))
export const openSpeedSheet = () => useSpeedSheet.setState({ open: true })
export const closeSpeedSheet = () => useSpeedSheet.setState({ open: false })

/** Whether the What has moved sheet (Help › What has moved) is open. */
export const useMovedSheet = create<{ open: boolean }>(() => ({ open: false }))
export const openMovedSheet = () => useMovedSheet.setState({ open: true })
export const closeMovedSheet = () => useMovedSheet.setState({ open: false })
