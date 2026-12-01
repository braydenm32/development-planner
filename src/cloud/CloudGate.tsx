// The cloud's sheets (sign-in, account and the rest: ./CloudLayer.tsx), fetched when one is first
// opened. Asking whether there is a cloud here, and who is signed in, doesn't wait for them.

import { useEffect } from 'react'
import { lazily } from '../shell/lazily'
import { startCloud, useCloud } from './state'

const CloudSheets = lazily(() => import('./CloudLayer').then(m => m.CloudLayer), null)

export function CloudLayer() {
  const open = useCloud(s => s.sheet !== null)
  // Is there a cloud here, and who is signed in? Nothing else is sent before he signs in.
  useEffect(() => void startCloud(), [])
  return open ? <CloudSheets /> : null
}
