import * as T from 'three'
import { angle, clamp } from './data'
import { prefs } from './save'
import type { Pose, Vehicle } from './vehicle'
import { V } from './art'
export class Rig {
  cam = new T.PerspectiveCamera(60, 1, 0.045, 1800)
  h = 0
  velocity = 0
  last = -1
  phase = 1
  start = new V()
  q = new T.Quaternion()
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
    if (cam.view) cam.clearViewOffset()
    const shake = prefs.reduce ? 0 : prefs.shake / 100
    if (this.last < 0) {
      this.h = p.h
      this.velocity = 0
    }
    if (this.last !== mode) {
      this.start.copy(cam.position)
      this.q.copy(cam.quaternion)
      this.phase = this.last < 0 || prefs.reduce ? 1 : 0
      this.last = mode
    }
    const origin = new V(p.x, p.y, p.z)
    // Analytic critically damped spring. Slow frames no longer leave the
    // chase camera several steering inputs behind the car.
    const lag = Math.min(0.25, dt)
    const error = angle(this.h - p.h)
    const rate = 16
    const decay = Math.exp(-rate * lag)
    const change = (this.velocity + rate * error) * lag
    this.h = p.h + (error + change) * decay
    this.velocity = (this.velocity - rate * change) * decay
    const slope = v.point.grade * Math.cos(p.h - v.point.h)
    const pitch = (p.pitch - slope) * shake + v.ax * 0.0023 * shake
    cam.fov =
      mode <= 1 ? prefs.cockpit : Math.min(85, prefs.chase + clamp(v.speed / 58) * shake * 5)
    if (mode < 2) {
      const basis = new T.Quaternion().setFromEuler(new T.Euler(p.pitch, -p.h, p.roll, 'YXZ'))
      cam.position
        .copy(
          mode
            ? new V(0, v.car.name === 'Dune T6' ? 1.243 : 1.082, -0.911)
            : new V(-0.31, 1.166, 0.141),
        )
        .applyQuaternion(basis)
        .add(origin)
      cam.rotation.set(
        (mode ? -0.118 : -0.119) + v.point.grade * Math.cos(v.point.h - p.h) + pitch * 0.29,
        -p.h,
        p.roll * 0.52 * shake,
        'YXZ',
      )
    } else if (mode < 4) {
      const back = (mode === 2 ? 5.37 : 8.52) + Math.max(0, v.car.len - 4.44) * 0.71
      const pos = new V(0, (mode === 2 ? 2.32 : 3.68) - slope * back, back)
        .applyAxisAngle(new V(0, 1, 0), -this.h)
        .add(origin)
      const terrain = v.road.locate(pos.x, pos.z, v.point.s)
      const [lo, hi] = v.road.bounds(terrain.s, v.point.path)
      pos.y = Math.max(v.road.at(terrain.s, terrain.d, v.point.path).y + 1.42, pos.y)
      if (terrain.d < lo || terrain.d > hi) {
        const safe = v.road.at(terrain.s, clamp(terrain.d, lo + 0.25, hi - 0.25))
        pos.x = safe.x
        pos.z = safe.z
      }
      cam.position.copy(pos)
      cam.position.y += pitch * 0.35
      cam.lookAt(
        origin
          .clone()
          .add(
            new V(0, 0.69 + slope * 3 + pitch * 0.5, -2.7).applyAxisAngle(new V(0, 1, 0), -this.h),
          ),
      )
      cam.rotateZ(v.pose.roll * shake * 0.44)
    } else if (mode === 4) {
      const point = v.road.line(Math.floor((v.point.s + 8) / 36) * 36 + 28, v.point.path, 3)
      cam.position.set(point.x, point.y + 3.6, point.z)
      cam.lookAt(p.x, p.y + 0.64, p.z)
      cam.fov = clamp(550 / cam.position.distanceTo(origin), 21, 69)
    } else {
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
    }
    this.phase = Math.min(1, this.phase + dt / 0.3)
    if (this.phase < 1) {
      const t = 1 - this.phase ** 2 * (3 - 2 * this.phase)
      cam.position.lerp(this.start, t)
      cam.quaternion.slerp(this.q, t)
    }
    cam.updateProjectionMatrix()
  }
}
