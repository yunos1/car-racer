import assert from 'node:assert/strict'
import { Race } from '../src/race'
import { dt, empty } from '../src/vehicle'
import { pilot } from './pilot'
import { loadGhost, save } from '../src/save'

const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem(key: string) { return memory.get(key) ?? null },
  setItem(key: string, value: string) { memory.set(key, value) },
} })
Object.assign(save, { map: 0, mode: 0, weather: 0, hour: 1, level: 1 })
const race = new Race(0, 14439)
race.countdown = 0
const samples = new Set<number>()
for (let i = 0; i < 1900 / dt; i++) {
  race.tick(empty)
  if (i % 120 === 0) {
    samples.add(race.road.currentWeather)
    assert(race.road.wet >= 0 && race.road.wet <= 1)
    assert(Number.isFinite(race.v.pose.x + race.v.pose.y + race.v.pose.z))
    assert(race.record.length <= 18000)
  }
}
assert(samples.size >= 6)
assert.equal(race.record.length, 18000)
assert(!race.end)
for (let i = 0; i < 24000 && !race.end; i++) race.tick(pilot(race.v, 16))
assert(race.end && !race.failure)
race.settle()
const run = loadGhost()!
assert.equal(run.frames.length, 18000)
assert.equal(run.sectors.length, 3)
assert(run.time > 1900 && run.weather.length >= 23 && run.weather.length <= 32)
for (let i = 1; i < run.weather.length; i++) {
  const spacing = run.weather[i].time - run.weather[i - 1].time
  assert(spacing >= 60 - dt && spacing <= 80 + dt)
}
const replay = new Race()
assert.equal(replay.ghostData.length, 18000)
replay.time = 1900
assert.equal(replay.ghostPose, undefined)
console.log('Accelerated soak', run.time.toFixed(2), 's elapsed,', samples.size,
  'weather types,', run.frames.length, 'frames, finish and reload OK')
