// The guide's sheet (./GuideSheet.tsx), fetched when it is first opened.

import { lazily } from '../shell/lazily'
import { useGuide } from './store'

const GuideSheet = lazily(() => import('./GuideSheet').then(m => m.GuideSheet), null)

export function GuideLayer({ example = true }: { example?: boolean }) {
  const open = useGuide(s => s.open)
  return open ? <GuideSheet example={example} /> : null
}
