import assert from 'node:assert/strict'
import { decodeProfile } from '../src/profile'
import { defaultTune, cars, settings } from '../src/data'

const slot = 'cruise-horizon.v1'
const memory = new Map<string, string>()
let full = false
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem(key: string) { return memory.get(key) ?? null },
  setItem(key: string, value: string) {
    if (full) throw Error('quota')
    memory.set(key, value)
  },
  removeItem(key: string) { memory.delete(key) },
} })
const historic = {
  xp: 430, compound: 3, leagueCompound: 4, configs: { '0-0': { tire: 2, height: 5 } },
  board: { '0.0.0.0.1': [{ time: 77, name: 'Aster S1', medal: '金牌' }] },
  prefs: { keys: { tele: 'KeyB', up: 'KeyF', service: 'KeyL' }, shake: 99, volume: 23 },
}
memory.set(slot, '{')
memory.set(slot + '.backup', JSON.stringify(historic))
const { save, prefs, trackKey, ghost, importProfile, exportProfile, commit, tune } =
  await import('../src/save')
assert.equal(save.xp, 430)
assert.equal(tune().height, 5)
assert.equal(tune().spring, 50)
assert.equal(prefs.keys.tele, 'KeyB')
assert.equal(prefs.keys.up, 'KeyF')
assert.notEqual(prefs.keys.item, 'KeyB')
assert(!('service' in prefs.keys) && !('shake' in prefs))
assert.equal(prefs.levelHorizon, true)
assert(!('compound' in save) && !('leagueCompound' in save) && !('tire' in tune()))
assert.equal(new Set(Object.values(prefs.keys)).size, Object.keys(settings.keys).length)
assert.equal(save.board['0.0.0.0.1'][0].time, 77)
assert.equal(save.board[trackKey()], undefined)
memory.set(slot + '.ghost.terrain.0.0.0.0.1', '[[1,2,3,4,5,6]]')
assert.deepEqual(ghost(), [])
assert(commit())
assert.equal(JSON.parse(memory.get(slot + '.backup')!).xp, 430)

const bad = decodeProfile({
  xp: -3, map: 8, level: 1.5, hour: -1, mode: 99, car: 5, reverse: 'yes', weather: 4, lessons: 500,
  configs: { '0-0': { tire: -1, paint: 300, height: 30, brake: null, abs: 0 }, '1-1': 42 },
  board: { '0.0.0.0.1': [null, {}, { time: 'bad' }, { name: '<invalid>', time: 1, medal: '' }] },
  prefs: { shake: 90, quality: 20, volume: -10, sensitivity: null, view: 500, demo: 'false',
    keys: { gas: null, hand: 'F5', pause: 'Tab', item: 'Space' } },
  trophies: [2, -1, null], season: { level: 2, results: [{ order: [2, 2], dnf: true }] },
  achievements: [1], seeds: { bad: 'no' }, compound: 6, leagueCompound: -4,
})
assert.deepEqual([bad.map, bad.level, bad.hour, bad.mode, bad.car, bad.weather, bad.xp], [0,1,1,0,0,0,0])
assert.deepEqual(bad.configs, { '0-0': { ...defaultTune(cars[0]), abs: 0 } })
assert.deepEqual(bad.trophies, [2, 0, 0, 0, 0])
assert(!bad.season && !bad.reverse && !bad.prefs.demo)
assert.deepEqual(bad.board, {})
assert.deepEqual(bad.achievements, {})
assert.equal(bad.prefs.volume, settings.volume)
assert.equal(bad.prefs.quality, settings.quality)
assert.equal(bad.prefs.keys.pause, 'Escape')
assert.equal(bad.prefs.keys.item, 'Space')
assert.notEqual(bad.prefs.keys.hand, 'Space')
assert(!('compound' in bad) && !('leagueCompound' in bad))
assert(!('tire' in bad.configs['0-0']) && !('shake' in bad.prefs))
const snapshot = JSON.stringify(save)
const slotSnapshot = memory.get(slot)
for (const raw of [
  '', 'null', '[]', '{', { configs: [], board: {} }, { board: [], configs: [] },
  { ...historic, xp: 'bad' }, { format: 'wrong', version: 1, save: historic },
  { format: 'cruise-horizon-profile', version: 3, save: historic },
  { format: 'cruise-horizon-profile', version: 2, save: historic, ghosts: { bad: {} } },
]) {
  assert.equal(importProfile(raw), false)
  assert.equal(JSON.stringify(save), snapshot)
  assert.equal(memory.get(slot), slotSnapshot)
}
full = true
assert.equal(importProfile({ ...historic, xp: 0 }), false)
assert.equal(JSON.stringify(save), snapshot)
assert.equal(memory.get(slot), slotSnapshot)
full = false
const envelope = exportProfile()
assert.equal(importProfile({ configs: {}, board: {} }), true)
assert.equal(save.xp, 0)
assert.equal(prefs, save.prefs)
assert.equal(prefs.volume, settings.volume)
assert(importProfile({ format: 'cruise-horizon-profile', version: 1, save: historic }))
assert.equal(prefs.volume, 23)
assert(importProfile(envelope))
assert.equal(save.xp, 430)
assert.equal(prefs, save.prefs)
assert.equal(save.board['0.0.0.0.1'][0].time, 77)
console.log('Legacy keys, partial tunes, damaged save recovery, quota and atomic import OK')
