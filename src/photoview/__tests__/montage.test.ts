// The photo-with-model picture (the photo view's Picture button) draws the model as the canvas
// shows it: a render target alone is drawn in linear colour, without the canvas's filmic curve,
// exposure and sRGB, so the saved model had other tones from the one lined up (3d-08). On a
// pretend renderer that keeps what it was asked to draw, and where.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { modelPixels } from '../montage'

interface Drawn {
  into: THREE.WebGLRenderTarget | null
  what: THREE.Object3D
}

/** A renderer with the 3D view's look (src/components/SiteView.tsx), or `look`, that draws nothing; `float` false: its GPU can't draw into a float target. */
function pretendRenderer(look: Partial<Pick<THREE.WebGLRenderer, 'toneMapping' | 'toneMappingExposure' | 'outputColorSpace'>> = {}, float = true) {
  let target: THREE.WebGLRenderTarget | null = null
  const drawn: Drawn[] = []
  const read: (THREE.WebGLRenderTarget | null)[] = []
  const gl = {
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.1,
    outputColorSpace: THREE.SRGBColorSpace,
    ...look,
    extensions: { has: (name: string) => float && name === 'EXT_color_buffer_float' },
    autoClearColor: true,
    autoClearDepth: true,
    autoClearStencil: true,
    getClearAlpha: () => 1,
    setClearAlpha: () => {},
    clear: () => {},
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => {
      target = t
    },
    render: (what: THREE.Object3D) => {
      drawn.push({ into: target, what })
    },
    readRenderTargetPixels: (t: THREE.WebGLRenderTarget) => {
      read.push(t)
    },
  }
  return { gl: gl as unknown as THREE.WebGLRenderer, drawn, read, target: () => target }
}

/** The output pass's material, from what it drew. */
const passOf = (d: Drawn) => (d.what as THREE.Mesh).material as THREE.ShaderMaterial

describe('the model layer of the photo-with-model picture', () => {
  it('is drawn in linear colour, then through the renderer’s filmic curve, exposure and sRGB, and that is what is read', () => {
    const r = pretendRenderer()
    const scene = new THREE.Scene()
    const pixels = modelPixels(r.gl, scene, new THREE.PerspectiveCamera(), 40, 30)
    expect(pixels).toHaveLength(40 * 30 * 4)
    expect(r.drawn).toHaveLength(2)
    const [model, shown] = r.drawn
    // The model first, into a float target in linear colour: nothing clipped or rounded before the curve.
    expect(model.what).toBe(scene)
    expect(model.into!.texture.type).toBe(THREE.HalfFloatType)
    expect(model.into!.texture.colorSpace).toBe(THREE.NoColorSpace)
    expect(model.into!.samples).toBe(4)
    // Then that, through the curve, the exposure and sRGB the canvas uses.
    const pass = passOf(shown)
    expect(pass.uniforms.tDiffuse.value).toBe(model.into!.texture)
    expect(pass.defines).toEqual({ ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '' })
    expect(pass.uniforms.toneMappingExposure.value).toBe(1.1)
    // Into plain bytes, with no second sRGB step on the way in; those are what is read back.
    expect(shown.into).not.toBe(model.into)
    expect(shown.into!.texture.type).toBe(THREE.UnsignedByteType)
    expect(shown.into!.texture.colorSpace).toBe(THREE.NoColorSpace)
    expect(r.read).toEqual([shown.into])
    // And the canvas is drawn to again after.
    expect(r.target()).toBeNull()
  })

  it('follows the renderer’s own look, whatever it is', () => {
    const r = pretendRenderer({ toneMapping: THREE.NoToneMapping, toneMappingExposure: 1, outputColorSpace: THREE.LinearSRGBColorSpace })
    modelPixels(r.gl, new THREE.Scene(), new THREE.PerspectiveCamera(), 4, 4)
    const pass = passOf(r.drawn[1])
    expect(pass.defines).toEqual({})
    expect(pass.uniforms.toneMappingExposure.value).toBe(1)
  })

  it('on a GPU that can’t draw into a float target, is drawn straight in sRGB and read, so it isn’t blank', () => {
    const r = pretendRenderer({}, false)
    const scene = new THREE.Scene()
    expect(modelPixels(r.gl, scene, new THREE.PerspectiveCamera(), 40, 30)).toHaveLength(40 * 30 * 4)
    expect(r.drawn).toHaveLength(1)
    const [model] = r.drawn
    expect(model.what).toBe(scene)
    expect(model.into!.texture.type).toBe(THREE.UnsignedByteType)
    expect(model.into!.texture.colorSpace).toBe(THREE.SRGBColorSpace)
    expect(model.into!.samples).toBe(4)
    expect(r.read).toEqual([model.into])
    expect(r.target()).toBeNull()
  })
})
