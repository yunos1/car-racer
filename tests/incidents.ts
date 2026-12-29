import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { Race } from '../src/race'
import { cars, defaultTune, maps, MODE_ACADEMY, MODE_FREE, MODE_KING, MODE_STORM, wrap } from '../src/data'
import { BED, Course, POOL } from '../src/course'
import { names, plan, type EventId, type Incident } from '../src/events'
import { save, tune } from '../src/save'
import { dt, empty, Vehicle } from '../src/vehicle'
import { pilot } from './pilot'
await R.init()
const found = new Set<EventId>(),
  counts = new Set<number>()
let plans = 0
for (let mode = 0; mode <= MODE_ACADEMY; mode++) {
  for (let map = 0; map < maps.length; map++)
    for (const reverse of [false, true]) {
      Object.assign(save, {
        mode,
        map,
        reverse,
        hour: maps[map].hour,
        weather: maps[map].weathers[0],
      })
      const race = new Race(0, 12)
      for (let i = 0; i < 150; i++) {
        const seed = Math.imul(1723433, i + 1) >>> 0
        const list = plan(race, seed)
        if (mode === MODE_ACADEMY) {
          assert.equal(list.length, 0)
          continue
        }
        plans++
        if (i === 1) assert.deepEqual(list, plan(race, seed))
        counts.add(list.length)
        assert(list.length >= 1 && list.length <= 3)
        assert.equal(new Set(list.map((e) => e.id)).size, list.length)
        for (const e of list) {
          found.add(e.id)
          assert(e.start >= 0 && e.start < e.end && e.end <= race.finish + 0.001, JSON.stringify(e))
          if (e.id === 'double' || e.id === 'bounty')
            assert(race.laps >= 2 && e.start === (race.laps - 1) * race.road.length)
          if (e.id === 'safety' || e.id === 'sprint') assert(race.rivals.length > 0)
          if (e.id === 'sunset') assert.notEqual(save.hour, 3)
          if (e.id === 'rain') assert.notEqual(race.road.weather, 5)
          for (const p of e.patches) {
            assert(Math.abs(p.d) + p.radius < race.road.width)
            const abs = p.s + race.road.length * Math.floor(e.start / race.road.length)
            assert(abs - p.half > e.start && abs + p.half < e.end)
          }
        }
      }
      race.v.dispose()
    }
}
assert.deepEqual([...counts].sort(), [1, 2, 3])
assert.deepEqual([...found].sort(), Object.keys(names).sort())
console.log(plans, 'event schedules, all 16 IDs, 1–3 distinct and compatible per game')
Object.assign(save, { mode: 2, map: 0, car: 0, weather: 0, hour: 1, reverse: false, level: 1 })
const setup = (id: EventId, mode = 2) => {
  save.mode = mode
  const r = new Race(0, 51)
  let e: Incident | undefined
  for (let seed = 1; seed < 900000 && !e; seed += 4117) e = plan(r, seed).find((a) => a.id === id)
  assert(e, 'not scheduled ' + id)
  r.countdown = 0
  r.events.list = [e]
  r.progress = e.start + 0.01
  r.v.reset(r.progress, 0, 22)
  r.rivals.forEach((ai, i) => {
    ai.s = r.progress + [-38, 41, 95][i]
    ai.v = 22
  })
  return { r, e, v: r.v }
}
for (const id of ['yellow', 'safety', 'virtual'] as const) {
  const { r, e, v } = setup(id)
  const before = r.place
  r.tick({ ...empty, gas: 1 })
  assert.equal(e.phase, 'live')
  const max = id === 'yellow' ? 60 : id === 'safety' ? 45 : 54
  assert(v.kph <= max + 0.01)
  assert.equal(r.place, before)
  if (id === 'safety') {
    assert.equal(r.rivals[2].s - r.progress, 18)
    assert.equal(r.rivals[0].s - r.progress, -9)
  }
  if (id === 'yellow') {
    assert(r.rivals.every((a) => a.s < e.start || a.s > e.end || a.v <= 60 / 3.6))
    r.rivals[0].s = r.progress + 3
    r.holdOrder()
    assert.equal(r.place, before)
  }
  for (let i = 0; i < 2000 && e.phase !== 'done'; i++) {
    r.tick(pilot(v, 18))
    if (e.phase === 'live') {
      assert(v.kph <= max + 0.01)
      assert.equal(r.place, before)
      if (id !== 'yellow') assert(r.rivals.every((a) => a.v <= max / 3.6 + 0.01))
    }
  }
  assert.equal(e.phase, 'done')
  r.tick(empty)
  assert.equal(v.speedLimit, Infinity)
  v.dispose()
}
{
  const { r, e, v } = setup('rain', 0)
  const tire = tune().tire
  r.tick(empty)
  assert(r.road.rain && r.road.sky > 0)
  const fitted = v.tires.compound
  r.strategy.queue(4)
  assert.equal(v.tires.compound, fitted)
  assert.equal(r.strategy.pit.queued, 4)
  assert.equal(tune().tire, tire)
  r.progress = e.end
  r.tick(empty)
  assert(!r.road.rain)
  assert.equal(r.strategy.pit.queued, 4)
  assert.equal(v.tire, tire)
  v.dispose()
}
for (const id of ['pool', 'debris', 'repair'] as const) {
  const { r, e, v } = setup(id, 0)
  const p = e.patches[0]
  r.tick(empty)
  v.reset(p.s, p.d, 22)
  r.tick(empty)
  if (id === 'pool') {
    assert.equal(r.events.hint(e), '局部积水 · 减速并保持直线')
    const patches = r.road.patches
    r.road.patches = []
    assert.equal(r.events.hint(e), '局部积水 · 减速并保持直线')
    r.mode = MODE_STORM
    assert.equal(r.events.hint(e), '积水路段')
    r.road.patches = patches
    assert.match(r.events.hint(e), /^靠[左右]避让 · [0-9]+ m$/)
    r.mode = 0
    assert.equal(v.surface, POOL)
    assert.notEqual(r.road.ground(p.s, -p.d), POOL)
    assert.equal(v.wheels.filter((w) => w.ground === POOL).length, 4)
  }
  if (id === 'debris') {
    assert.match(r.events.hint(e), /避让/)
    assert(v.speed < 15 && r.penalty === 1 && r.damage > 0)
    r.tick(empty)
    assert.equal(r.penalty, 1)
  }
  if (id === 'repair') {
    assert.equal(r.penalty, 0)
    r.contact(1, 'test')
    v.reset(p.s, p.d, 12)
    r.tick(empty)
    r.tick(empty)
    assert.equal(r.penalty, 1.5)
    assert(r.shield && !r.damage && r.nitro === 100)
    r.contact(1, 'test')
    assert(!r.shield && r.penalty === 1.5)
    r.contact(1, 'test')
    assert.equal(r.penalty, 2.5)
  }
  r.progress = e.end
  r.tick(empty)
  assert.equal(r.road.patches.length, 0)
  v.dispose()
}
for (const id of ['wind', 'sunset', 'outage'] as const) {
  const { r, e, v } = setup(id, 0)
  r.tick(empty)
  assert(
    id === 'wind'
      ? Math.abs(r.road.wind) > 30
      : id === 'sunset'
        ? r.road.dusk > 0
        : r.road.blackout,
  )
  r.progress = e.end
  for (let i = 0; i < 20; i++) r.tick(empty)
  assert(!r.road.blackout && !r.road.gust && !r.road.dusk)
  v.dispose()
}
{
  const { r, e, v } = setup('charge', 0)
  r.tick(empty)
  r.nitro = 10
  r.tick(empty)
  const gain = r.nitro - 10
  r.events.finish(e)
  r.tick(empty)
  assert(Math.abs(gain / dt - 6.4) < 0.0001)
  assert(Math.abs((r.nitro - 10 - gain) / dt - 3.2) < 0.0001)
  const speeds = []
  for (const nitro of [false, true]) {
    v.reset(0, 0, 27)
    r.progress = 0
    r.nitro = 80
    for (let i = 0; i < 120; i++) r.tick({ ...empty, gas: 1, nitro })
    speeds.push(v.kph)
    assert.equal(r.nitro < 80, nitro)
  }
  assert(speeds[1] > speeds[0] + 1)
  v.dispose()
}
{
  const { r, e, v } = setup('shortcut', 0)
  r.tick(empty)
  assert(r.road.cutOpen)
  const j = r.road.junctions.find((j) => j.type === 'cut')!
  const approach = j.start - 0.08
  const d = r.road.lane(approach, 'cut')
  for (const open of [false, true]) {
    r.road.cutOpen = open
    v.reset(approach, d, 16)
    v.step(empty)
    assert.equal(v.point.path, open ? 'cut' : 'main')
  }
  const at = j.start + 30
  r.progress = at
  v.reset(at, r.road.lane(at, 'cut'), 12)
  r.time = e.since + 14
  r.tick(empty)
  assert(!r.road.cutOpen && v.point.path === 'cut')
  r.reset()
  assert.equal(v.point.path, 'cut')
  assert.equal(r.progress >= at, true)
  v.dispose()
}
for (const win of [false, true]) {
  const { r, e, v } = setup('sprint')
  r.events.start(e)
  // Each racer starts an independent clock on crossing the first stripe.
  const crossing = (t: number, i: number, s: number) => {
    r.time = t
    if (!i) r.progress = s
    else r.rivals[i - 1].s = s
    r.events.after(s - 0.2)
  }
  r.progress = 0
  for (const x of r.rivals) x.s = 0
  for (let i = 0; i < 4; i++) crossing(1 + i, i, e.start)
  crossing(win ? 10 : 13, 0, e.end)
  for (let i = 1; i < 4; i++) crossing(11 + i, i, e.end)
  assert.equal(r.events.bonus, win ? 75 : 0)
  assert.equal(r.events.sprintTarget, 10)
  v.dispose()
}
for (const win of [false, true]) {
  const { r, e, v } = setup('bounty')
  r.events.lapTimes = [70]
  r.time = win ? 138 : 143
  r.progress = e.end - 0.01
  v.reset(r.progress, 0, 20)
  r.tick(empty)
  assert.equal(r.events.bonus, win ? 90 : 0)
  v.dispose()
}
{
  const { r, e, v } = setup('double', MODE_KING)
  r.progress = e.end - 0.02
  v.reset(r.progress, 0, 20)
  r.time = 120
  r.tick(empty)
  assert(r.events.double && r.end)
  r.settle()
  assert.equal(r.xp, (265 + 32 * 3) * 3)
  const xp = save.xp
  r.settle()
  assert.equal(save.xp, xp)
  v.dispose()
}
for (const clean of [true, false]) {
  const { r, e, v } = setup('clean', 0)
  r.tick(empty)
  if (!clean) r.contact(1, 'test')
  r.progress = e.end
  r.tick(empty)
  assert.equal(r.events.bonus, clean ? 45 : 0)
  v.dispose()
}
{
  const r = new Course(),
    c = cars[0],
    v = new Vehicle(r, c, defaultTune(c))
  const j = r.junctions[0],
    s = (j.start + j.end) * 0.5
  const d = r.lane(s, 'dive')
  v.reset(s, d, 18)
  assert.equal(v.surface, BED)
  assert(v.depth > 7.8 && r.at(s).y > 10)
  const before = v.point.s
  for (let i = 0; i < 120; i++) v.step(pilot(v, 20, 'dive'))
  assert(wrap(v.point.s - before, r.length) > 10)
  v.dispose()
}
console.log(
  'Race control, road hazards, tire swap, nitro, lighting, timing, XP and underwater physics OK',
)
