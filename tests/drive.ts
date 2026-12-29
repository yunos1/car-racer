import { pilot } from './pilot'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { cars, defaultTune, angle, clamp, maps } from '../src/data'
import { Vehicle, dt, empty } from '../src/vehicle'
import { Course, surfaces } from '../src/course'
await R.init()
const road = new Course()
const car = new Vehicle(road, cars[0], defaultTune(cars[0]))
for (let i = 0; i < 600; i++) car.step(empty)
assert.equal(car.speed, 0)
const metrics: { distance: number; max: number; yaw: number }[] = []
for (const s of [0, 1, 2, 3, 4, 5, 6, 7]) {
  car.tires.fit(1)
  car.lockedSurface = s
  car.reset(0, 0, 22.22)
  let distance = 0,
    max = 0
  for (let i = 0; i < 2000 && car.speed > 0.4; i++) {
    car.step({ ...empty, brake: 1 })
    distance += car.speed * dt
    max = Math.max(max, Math.abs(car.wheels[0].vel))
  }
  car.tires.fit(1)
  car.reset(0, 0, 22.22)
  for (let i = 0; i < 120; i++) car.step({ ...empty, steer: 0.85 })
  metrics.push({ distance, max, yaw: car.yaw })
  console.log(
    surfaces[s].name,
    '80-1 km/h',
    distance.toFixed(1),
    'm, peak damper',
    max.toFixed(3),
    'm/s, yaw',
    car.yaw.toFixed(2),
    'rad/s',
  )
}
assert(
  metrics[5].distance > metrics[6].distance * 1.5 && metrics[6].distance > metrics[0].distance * 1.6,
)
assert(metrics[0].yaw > metrics[6].yaw && metrics[6].yaw > metrics[5].yaw)
assert(metrics[6].max > metrics[0].max && metrics[0].max > metrics[5].max)
car.dispose()
for (const c of cars) {
  const v = new Vehicle(road, c, defaultTune(c))
  v.lockedSurface = 0
  for (let j = 0; j < 600; j++) v.step({ ...empty, gas: 1 })
  console.log(c.name, '5s', v.kph.toFixed(1), v.gear, v.rpm, v.point.d)
  assert(v.kph > 50)
  v.dispose()
}
for (const [id, m] of maps.entries())
  for (const reverse of [false, true]) {
    const track = new Course(id, reverse),
      v = new Vehicle(track, cars[1], { ...defaultTune(cars[1]), tire: [0, 2, 3, 4, 0][id] })
    let sum = 0,
      hits = 0,
      worst = 0,
      duration = 0
    for (let i = 0; i < 36000 && sum < track.length; i++) {
      const p = v.point,
        q = track.at(p.s + 5 + v.speed * 0.55)
      const err = angle(Math.atan2(q.x - v.pose.x, v.pose.z - q.z) - v.pose.h)
      v.step(pilot(v))
      if (i === 35999)
        console.log(
          'stuck',
          p,
          v.speed,
          v.pose.h,
          err,
          v.gas,
          v.wheels.map((w) => w.slip),
        )
      track.update(dt)
      sum +=
        v.point.s -
        p.s +
        (p.s - v.point.s > track.length * 0.5
          ? track.length
          : v.point.s - p.s > track.length * 0.5
            ? -track.length
            : 0)
      worst = Math.max(worst, Math.abs(v.point.d))
      if (v.impact) hits++
      duration += dt
    }
    assert(sum >= track.length && hits === 0)
    console.log(
      m.name,
      reverse ? 'reverse' : 'forward',
      'pilot',
      duration.toFixed(1),
      's',
      sum.toFixed(0),
      'm, max offset',
      worst.toFixed(1),
      'contacts',
      hits,
    )
    v.dispose()
  }
