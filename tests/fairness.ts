import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { Race } from '../src/race'
import { eventVersion, rankedKey, schedule } from '../src/schedule'
import {
  save, loadGhost, trackKey, submit, eventSeed, selectSeed, seedOptions, importProfile, exportProfile,
} from '../src/save'
import { beginSeason } from '../src/league'
import { pilot } from './pilot'

const slot = 'cruise-horizon.v1'
const memory = new Map<string, string>()
let rejectMain = false
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem(key: string) { return memory.get(key) ?? null },
  setItem(key: string, value: string) {
    if (rejectMain && key === slot) throw Error('quota')
    memory.set(key, value)
  },
  removeItem(key: string) { memory.delete(key) },
} })
await R.init()
selectSeed(14439)
const key = trackKey()
const race = new Race()
assert.equal(race.key, key)
const initial = schedule(race.events.list)
race.strategy.queue(3)
for (let i = 0; i < 24000 && !race.end; i++) race.tick(pilot(race.v, 16))
assert(race.end && !race.failure)
race.settle()
assert(race.newBest)
const log = loadGhost()!
assert(log)
assert.deepEqual(log.events, initial)
assert.deepEqual(log.sectors, race.sectors)
assert.deepEqual(log.tires.map(t => t.id), [0, 3])
assert(log.tires[1].time > 3 && log.tires[1].distance >= race.finish / 3)
assert.deepEqual(log.weather.slice(0, 4).map(w => w.id), [0, 6, 1, 5])
assert.equal(save.board[key][0].seed, race.seed)
assert.equal(save.board[key][0].eventVersion, eventVersion)
race.v.dispose()
const retry = new Race()
assert.equal(retry.seed, 14439)
assert.deepEqual(retry.ghostData, log.frames)
assert.deepEqual(schedule(retry.events.list), initial)
retry.v.dispose()
selectSeed(745)
assert(!loadGhost())
const next = new Race()
assert.equal(next.ghostData.length, 0)
assert.notDeepEqual(schedule(next.events.list), initial)
next.v.dispose()
for (let i = 20; i > 0; i--) submit({ time: i, medal: '银牌', name: 'Aster S1' })
assert.equal(save.board[trackKey()].length, 10)
assert.equal(save.board[trackKey()][0].time, 1)
assert.equal(save.board[key].length, 1)
assert.deepEqual(seedOptions(), [745, 14439])
selectSeed(0)
assert.equal(eventSeed(), 0)
selectSeed(14439)
assert.equal(trackKey(), key)
for (const config of [
  { reverse: true }, { hour: 3 }, { map: 1 }, { mode: 1 }, { level: 0 }, { weather: 5 },
]) assert.notEqual(rankedKey({ ...save, ...config }, 14439), key)

const exported = exportProfile()
const name = slot + '.ghost.terrain.' + key
const original = memory.get(name)!
for (const patch of [
  { seed: 999 }, { eventVersion: 0 }, { time: 0 }, { frames: [[1,2],[1,2]] },
  { clip: [88, 4] }, { eventTimes: [] }, { weather: [] }, { tires: [{ time: 0, distance: 0, id: 9 }] }, { events: null },
]) {
  memory.set(name, JSON.stringify({ ...log, ...patch }))
  assert.equal(loadGhost(), undefined)
}
memory.set(name, JSON.stringify({ ...log, events: [{ ...log.events[0], start: 2 }] }))
const mismatch = new Race()
assert.equal(mismatch.ghostData.length, 0)
mismatch.v.dispose()
memory.delete(name)
save.xp = 0
const failed = JSON.parse(exported)
failed.save.xp = 1000
rejectMain = true
assert(!importProfile(failed))
assert(!memory.has(name))
assert.equal(save.xp, 0)
rejectMain = false
assert(importProfile(exported))
assert.equal(memory.get(name), original)
assert.deepEqual(loadGhost(), log)
beginSeason()
const first = new Race(0, 99, 0)
first.v.dispose()
assert(importProfile(exportProfile()))
const stage = new Race(0, undefined, 0)
assert.equal(stage.seed, 99)
stage.v.dispose()
console.log('Separate leaderboards, seeded rematch, forecast, fitted tires, ghost and league reload OK')
