// The retaining walls the earthworks suggest (or imply), in 3D: translucent ghosts along their
// lines, as tall as the ground they would hold back, so the walls a newcomer may need show in 3D as
// they do dashed on the plan (NU-15). Only while the cut and fill is shown.

import { useMemo } from 'react'
import { ghostBoxes } from '../grading/ghosts'
import type { WallSuggestion } from '../grading/suggest'
import { BEHIND_GROUND } from '../look/groundMark'

/** The amber the plan draws suggested walls in (--grade-amber, src/grading/grading.css). */
const GHOST_COLOUR = '#a85f00'

/** Inside the ground's group (it scales up by the exaggeration). */
export function SuggestedGhosts({ suggestions, refZ }: { suggestions: WallSuggestion[]; refZ: number }) {
  const boxes = useMemo(() => ghostBoxes(suggestions, refZ), [suggestions, refZ])
  if (!boxes.length) return null
  return (
    <group name="suggested walls">
      {/* The plan's amber for suggested walls; firmer where it would need an engineer. Drawn as it stands,
          then again where the ground hides it, since a wall that would stand in place of a batter sits
          inside the batter shown. The house hides it as it hides anything behind it. */}
      {boxes.map(b =>
        [null, BEHIND_GROUND].map(behind => (
          <mesh key={`${b.key}${behind ? ' behind' : ''}`} position={b.at} rotation={[0, b.turn, 0]} renderOrder={10}>
            <boxGeometry args={b.size} />
            <meshBasicMaterial color={GHOST_COLOUR} transparent opacity={b.engineer ? 0.6 : 0.45} depthWrite={false} {...behind} />
          </mesh>
        )),
      )}
    </group>
  )
}
