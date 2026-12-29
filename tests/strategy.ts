import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { cars, defaultTune, maps, MODE_ACADEMY, MODE_FREE, MODE_STORM } from '../src/data'
import { Course, BED, POOL } from '../src/course'
import { Race } from '../src/race'
import { save, tune } from '../src/save'
import { dt, empty, Vehicle } from '../src/vehicle'
import { Forecast, CLOUD, DRIZZLE, STORM, FOG, CLEARING, SUNNY } from '../src/weather'
import {
  SOFT,
  MEDIUM,
  HARD,
  INTER,
  WET,
  compounds,
  Tires,
  strategy,
  PIT_SECONDS,
} from '../src/tires'
import { pilot } from './pilot'

await R.init()
const required = [SUNNY, CLOUD, DRIZZLE, STORM, CLEARING, FOG]
for (const map of maps) assert(required.every((id) => map.weathers.includes(id)))
const road = new Course()
const plan = new Forecast(2, SUNNY, road.length, 0)
const target = plan.project(road, 0, 190, 19)
const observed = new Set<number>()
let highest = 0,
  afterRain = 0
for (let i = 0; i < 190 / dt; i++) {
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
assert.equal(plan.upcoming(16)[0].at, 1)
assert.equal(plan.upcoming(17)[0].id, DRIZZLE)
assert.equal(new Forecast(MODE_ACADEMY, SUNNY, road.length, 0).upcoming(0).length, 0)
assert.equal(new Forecast(MODE_STORM, SUNNY, road.length, 0).upcoming(145).length, 0)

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
  for (let j = 0; j < 120 * 16; j++) course.update(dt)
  assert(course.moisture(cross, 1, 0) > 0.96)
}
console.log('Forecast, continuous sky, residual moisture, local drying and reflooding OK')

function probe(id: number, wet: number, wear = 0) {
  const course = new Course()
  const v = new Vehicle(course, cars[0], defaultTune(cars[0]))
  v.lockedSurface = 0
  course.wet = wet
  v.reset(0, 0, 22.22)
  v.tires.fit(id)
  v.tires.wear = wear
  let braking = 0
  for (let i = 0; i < 2000 && v.speed > 0.4; i++) {
    v.step({ ...empty, brake: 1 })
    braking += v.speed * dt
  }
  assert(v.speed <= 0.4)
  v.reset(0, 0, 22.22)
  v.tires.fit(id)
  for (let i = 0; i < 120; i++) v.step(empty)
  const rolling = v.tires.wear
  v.reset(0, 0, 22.22)
  v.tires.fit(id)
  for (let i = 0; i < 120; i++) v.step({ ...empty, steer: 0.65, hand: i > 30 })
  const drift = v.tires.wear,
    yaw = v.yaw
  assert(drift > rolling * 1.5)
  v.reset(0)
  for (let i = 0; i < 240; i++) v.step(empty)
  assert.equal(v.tires.wear, drift)
  v.dispose()
  return { braking, rolling, drift, yaw }
}
const results = [0, 0.45, 1].map((w) => compounds.map((_, i) => probe(i, w)))
const [dry, damp, wet] = results
for (const [i, set] of results.entries()) {
  console.log(
    ['dry', 'damp', 'wet'][i],
    'S M H I W braking (m)',
    set.map((x) => x.braking.toFixed(2)),
  )
  assert.equal(
    set.indexOf(set.reduce((a, b) => (a.braking < b.braking ? a : b))),
    [SOFT, INTER, WET][i],
  )
}
assert(dry[SOFT].rolling > dry[MEDIUM].rolling && dry[MEDIUM].rolling > dry[HARD].rolling)
assert(dry[WET].rolling > wet[WET].rolling * 2)
assert(wet[SOFT].braking > wet[WET].braking * 1.45 && damp[INTER].braking < damp[HARD].braking)
assert(Math.abs(wet[WET].yaw - wet[SOFT].yaw) > 0.3)
assert(probe(MEDIUM, 0, 0.95).braking > dry[MEDIUM].braking * 1.25)

const start = (mode = 2, weather = SUNNY, compound = MEDIUM) => {
  Object.assign(save, { map: 0, reverse: false, car: 0, mode, weather, compound })
  const r = new Race(0, 51)
  r.events.list = []
  return r
}
{
  const r = start(),
    v = r.v,
    { pit, span } = r.strategy
  const tread = tune().tire
  r.strategy.queue(SOFT)
  r.strategy.queue()
  assert.equal(pit.queued, undefined)
  r.strategy.queue(WET)
  v.tires.wear = 0.7
  r.progress = span - 0.07
  v.reset(r.progress, 0, 20)
  r.tick(empty)
  assert(!r.time && !pit.active)
  r.countdown = 0
  r.tick(empty)
  assert(pit.active && v.tires.compound === MEDIUM)
  const ai = r.rivals[0],
    before = ai.s
  const position = r.progress,
    time = r.time
  r.strategy.queue(HARD)
  r.reset()
  for (let i = 0; i < PIT_SECONDS / dt; i++) {
    assert(pit.active)
    r.tick({ ...empty, gas: 1, nitro: true })
    assert.equal(r.progress, position)
  }
  assert(Math.abs(r.time - time - PIT_SECONDS) < 1e-7 && r.penalty === 0)
  assert(!pit.active && pit.stops === 1 && ai.s > before)
  assert.equal(v.tires.compound, WET)
  assert.equal(v.tires.wear, 0)
  assert.equal(tune().tire, tread)
  assert.equal(save.compound, MEDIUM)
  r.strategy.queue(SOFT)
  r.progress = span - 0.07
  v.reset(r.progress, 0, 20)
  r.tick(empty)
  assert(!pit.active && r.strategy.next > span - 1)
  r.progress = r.finish - 1
  r.strategy.queue()
  r.strategy.queue(INTER)
  assert.equal(pit.queued, undefined)
  v.dispose()
}
{
  const r = start(0)
  const { pit, span } = r.strategy
  const yellow = {
    id: 'yellow',
    phase: 'live',
    start: 0,
    end: span + 1,
    side: 1,
    patches: [],
    since: 0,
    result: '',
  } as const
  r.events.list = [{ ...yellow, patches: [] }]
  r.strategy.queue(HARD)
  r.progress = span + 0.1
  r.strategy.checkpoint(span - 0.1)
  assert(pit.waitingGreen && !pit.active)
  r.events.list = []
  r.strategy.checkpoint(r.progress)
  assert(!pit.waitingGreen && pit.active)
  r.v.dispose()
}
{
  const forecast = Array(80).fill(1)
  const soft = new Tires(SOFT)
  const plenty = strategy(forecast, 1800, 18, soft)
  assert(plenty.change && plenty.id === WET)
  assert(!strategy(forecast, 40, 18, soft).change)
  assert(!strategy(forecast, 1800, 18, new Tires(WET)).change)
  const distantStorm = Array(24).fill(0).concat(Array(50).fill(1))
  assert(!strategy(distantStorm, 1800, 18, soft, 1, 24 * 18).change)
  assert(strategy(forecast, 1800, 18, soft, 1, 24 * 18).change)
  const r = start()
  const history = new Set<number>()
  let frozen = 0,
    wetTrack = false
  for (let i = 0; i < 33000 && !r.end; i++) {
    const ai = r.rivals[0],
      previous = ai.s,
      stopped = ai.pit.active
    r.tick(pilot(r.v, 19))
    if (stopped) {
      assert.equal(ai.s, previous)
      frozen++
    }
    history.add(ai.tires.compound)
    if (r.road.wet > 0.5 && r.road.film.cleared.some((x) => x > 0.09)) wetTrack = true
    if (
      r.v.tires.wear > 0.2 &&
      r.strategy.pit.queued === undefined &&
      !r.strategy.pit.active &&
      r.strategy.pit.stops === 0
    )
      r.strategy.queue(INTER)
  }
  assert(r.end && !r.failure && wetTrack && r.strategy.pit.stops === 1)
  assert(history.has(WET) && history.size >= 2)
  assert.equal(frozen, (r.rivals[0].pit.stops * PIT_SECONDS) / dt)
  r.v.dispose()
}
{
  const r = start(MODE_FREE)
  r.time = 180
  r.strategy.photo(FOG)
  r.tick(empty)
  assert.equal(r.road.currentWeather, FOG)
  assert(r.road.fog > 0.95)
  r.v.dispose()
  const academy = start(MODE_ACADEMY, SUNNY, WET)
  academy.strategy.queue(WET)
  assert.equal(academy.strategy.pit.queued, undefined)
  assert.equal(academy.v.tires.compound, MEDIUM)
  academy.v.dispose()
}
console.log('Pit cost, guard against repeat crossings, AI forecast and full two-lap race OK')
