// The 3D view's first build, a step at a time. Built in one go, the first look at a house in 3D
// held the page for seconds (the audit's slowest action): every shader compiled, the ground and
// the house sent to the graphics card and the shadows drawn, all in one task. Here each step is
// its own task, out of sight while the plan still shows, so clicks and typing are answered in
// between; the view is shown once its first frame has been drawn.

import type { RootState } from '@react-three/fiber'
import type * as THREE from 'three'

/** Lets the page answer whatever is waiting (a click, a key, a paint) before the next step. */
export const pause = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0))

/** Something the renderer draws, with the material(s) that pick its shaders. */
interface Drawn extends THREE.Object3D {
  material: THREE.Material | THREE.Material[]
}

const isDrawn = (o: THREE.Object3D): o is Drawn => 'material' in o && !!(o as Drawn).material && ((o as THREE.Mesh).isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite) === true

/**
 * What is drawn in the scene now, grouped so that each group shares its materials: drawing one
 * group readies the graphics card for all of them (its shaders, and the pipeline the card builds
 * for them the first time they draw). Hidden things (and what's inside them) are left out.
 */
export function drawnGroups(scene: THREE.Object3D): Drawn[][] {
  const groups = new Map<string, Drawn[]>()
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return
    if (isDrawn(o)) {
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      const key = `${o.type}|${mats.map(m => m.uuid).join(',')}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`
      const g = groups.get(key)
      if (g) g.push(o)
      else groups.set(key, [o])
    }
    for (const c of o.children) walk(c)
  }
  walk(scene)
  return [...groups.values()]
}

/** How long one step may take before the page is let in (ms): the steps are small, this joins the smallest. */
const STEP_MS = 40

/** How often to look whether the graphics card has finished (ms), and for how long at most. */
const POLL_MS = 25
const WAIT_CAP_MS = 20000

/**
 * Wait, without holding the page, for the graphics card to finish what it has been sent: a
 * software renderer can take seconds over the first drawing of a shader, and the page goes on
 * answering meanwhile. Resolves false if the view went away.
 */
async function cardDone(ctx: WebGL2RenderingContext, live: () => boolean): Promise<boolean> {
  const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!sync) return live()
  ctx.flush()
  const start = performance.now()
  try {
    while (ctx.getSyncParameter(sync, ctx.SYNC_STATUS) !== ctx.SIGNALED && performance.now() - start < WAIT_CAP_MS) {
      await new Promise(resolve => setTimeout(resolve, POLL_MS))
      if (!live()) return false
    }
  } finally {
    ctx.deleteSync(sync)
  }
  return live()
}

/**
 * Ready the scene for the graphics card a few materials at a time, then wait for the card
 * without holding the page, then draw one whole frame. Resolves true once drawn, false if the
 * view went away meanwhile (`live` turned false).
 */
export async function warmUp(state: () => RootState, live: () => boolean): Promise<boolean> {
  await pause()
  if (!live()) return false
  const { gl, scene, camera } = state()
  // Where the card compiles shaders alongside the page (most do), every one is sent off together
  // and waited for without holding the page.
  if (gl.extensions.has('KHR_parallel_shader_compile')) {
    await gl.compileAsync(scene, camera)
    if (!live()) return false
  }
  let since = performance.now()
  const step = async () => {
    if (performance.now() - since < STEP_MS) return live()
    await pause()
    since = performance.now()
    return live()
  }
  // Each group of materials drawn on its own, into one pixel (and into the shadows), a few to a
  // task: the ground, the house and the trees go to the card piece by piece.
  const groups = drawnGroups(scene)
  const all = groups.flat()
  for (const group of groups) {
    if (!(await step())) return false
    const now = state()
    const was = all.map(o => o.visible)
    const culled = group.map(o => o.frustumCulled)
    const only = new Set<THREE.Object3D>(group)
    for (const o of all) o.visible = only.has(o)
    for (const o of group) o.frustumCulled = false
    try {
      now.gl.setScissorTest(true)
      now.gl.setScissor(0, 0, 1, 1)
      now.gl.render(now.scene, now.camera)
    } finally {
      now.gl.setScissorTest(false)
      all.forEach((o, i) => (o.visible = was[i]))
      group.forEach((o, i) => (o.frustumCulled = culled[i]))
    }
  }
  const ctx = gl.getContext() as WebGL2RenderingContext
  if (!(await cardDone(ctx, live))) return false
  // The first whole frame, out of sight, and the card's work on it, before the view shows.
  const now = state()
  now.gl.render(now.scene, now.camera)
  return cardDone(ctx, live)
}
