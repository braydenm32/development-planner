// The 3D view's first build is readied a few materials at a time (src/look/warmUp.ts).

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { drawnGroups } from '../warmUp'

describe('readying the 3D view a piece at a time', () => {
  it('groups what is drawn by its materials, and leaves out what is hidden', () => {
    const scene = new THREE.Scene()
    const box = new THREE.BoxGeometry()
    const brick = new THREE.MeshStandardMaterial()
    const glass = new THREE.MeshPhysicalMaterial()
    const a = new THREE.Mesh(box, brick)
    const b = new THREE.Mesh(box, brick)
    const c = new THREE.Mesh(box, glass)
    const house = new THREE.Group()
    house.add(a, b, c)
    const hidden = new THREE.Group()
    hidden.visible = false
    hidden.add(new THREE.Mesh(box, new THREE.MeshStandardMaterial()))
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial())
    scene.add(house, hidden, line, new THREE.AmbientLight())
    const groups = drawnGroups(scene)
    expect(groups).toHaveLength(3)
    expect(groups).toContainEqual([a, b])
    expect(groups).toContainEqual([c])
    expect(groups).toContainEqual([line])
  })
})
