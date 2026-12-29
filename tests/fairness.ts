import assert from 'node:assert/strict'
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
selectSeed(14439)
const key = trackKey()
const race = new Race()
assert.equal(race.key, key)
const initial = schedule(race.events.list)
for (let i = 0; i < 24000 && !race.end; i++) race.tick(pilot(race.v, 16))
assert(race.end && !race.failure)
race.settle()
assert(race.newBest)
const log = loadGhost()!
assert(log)
assert.deepEqual(log.events, initial)
assert.deepEqual(log.sectors, race.sectors)
assert(!('tires' in log))
assert.deepEqual(log.weather.map(w => w.id), [0, 6])
assert(Math.abs(log.weather[1].time - 75) < 0.01)
assert.equal(save.board[key][0].seed, race.seed)
assert.equal(save.board[key][0].eventVersion, eventVersion)
const retry = new Race()
assert.equal(retry.seed, 14439)
assert.deepEqual(retry.ghostData, log.frames)
assert.deepEqual(schedule(retry.events.list), initial)
selectSeed(745)
assert(!loadGhost())
const next = new Race()
assert.equal(next.ghostData.length, 0)
assert.notDeepEqual(schedule(next.events.list), initial)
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
// Keep old V1/V2 data available for export, isolated from current physics.
for (const version of [1, 2]) {
  const archive = JSON.parse(exported)
  const oldKey = key.replace('.v' + eventVersion + '.', '.v' + version + '.')
  archive.save.board[oldKey] = [{ ...archive.save.board[key][0], eventVersion: version }]
  archive.ghosts[oldKey] = { ...archive.ghosts[key], key: oldKey, eventVersion: version,
    tires: [{ time: 0, distance: 0, id: 1 }] }
  delete archive.ghosts[key]
  delete archive.save.board[key]
  memory.delete(name)
  assert(importProfile(archive))
  assert.deepEqual(JSON.parse(exportProfile()).ghosts[oldKey], archive.ghosts[oldKey])
  assert.equal(new Race().ghostData.length, 0)
}
assert(importProfile(exported))
beginSeason()
const first = new Race(0, 99, 0)
assert(importProfile(exportProfile()))
const stage = new Race(0, undefined, 0)
assert.equal(stage.seed, 99)
console.log('Separate leaderboards, seeded rematch, forecast, ghost and league reload OK')
