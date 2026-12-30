// The level of the ground where it was tapped in 3D, in a small dark tooltip with a pin.
// Fingers can't hover, so this is the phone's way to read a level; a tap off the block
// takes it away. It steps aside for a walk and for the view from a photo, whose taps mean something else.

import { Html } from '@react-three/drei'
import { usePhotoView } from '../photoview/store'
import { useWalk } from '../walk/walkStore'
import { pinLabel, type Pin } from './pin'

export function GroundPin({ pin }: { pin: Pin }) {
  const walking = useWalk(s => s.active)
  const photo = usePhotoView(s => s.active)
  if (walking || photo) return null
  // Under the buttons and the cards over the picture (they start at 2).
  return (
    <Html position={pin.at} zIndexRange={[1, 0]} style={{ pointerEvents: 'none' }}>
      <div className="ground-pin" role="status">
        <div className="ground-pin-tip">
          <b>RL {pin.rl.toFixed(2)}</b>
          <span>{pinLabel(pin.dz)}</span>
        </div>
        <i className="ground-pin-dot" aria-hidden="true" />
      </div>
    </Html>
  )
}
