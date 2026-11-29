// The retaining walls the earthworks suggest (or imply), in 3D: translucent ghosts along their
// lines, as tall as the ground they would hold back, so the walls a newcomer may need show in 3D as
// they do dashed on the plan (NU-15). Only while the cut and fill is shown.

import { useMemo } from 'react'
import { ghostBoxes } from '../grading/ghosts'
import type { WallSuggestion } from '../grading/suggest'

/** Inside the ground's group (it scales up by the exaggeration). */
export function SuggestedGhosts({ suggestions, refZ }: { suggestions: WallSuggestion[]; refZ: number }) {
  const boxes = useMemo(() => ghostBoxes(suggestions, refZ), [suggestions, refZ])
  if (!boxes.length) return null
  return (
    <group name="suggested walls">
      {boxes.map(b => (
        <mesh key={b.key} position={b.at} rotation={[0, b.turn, 0]} renderOrder={2}>
          <boxGeometry args={b.size} />
          <meshStandardMaterial color={b.engineer ? '#d9822b' : '#8a7f72'} transparent opacity={0.4} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}
