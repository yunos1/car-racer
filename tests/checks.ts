import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { cars, defaultTune, type Tune } from '../src/data'
import { Course } from '../src/course'
import { empty, Vehicle, dt } from '../src/vehicle'
import { Race } from '../src/race'
import { save } from '../src/save'
await R.init()
function test(tune: Partial<Tune>, ground = 0, braking = false, model = 0) {
  const r = new Course(),
    c = cars[model],
    v = new Vehicle(r, c, { ...defaultTune(c), ...tune })
  v.lockedSurface = ground
  v.reset(0, 0, braking ? 26 : 13)
  let travel = 0,
    peak = 0
  for (let i = 0; i < 180; i++) {
    v.step({ ...empty, gas: braking ? 0 : 1, brake: +braking, steer: i < 30 ? 0.2 : 0 })
    travel += Math.abs(v.wheels[0].vel) * dt
    peak = Math.max(peak, Math.abs(v.wheels[0].slip))
  }
  const result = { speed: v.kph, travel, peak, height: v.pose.y, yaw: v.pose.h, rpm: v.rpm }
  v.dispose()
  return result
}
for (const [key, low, high, id, brake] of [
  ['tire', 0, 2, 5, true],
  ['height', -4, 9, 2, false],
  ['spring', 0, 100, 2, false],
  ['damping', 0, 100, 2, false],
  ['brake', 46, 76, 0, true],
  ['ratio', 83, 121, 0, false],
  ['aero', 0, 100, 0, true],
  ['abs', 0, 2, 0, true],
  ['tcs', 0, 2, 0, false],
  ['esc', 0, 2, 5, false],
] as const) {
  const a = test({ [key]: low }, id, brake),
    b = test({ [key]: high }, id, brake)
  const changes = Object.keys(a).map((k) =>
    Math.abs(a[k as keyof typeof a] - b[k as keyof typeof b]),
  )
  assert(
    changes.some((d) => d > 0.0001),
    key,
  )
  console.log(key, 'Δ km/h, m, slip, y, h, rpm', changes.map((x) => x.toFixed(3)).join(' '))
}
for (let i = 0; i < 5; i++) {
  const road = new Course(i, false, 0, true)
  const branchLength = (path: 'main' | 'cut') => {
    let sum = 0,
      prev = road.line(0, path)
    for (let s = 1; s < road.length; s++) {
      const p = road.line(s, path)
      sum += Math.hypot(p.x - prev.x, p.z - prev.z)
      prev = p
    }
    return sum
  }
  const inner = branchLength('cut'),
    outer = branchLength('main')
  console.log('fork', i, inner.toFixed(1), outer.toFixed(1))
  assert(inner < outer)
}
const r = new Course()
const v = new Vehicle(r, cars[0], defaultTune(cars[0]))
for (let i = 0; i < 220; i++) v.step({ ...empty, brake: 1 })
assert(v.forward < 0 && v.gear === 0)
for (let i = 0; i < 480; i++) v.step({ ...empty, gas: 1 })
assert(v.forward > 0 && v.gear > 0)
v.reset(0, 0, 10)
v.step({ ...empty, hand: true })
assert(v.wheels.slice(2).every((w) => w.omega === 0))
v.dispose()
function budget(pulse: boolean) {
  save.mode = 3
  save.map = 0
  save.car = 0
  const race = new Race()
  race.countdown = 0
  for (let i = 0; i < 1200; i++) {
    race.v.gas = pulse ? Number(i % 120 < 60) : 0.5
    race.v.speed = 18
    race.consume()
  }
  race.v.dispose()
  return race.energy
}
const smooth = budget(false),
  pulse = budget(true)
console.log('equal mean throttle, smooth vs pulses', smooth, pulse)
assert(smooth > pulse)
const a = new Race()
a.flow = 100
a.activate()
assert.equal(a.boost, 8)
for (let i = 0; i < 960; i++) a.rhythm(empty)
assert(a.boost < 1e-6)
a.v.dispose()
console.log('tuning, fork length, handbrake, reverse, energy and rhythm OK')
