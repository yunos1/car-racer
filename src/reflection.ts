import * as T from 'three'
import type { Landscape } from './landscape'

// Reflect the driving camera across the water plane. The reduced-resolution
// pass omits the cars, HUD and submerged objects and never renders itself.
export class LakeReflection {
  target = new T.WebGLRenderTarget(512, 288, { depthBuffer: true })
  mirror = new T.PerspectiveCamera()
  clip = [new T.Plane(new T.Vector3(0, 1, 0), -0.035)]
  last = new T.Vector3(Infinity, 0, 0)
  direction = new T.Vector3()
  frames = 0
  detail = 0
  previous?: Landscape
  update(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    land: Landscape,
    tunnel: boolean,
  ) {
    const uniform = land.sea.material.uniforms
    uniform.reflected.value = 0
    if (this.detail === 2 || !land.quality || camera.position.y < 0.22 || tunnel) {
      this.previous = undefined
      return
    }
    const view = camera.getWorldDirection(new T.Vector3())
    const mirror = this.mirror,
      source = camera.projectionMatrix.elements,
      cached = mirror.projectionMatrix.elements
    if (
      this.previous !== land ||
      ++this.frames >= (this.detail ? 7 : 4) ||
      cached[8] !== -source[8] ||
      cached[9] !== source[9] ||
      Math.abs(cached[0] - source[0]) > 0.035 ||
      Math.abs(cached[5] - source[5]) > 0.035 ||
      camera.position.distanceToSquared(this.last) > 4 ||
      view.dot(this.direction) < 0.9995
    ) {
      this.frames = 0
      this.previous = land
      this.last.copy(camera.position)
      this.direction.copy(view)
      mirror.position.copy(camera.position)
      mirror.position.y *= -1
      view.y *= -1
      mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion)
      mirror.up.y *= -1
      mirror.lookAt(view.add(mirror.position))
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      // Reflecting both forward and up reverses the camera's right axis.
      // Mirror the horizontal lens shift too, including in the showroom.
      mirror.projectionMatrix.elements[8] *= -1
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
      mirror.updateMatrixWorld()
      uniform.reflectVP.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      const hidden = scene.children.filter((o) => o.visible && o !== land.group)
      const bg = land.sky.position.clone(),
        target = renderer.getRenderTarget(),
        planes = renderer.clippingPlanes
      try {
        for (const o of hidden) o.visible = false
        land.sea.visible = false
        for (const m of land.skipReflection) m.visible = false
        land.sky.position.copy(mirror.position)
        renderer.clippingPlanes = this.clip
        renderer.setRenderTarget(this.target)
        renderer.render(scene, mirror)
      } finally {
        renderer.setRenderTarget(target)
        renderer.clippingPlanes = planes
        land.sky.position.copy(bg)
        land.sea.visible = true
        for (const m of land.skipReflection) m.visible = true
        for (const o of hidden) o.visible = true
      }
    }
    uniform.reflection.value = this.target.texture
    uniform.reflected.value = 1
  }
}
