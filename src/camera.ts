import * as T from 'three'
import { angle, clamp } from './data'
import { prefs } from './save'
import type { Pose, Vehicle } from './vehicle'
import { V } from './art'

// Closed-form critical damping, with bounded travel for sudden heading
// corrections at barriers. No frame-count dependence or spring overshoot.
class Follower {
  value = 0
  private speed = 0
  step(target: number, dt: number, rate: number, limit: number, reset: boolean) {
    if (reset) {
      this.speed = 0
      return (this.value = target)
    }
    const error = clamp(this.value - target, -2 * limit / rate, 2 * limit / rate)
    const decay = Math.exp(-rate * dt)
    const change = (this.speed + rate * error) * dt
    this.speed = clamp((this.speed - rate * change) * decay, -limit, limit)
    this.value += clamp((error + change) * decay - error, -limit * dt, limit * dt)
    return this.value
  }
}

export class Rig {
  cam = new T.PerspectiveCamera(60, 1, 0.045, 1800)
  last = -1
  private yaw = new Follower()
  private incline = new Follower()
  private lift = new Follower()
  private offset = new Follower()
  private focus = new V()
  // Interior, mirrors and camera share one stabilized frame.
  cabin: Pose = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, h: 0 }
  photoYaw = 0.86
  photoY = 0.25
  distance = 6.7
  showcase(y: number, garage: boolean, rotation: number) {
    const cam = this.cam,
      a = 0.91 + rotation
    cam.position.set(Math.sin(a) * 7.38, y + 1.76, Math.cos(a) * 7.38)
    cam.lookAt(0, y + 0.94, 0)
    cam.fov = clamp((34 * 1.68) / cam.aspect, 30, 62)
    cam.setViewOffset(
      innerWidth,
      innerHeight,
      innerWidth * (garage ? 0.171 : -0.162),
      innerHeight * (garage ? 0.015 : -0.064),
      innerWidth,
      innerHeight,
    )
    cam.updateProjectionMatrix()
    this.last = -1
  }
  follow(v: Vehicle, p: Pose, dt: number, photo = false) {
    const cam = this.cam,
      mode = photo ? 5 : prefs.view
    if (cam.view?.enabled) cam.clearViewOffset()
    const reset = this.last < 0 || this.last === 5
    const switchView = mode !== this.last
    this.last = mode
    if (photo) {
      const origin = new V(p.x, p.y, p.z)
      const l = this.distance * Math.cos(this.photoY)
      cam.position
        .set(
          Math.sin(this.photoYaw) * l,
          Math.sin(this.photoY) * this.distance + 0.62,
          Math.cos(this.photoYaw) * l,
        )
        .add(origin)
      const ground = v.road.locate(cam.position.x, cam.position.z, v.point.s)
      cam.position.y = Math.max(cam.position.y, ground.y + 1)
      cam.lookAt(p.x, p.y + 0.62, p.z)
      cam.fov = 42
      cam.updateProjectionMatrix()
      return
    }

    dt = clamp(dt, 0, 0.25)
    const { road, point } = v
    // Sample the interpolated position, not the last 120 Hz physics tick.
    // Span several mesh segments so a change of grade cannot kick the horizon.
    const { s, d } = road.locate(p.x, p.z, point.s)
    const { path } = point
    const a = road.at(s - 8, d, path), b = road.at(s + 8, d, path)
    const dx = b.x - a.x, dz = b.z - a.z
    // Bias small steering corrections toward the local road tangent. Fade
    // the bias out for deliberate turns, slides and driving the wrong way.
    const relative = angle(p.h - Math.atan2(dx, -dz))
    const alignment = clamp((0.65 - Math.abs(relative)) / 0.5)
    const reduced = prefs.reduce
    const target = p.h - relative * alignment ** 2 * (reduced ? 0.8 : 0.63)
    const heading = reset ? target : this.yaw.value + angle(target - this.yaw.value)
    const h = this.yaw.step(heading, dt, reduced ? 8 : 10.5, reduced ? 0.9 : 1.15, reset)
    const sin = Math.sin(h), cos = Math.cos(h)
    // Only filter lateral travel. Delaying longitudinal motion makes the
    // car grow and shrink in the frame when braking or hitting a barrier.
    const across = (this.focus.x - p.x) * cos + (this.focus.z - p.z) * sin
    const lag = reset ? 0 : clamp(across * Math.exp(-dt * 10), -0.42, 0.42)
    const focus = this.focus.set(p.x + lag * cos, 0, p.z + lag * sin)
    const grade = (b.y - a.y) * (dx * sin - dz * cos) / Math.max(1, dx * dx + dz * dz)
    const slope = this.incline.step(clamp(Math.atan(grade), -0.32, 0.32), dt, 9, 0.32, reset)
    const locked = prefs.levelHorizon || reduced
    const tilt = locked ? 0 : clamp(slope * 0.46, -0.11, 0.11)
    const jump = this.lift.step(locked ? 0 : v.jumpOffset, dt, 9, 5, reset)
    const height = road.at(s, d, path).y + v.tune.height * 0.01
    cam.fov = mode < 2 ? prefs.cockpit : prefs.chase

    if (mode < 2) {
      const y = height + jump * 0.22
      Object.assign(this.cabin, { x: focus.x, y, z: focus.z, h, pitch: tilt })
      cam.rotation.set(tilt, -h, 0, 'YXZ')
      if (mode) cam.position.set(0, v.car.name === 'Dune T6' ? 1.243 : 1.082, -0.911)
      else cam.position.set(-0.31, 1.166, 0.141)
      cam.position.applyQuaternion(cam.quaternion)
      cam.position.x += focus.x
      cam.position.y += y
      cam.position.z += focus.z
      cam.rotateX(-0.119)
    } else {
      // Leave room above tall cars at the apex of a jump. This offset
      // depends only on the saved lens angle, never on speed or airtime.
      const near = 5.8 + Math.max(0, 65 - cam.fov) * 0.14
      const back = (mode === 2 ? near : mode === 3 ? 8.52 : 7.5) +
        Math.max(0, v.car.len - 4.44) * 0.71
      const up = mode === 2 ? 2.5 : mode === 3 ? 3.68 : 4.4
      const x = focus.x - sin * back, z = focus.z + cos * back
      const rear = road.locate(x, z, s)
      const [lo, hi] = road.bounds(rear.s, path)
      // Ease away from barriers without steering the camera toward the car.
      // A lookAt from a clamped position caused rapid left/right horizon swings.
      const shift = clamp(rear.d, lo + 0.65, hi - 0.65) - rear.d
      const side = this.offset.step(clamp(shift, -back * 0.32, back * 0.32), dt, 12, 5, switchView)
      const ground = road.at(rear.s, rear.d, path).y
      // Let the car rise in frame on jumps. Stay under the timing gantries.
      const rise = jump * (mode === 2 ? 0.21 : mode === 3 ? 0.14 : 0.08)
      const y = clamp(height + up - tilt * back + rise, ground + 1.45, ground + 5)
      cam.position.set(x + side * Math.cos(rear.h), y, z + side * Math.sin(rear.h))
      cam.rotation.set(Math.atan2(0.69 - up, back + 2.7) + tilt, -h, 0, 'YXZ')
    }
    cam.updateProjectionMatrix()
  }
}
