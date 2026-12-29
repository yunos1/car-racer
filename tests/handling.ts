import assert from 'node:assert/strict'
import { angle, cars, defaultTune, MODE_DRIFT, MODE_FREE, MODE_STUNT, raceModes, settings } from '../src/data'
import { Course, surfaces } from '../src/course'
import { Race } from '../src/race'
import { save } from '../src/save'
import { empty, Vehicle } from '../src/vehicle'
import { Forecast, SUNNY } from '../src/weather'

let cases = 0
const road = new Course()
for (const car of cars) {
  for (let id = 0; id < surfaces.length; id++) {
    for (const sensitivity of [1, settings.sensitivity / 100]) {
      const v = new Vehicle(road, car, { ...defaultTune(car), esc: 0, tcs: 0 })
      v.lockedSurface = id
      v.sensitivity = sensitivity
      v.reset(0, 0, 20)
      for (const steer of [-1, 1]) {
        for (let i = 0; i < 12; i++) {
          v.step({ ...empty, gas: 1, steer })
          assert.equal(v.side, 0)
          if (i === 3) assert(v.yaw * steer > 0, 'direction must reverse in 33 ms')
          assert.equal(v.skid, 0)
          assert(v.wheels.every(w => Math.abs(w.slip) <= 0.091))
        }
        assert(v.steer * steer > 0.7)
      }
      for (let i = 0; i < 16; i++) v.step(empty)
      assert.equal(v.steerAngle, 0)
      assert.equal(v.yaw, 0)
      const heading = v.pose.h
      for (let i = 0; i < 20; i++) v.step({ ...empty, brake: 1 })
      assert(Math.abs(angle(v.pose.h - heading)) < 1e-6)
      assert.equal(v.side, 0)
      cases++
    }
  }
}
for (const mode of raceModes) {
  save.mode = mode
  const race = new Race(0, 4)
  assert.equal(race.v.drifting, mode === MODE_DRIFT || mode === MODE_STUNT)
}
for (const mode of [0, 2, 3, MODE_FREE]) {
  const f = new Forecast(mode, SUNNY, road.length, 0)
  const changes = f.upcoming(0, 40)
  for (let i = 0; i < changes.length; i++) {
    const spacing = changes[i].at - (changes[i - 1]?.at ?? 0)
    assert(spacing >= (mode === MODE_FREE ? 120 : 60))
  }
}
const rally = new Forecast(1, SUNNY, road.length, 0)
assert.equal(rally.upcoming(0).length, 1)
assert.equal(rally.upcoming(0)[0].at, road.length * 0.84 * 0.55)
console.log(cases, 'car, surface and sensitivity combinations: no sliding, responsive turn, release and forecast OK')
