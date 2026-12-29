import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Rig } from '../src/camera'
import { Course } from '../src/course'
import { angle, cars, defaultTune, views } from '../src/data'
import { prefs } from '../src/save'
import { Vehicle, dt, interpolate } from '../src/vehicle'
import { pilot } from './pilot'

const road = new Course()
const v = new Vehicle(road, cars[0], defaultTune(cars[0]))
const delta = 1 / 60
const center = new Vector3()
const forward = new Vector3()
let maxYaw = 0, maxPitch = 0, maxX = 0, maxY = 0
const direction = (rig: Rig) => {
  rig.cam.getWorldDirection(forward)
  return { h: Math.atan2(forward.x, -forward.z), pitch: Math.asin(forward.y) }
}
for (const view of views.keys()) {
  prefs.view = view
  const rig = new Rig()
  const cam = rig.cam
  v.reset(0)
  rig.follow(v, v.pose, 0)
  const eyes = cam.position.clone(), rotation = cam.quaternion.clone()
  for (let i = 0; i < 60; i++) {
    // Braking, a bump, and body roll must not rock or zoom the camera.
    v.ax = i % 2 ? -10 : 10
    v.speed = i % 2 ? 60 : 0
    const bounce = (i % 2 ? -1 : 1) * 0.09
    rig.follow(v, { ...v.pose, pitch: bounce, roll: bounce, y: v.pose.y + bounce }, delta)
    assert.equal(cam.fov, view < 2 ? prefs.cockpit : prefs.chase)
    assert(cam.position.distanceTo(eyes) < 1e-6)
    assert(cam.quaternion.angleTo(rotation) < 1e-6)
  }
  // A barrier can instantly straighten the heading. The camera must not snap.
  let previous = direction(rig)
  const turn = { ...v.pose, h: v.pose.h + 1.22 }
  for (let i = 0; i < 100; i++) {
    rig.follow(v, turn, delta)
    const current = direction(rig)
    assert(Math.abs(angle(current.h - previous.h)) <= delta * 1.56)
    previous = current
  }
  assert(Math.abs(angle(previous.h - turn.h)) < 0.001)
  // Crossing the +/- pi boundary should rotate the short way, even at low FPS.
  rig.last = -1
  rig.follow(v, { ...turn, h: Math.PI - 0.02 }, 0)
  for (let i = 0; i < 12; i++) {
    rig.follow(v, { ...turn, h: -Math.PI + 0.02 }, 0.12)
    assert(Math.abs(direction(rig).h) > Math.PI - 0.021)
  }
}

for (let map = 0; map < 5; map++) {
  const r = new Course(map, !!(map % 2))
  const driver = new Vehicle(r, cars[0], defaultTune(cars[0]))
  const rig = new Rig()
  rig.cam.aspect = 16 / 9
  prefs.view = 2
  let progress = 0, previous = direction(rig), jumps = 0
  for (let i = 0; i < 22000 && progress < r.length; i++) {
    const s = driver.point.s
    driver.step(pilot(driver, 19))
    r.update(dt)
    progress += (driver.point.s - s + r.length * 1.5) % r.length - r.length * 0.5
    if (!jumps && progress > 50) jumps += +driver.triggerJump()
    if (i % 2) continue
    const p = interpolate(driver.prev, driver.pose, 0.5)
    rig.follow(driver, p, delta)
    const next = direction(rig)
    if (i > 0) {
      maxYaw = Math.max(maxYaw, Math.abs(angle(next.h - previous.h)) / delta)
      maxPitch = Math.max(maxPitch, Math.abs(next.pitch - previous.pitch) / delta)
    }
    previous = next
    const cam = rig.cam
    cam.updateMatrixWorld()
    assert(Math.abs(cam.matrixWorld.elements[1]) < 1e-7, 'horizon rolled')
    center.set(p.x, p.y + 0.7, p.z).project(cam)
    maxX = Math.max(maxX, Math.abs(center.x))
    maxY = Math.max(maxY, Math.abs(center.y))
  }
  assert(progress >= r.length && jumps === 1)
}
console.log('Five views and five laps, peak rad/s and projected car center', { maxYaw, maxPitch, maxX, maxY })
assert(maxYaw < 1.56 && maxPitch < 0.41 && maxX < 0.55 && maxY < 0.65)

// Real wall contacts and handbrake turns at a narrow field of view.
for (const view of [2, 3, 4]) {
  prefs.view = view
  prefs.chase = 55
  const rig = new Rig()
  rig.cam.aspect = 4 / 3
  v.reset(0, 0, 25)
  let impacts = 0, highest = 0
  for (let i = 0; i < 3000; i++) {
    v.drifting = i > 1500
    const phase = i % 420
    const input = { gas: 1, brake: 0, steer: phase < 110 ? 1 : phase < 170 ? -1 : 0,
      hand: phase > 35 && phase < 90 }
    for (let n = 0; n < 2; n++) {
      v.step(input)
      if (v.impact) impacts++
    }
    rig.follow(v, v.pose, delta)
    const cam = rig.cam
    const rear = road.locate(cam.position.x, cam.position.z, v.point.s)
    highest = Math.max(highest, cam.position.y - road.at(rear.s, rear.d, v.point.path).y)
    cam.updateMatrixWorld()
    center.set(v.pose.x, v.pose.y + 0.7, v.pose.z).project(cam)
    assert(Math.abs(center.x) < 0.85 && Math.abs(center.y) < 0.85)
  }
  assert(impacts > 0 && highest <= 5.001)
  console.log(views[view], 'contacts', impacts, 'max clearance', highest.toFixed(2))
}
