// The 3D view's "From a photo" button, on its own so the canvas controls don't bring the whole
// photo view with them: that comes with the 3D view (./PhotoLayer.tsx).

import { Icon } from '../nav/icons'
import { useTouchCanvas } from '../phone/device'
import { leavePhotoView, openPhotoView, usePhotoView } from './store'

/** The view bar's button: open the photo view, or leave it. */
export function PhotoViewButton() {
  const active = usePhotoView(s => s.active)
  // A share link opens no project here, and carries no photos to look from.
  const shared = useTouchCanvas()?.projectKey === ''
  if (shared) return null
  return (
    <button
      onClick={() => (active ? leavePhotoView() : openPhotoView())}
      aria-pressed={active}
      aria-label="From a photo"
      title={active ? 'Leave the photo view (Esc)' : 'See the house from where a photo was taken on the block'}
    >
      <Icon name="photo" size={16} />
      <span>From a photo</span>
    </button>
  )
}
