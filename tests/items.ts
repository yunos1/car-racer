import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { achievements } from '../src/achievements'
import { cars, defaultTune } from '../src/data'
import { Course } from '../src/course'
import { empty, Vehicle, dt } from '../src/vehicle'

await R.init()
assert(achievements.length >= 30)
assert.equal(new Set(achievements.map((a) => a.id)).size, achievements.length)
for (let id = 0; id < 5; id++) {
  const road = new Course(id)
  assert.equal(road.trackItems.length, 6)
  assert.equal(road.trackItems.filter((item) => item.kind === 'boost').length, 3)
  assert.equal(road.trackItems.filter((item) => item.kind === 'jump').length, 3)
  for (const item of road.trackItems) assert(road.containsItem(item, item.s, item.d))
}
const road = new Course()
const v = new Vehicle(road, cars[0], defaultTune(cars[0]))
v.reset(0, 0, 16)
assert(v.triggerJump())
for (let i = 0; i < 240; i++) v.step(empty)
assert(v.lastJumpAirTime > 0.4)
const before = Math.hypot(v.body.linvel().x, v.body.linvel().z)
v.applyBoost(5)
assert(Math.hypot(v.body.linvel().x, v.body.linvel().z) > before + 4)
v.dispose()
console.log('achievements, boost pads and jump pads OK')
