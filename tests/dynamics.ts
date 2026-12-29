import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { cars, defaultTune, clamp, angle } from '../src/data'
import { Vehicle, dt, empty } from '../src/vehicle'
import { Course } from '../src/course'
import { pilot } from './pilot'
await R.init()
const r = new Course()
for (const i of [0, 1, 3, 5]) {
  for (const assist of [0, 2]) {
    const car = cars[i],
      v = new Vehicle(r, car, { ...defaultTune(car), esc: assist, tcs: assist, abs: assist })
    v.reset(0, 0, 18)
    let worst = 0
    for (let j = 0; j < 240; j++) {
      v.step({ ...empty, steer: j < 79 ? 0.57 : j < 145 ? -0.73 : 0, gas: 0.4, hand: j > 27 && j < 66 })
      worst = Math.max(worst, Math.abs(Math.atan2(v.side, v.forward)))
    }
    if (assist === 2) assert(worst < 1 && Math.abs(v.side) < 0.5)
    else assert(worst > 1)
    console.log(
      'slide',
      car.name,
      assist,
      (worst * 57.3).toFixed(1),
      'end',
      v.kph.toFixed(),
      v.side.toFixed(2),
      v.pose.h.toFixed(2),
    )
    v.reset(0)
    for (let j = 0; j < 480; j++) v.step({ ...empty, gas: 1 })
    console.log(
      'launch',
      v.kph.toFixed(),
      v.wheels.map((w) => w.slip.toFixed(2)),
    )
    v.dispose()
  }
}
for (const i of [0, 1, 2, 3, 4]) {
  const road = new Course(i),
    v = new Vehicle(road, cars[0], defaultTune(cars[0]))
  v.reset(0)
  let distance = 0,
    hits = 0
  for (let j = 0; j < 23000 && distance < road.length; j++) {
    const old = v.point.s
    v.step(pilot(v, 18))
    distance +=
      v.point.s -
      old +
      (old - v.point.s > road.length * 0.5
        ? road.length
        : v.point.s - old > road.length * 0.5
          ? -road.length
          : 0)
    if (v.impact) hits++
  }
  assert(distance >= road.length)
  console.log('street tire', i, distance.toFixed(), hits, v.point.d.toFixed(2), v.kph.toFixed())
  v.reset(0)
  for (let j = 0; j < 900; j++) v.step({ ...empty, gas: 1 })
  console.log(
    'wall',
    i,
    v.kph.toFixed(),
    v.point.d.toFixed(1),
    angle(v.pose.h - v.point.h).toFixed(2),
    v.speed.toFixed(1),
  )
  v.dispose()
}
