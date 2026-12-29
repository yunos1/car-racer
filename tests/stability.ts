import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Rig } from '../src/camera'
import { Course } from '../src/course'
import { angle, cars, defaultTune, views } from '../src/data'
import { prefs } from '../src/save'
import { Vehicle } from '../src/vehicle'

const road = new Course()
assert.equal(prefs.levelHorizon, true)
const v = new Vehicle(road, cars[0], defaultTune(cars[0]))
const dir = new Vector3()
function heading(rig: Rig) {
  rig.cam.getWorldDirection(dir)
  return Math.atan2(dir.x, -dir.z)
}

// At speed, successive left/right taps should move the car within the
// frame instead of sweeping the whole scene. Isolate each input axis.
let pan = 0, sway = 0, lift = 0, pitch = 0, lock = 0
for (const fps of [30, 60, 120]) {
  for (const view of views.keys()) {
    prefs.view = view
    prefs.reduce = false
    v.reset(14, 0, 22)
    const rig = new Rig()
    const dt = 1 / fps, { pose: p } = v
    rig.follow(v, p, 0)
    const initial = heading(rig)
    for (let i = 1; i <= fps * 3; i++) {
      const wave = Math.sin(2 * Math.PI * 3 * i / fps)
      rig.follow(v, { ...p, h: p.h + 0.08 * wave }, dt)
      if (i > fps) pan = Math.max(pan, Math.abs(angle(heading(rig) - initial)))
    }
    rig.last = -1
    rig.follow(v, p, 0)
    const origin = rig.cam.position.clone()
    for (let i = 1; i <= fps * 2; i++) {
      const side = i % 2 ? 0.06 : -0.06
      rig.follow(v, { ...p, x: p.x + side * Math.cos(p.h), z: p.z + side * Math.sin(p.h) }, dt)
      sway = Math.max(sway, rig.cam.position.distanceTo(origin))
    }
    rig.last = -1
    rig.follow(v, p, 0)
    for (let i = 0; i < fps * 2; i++) {
      const t = i / fps
      v.jumpOffset = Math.max(0, 7.2 * t - 4.905 * t * t)
      rig.follow(v, { ...p, y: p.y + v.jumpOffset }, dt)
      lift = Math.max(lift, Math.abs(rig.cam.position.y - origin.y))
    }
  }
}

// Changing gradient, a split, the finish seam and a jump. With reduced
// motion the vertical angle stays fixed even while the camera climbs.
for (const [level, reduce] of [[true, false], [false, true], [false, false]]) for (const view of views.keys()) {
  prefs.levelHorizon = level
  prefs.reduce = reduce
  prefs.view = view
  const rig = new Rig()
  v.reset(0)
  rig.follow(v, v.pose, 0)
  const initial = rig.cam.getWorldDirection(dir).y
  for (let s = 0; s < road.length + 10; s += 0.5) {
    v.reset(s, road.lane(s, 'ridge'), 30)
    rig.follow(v, v.pose, 1 / 60)
    const y = rig.cam.getWorldDirection(dir).y
    const tilt = Math.abs(Math.asin(y) - Math.asin(initial))
    if (level || reduce) lock = Math.max(lock, tilt)
    else pitch = Math.max(pitch, tilt)
  }
}
console.log('Peak camera motion across all views (radians, metres)', { pan, sway, lift, pitch, lock })
assert(pan < 0.012 && sway < 0.022 && lift < 1e-6)
assert(pitch > 0.04 && pitch < 0.12 && lock < 1e-6)

// A fixed horizon must leave room for the tallest roof, even at the
// narrowest supported lens angle. Exercise every jump in both directions.
prefs.levelHorizon = true
prefs.reduce = false
prefs.chase = 55
const tall = cars.find(c => c.name === 'Dune T6')!
const roof = new Vector3()
let jumps = 0, highest = 0
for (const map of [0, 1, 2, 3, 4]) for (const reverse of [false, true]) {
  const r = new Course(map, reverse)
  const car = new Vehicle(r, tall, defaultTune(tall))
  for (const view of [2, 3, 4]) for (const item of r.trackItems) {
    if (item.kind !== 'jump') continue
    prefs.view = view
    const rig = new Rig()
    rig.cam.aspect = 4 / 3
    for (let i = -30; i <= 100; i++) {
      const t = i / 60
      car.reset(item.s + 27 * t, 0, 27)
      car.jumpOffset = Math.max(0, 7.2 * t - 4.905 * t * t)
      const p = car.pose
      p.y += car.jumpOffset
      rig.follow(car, p, 1 / 60)
      rig.cam.updateMatrixWorld()
      roof.set(p.x, p.y + tall.roof, p.z).project(rig.cam)
      highest = Math.max(highest, roof.y)
      assert(Math.abs(roof.x) < 0.8 && Math.abs(roof.y) < 0.92)
    }
    jumps++
  }
}
assert.equal(jumps, 90)
console.log('Narrow lens jump sequences', jumps, 'highest roof', highest)
