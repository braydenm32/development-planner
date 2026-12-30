// The model layer of the photo-with-model picture (the photo view's Picture button, ./PhotoRig.tsx),
// drawn as the 3D view's canvas shows it. Only the lazily loaded 3D view uses it.

import * as THREE from 'three'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

/**
 * The model as the canvas shows it, `w` by `h` px, as RGBA bytes from the bottom row up, clear
 * where nothing is drawn. A render target is drawn in linear colour, without the canvas's filmic
 * curve, exposure and sRGB: so it's drawn into a float target, then through an output pass that
 * applies the renderer's own, as the canvas does. A GPU that can't draw into a float target gets
 * the model straight in sRGB, without the curve: other tones, but never a blank layer.
 */
export function modelPixels(gl: THREE.WebGLRenderer, scene: THREE.Object3D, cam: THREE.Camera, w: number, h: number): Uint8Array {
  if (!gl.extensions.has('EXT_color_buffer_float')) return untonedPixels(gl, scene, cam, w, h)
  const linear = new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType, stencilBuffer: true })
  const shown = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false })
  const output = new OutputPass()
  const pixels = new Uint8Array(w * h * 4)
  const clear = gl.getClearAlpha()
  try {
    gl.setRenderTarget(linear)
    gl.setClearAlpha(0)
    gl.clear()
    gl.render(scene, cam)
    output.render(gl, shown, linear, 0, false)
    gl.readRenderTargetPixels(shown, 0, 0, w, h, pixels)
  } finally {
    gl.setRenderTarget(null)
    gl.setClearAlpha(clear)
    output.dispose()
    linear.dispose()
    shown.dispose()
  }
  return pixels
}

/** The model drawn straight into an 8-bit sRGB target and read: no filmic curve or exposure. */
function untonedPixels(gl: THREE.WebGLRenderer, scene: THREE.Object3D, cam: THREE.Camera, w: number, h: number): Uint8Array {
  const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace, stencilBuffer: true })
  const pixels = new Uint8Array(w * h * 4)
  const clear = gl.getClearAlpha()
  try {
    gl.setRenderTarget(rt)
    gl.setClearAlpha(0)
    gl.clear()
    gl.render(scene, cam)
    gl.readRenderTargetPixels(rt, 0, 0, w, h, pixels)
  } finally {
    gl.setRenderTarget(null)
    gl.setClearAlpha(clear)
    rt.dispose()
  }
  return pixels
}
