import assert from 'node:assert/strict'
import { cars, defaultTune, maps, MODE_ACADEMY, MODE_FREE, MODE_STORM } from '../src/data'
import { Course, BED, POOL } from '../src/course'
import { Race } from '../src/race'
import { save } from '../src/save'
import { dt, empty, Vehicle } from '../src/vehicle'
import { Forecast, CLOUD, DRIZZLE, STORM, FOG, CLEARING, SUNNY } from '../src/weather'
import { pilot } from './pilot'

const required = [SUNNY, CLOUD, DRIZZLE, STORM, CLEARING, FOG]
for (const map of maps) assert(required.every((id) => map.weathers.includes(id)))
const road = new Course()
const plan = new Forecast(2, SUNNY, road.length, 0)
const target = plan.project(road, 0, 560, 19)
const observed = new Set<number>()
let highest = 0,
  afterRain = 0
for (let i = 0; i < 560 / dt; i++) {
  const second = i * dt
  const id = plan.fronts[plan.index(second)].id
  observed.add(id)
  const before = [road.sky, road.wet, road.fog, road.cloud]
  road.weather = id
  road.update(dt)
  assert(
    [road.sky, road.wet, road.fog, road.cloud].every(
      (v, n) => v >= 0 && v <= 1 && Math.abs(v - before[n]) < 0.003,
    ),
  )
  highest = Math.max(highest, road.wet)
  if (id === CLEARING && road.sky === 0) afterRain = Math.max(afterRain, road.wet)
  if ((i + 1) % 120 === 0) assert(Math.abs(target[(i + 1) / 120] - road.wet) < 0.036)
}
assert(required.every((id) => observed.has(id)))
assert(highest > 0.95 && afterRain > 0.78 && road.wet === 0)
assert.equal(plan.upcoming(0)[0].id, CLOUD)
assert.equal(plan.upcoming(74)[0].at, 1)
assert.equal(plan.upcoming(75)[0].id, DRIZZLE)
assert.equal(new Forecast(MODE_ACADEMY, SUNNY, road.length, 0).upcoming(0).length, 0)
assert.equal(new Forecast(MODE_STORM, SUNNY, road.length, 0).upcoming(180).length, 0)

for (const reverse of [false, true]) {
  const course = new Course(0, reverse, CLEARING)
  const cross = course.step * 20
  const pass = () => {
    for (let x = cross - 4; x < cross + 4; x += 0.1) course.moisture(x, 1, 0, 0.2)
  }
  const initial = course.moisture(cross, 1, 0)
  pass()
  const once = course.moisture(cross, 1, 0)
  pass()
  pass()
  assert(once < initial && once > course.moisture(cross, 1, 0))
  assert(course.moisture(cross, 1, 0) < 0.1)
  assert.equal(course.moisture(cross, -2, 0), initial)
  assert.equal(course.moisture(cross + 10, 1, 0), initial)
  assert.equal(course.moisture(cross, 1, BED), 1)
  assert.equal(course.moisture(cross, 1, POOL), 1)
  assert.equal(course.moisture(cross, 1, 7), 1)
  course.moisture(0, 2, 0, 2)
  assert.equal(course.moisture(course.length, 2, 0), course.moisture(0, 2, 0))
  const tunnel = (course.tunnel[0] + course.tunnel[1]) / 2
  assert(course.moisture(tunnel, 0, 0) < initial * 0.2)
  course.weather = STORM
  for (let j = 0; j < 120 * 21; j++) course.update(dt)
  assert(course.moisture(cross, 1, 0) > 0.96)
}
console.log('Forecast, continuous sky, residual moisture, local drying and reflooding OK')
function brake(wet: number) {
  const course = new Course()
  const v = new Vehicle(course, cars[0], defaultTune(cars[0]))
  v.lockedSurface = 0
  course.wet = wet
  v.reset(0, 0, 22.22)
  let distance = 0
  for (let i = 0; i < 2000 && v.speed > 0.4; i++) {
    v.step({ ...empty, brake: 1 })
    distance += v.speed * dt
  }
  assert(v.speed <= 0.4)
  return distance
}
const [dry, damp, wet] = [0, 0.45, 1].map(brake)
assert(dry < damp && damp < wet)
console.log('Stopping distances by road moisture (m)', dry, damp, wet)

Object.assign(save, { map: 0, reverse: false, car: 0, mode: 2, weather: DRIZZLE })
const race = new Race(0, 51)
race.events.list = []
let wetTrack = false
assert(!('tires' in race.v) && !('tire' in race.v.tune))
assert(race.rivals.every(ai => !('pit' in ai) && !('tires' in ai)))
for (let i = 0; i < 33000 && !race.end; i++) {
  race.tick(pilot(race.v, 19))
  if (!wetTrack && race.road.wet > 0.5 && race.road.film.cleared.some(x => x > 0.09)) wetTrack = true
}
assert(race.end && !race.failure && wetTrack)
save.mode = MODE_FREE
const free = new Race(0, 51)
free.time = 180
free.conditions.photo(FOG)
free.tick(empty)
assert.equal(free.road.currentWeather, FOG)
assert(free.road.fog > 0.95)
console.log('Two laps, changing weather and photo forecast OK')
