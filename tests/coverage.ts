import { cars, defaultTune, wrap, maps } from '../src/data'
import { Vehicle, dt, empty } from '../src/vehicle'
import { Course } from '../src/course'
import { pilot } from './pilot'
import R from '@dimforge/rapier3d-compat'
await R.init()
let failures = 0
for (let i = 0; i < 5; i++)
  for (const reverse of [false, true]) {
    const r = new Course(i, reverse, maps[i].weathers[0])
    let max = 0
    for (const c of cars) {
      const v = new Vehicle(r, c, defaultTune(c))
      let s = 0
      for (let tick = 0; tick < 27000 && s < r.length; tick++) {
        const before = v.point.s
        v.step(pilot(v, 18))
        r.update(dt)
        s += wrap(v.point.s - before + r.length / 2, r.length) - r.length / 2
        max = Math.max(max, Math.abs(v.point.d))
      }
      if (s < r.length) {
        failures++
        console.log(
          'stalled',
          i,
          reverse,
          c.name,
          s.toFixed(),
          v.point.grade.toFixed(3),
          v.surface,
          v.wheels.map((w) => w.slip.toFixed(2)),
        )
      }
      v.dispose()
      r.ruts.clear()
    }
    console.log(maps[i].name, reverse ? 'reverse' : 'forward', 'max deviation', max.toFixed(1))
  }
console.log(60 - failures, '/ 60 stock car laps')
if (failures) process.exitCode = 1
