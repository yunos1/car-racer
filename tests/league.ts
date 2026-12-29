import R from '@dimforge/rapier3d-compat'
import assert from 'node:assert/strict'
import { beginSeason, calendar, standings, validSeason, restoreSeason } from '../src/league'
import { save, normalize, tune } from '../src/save'
import { Race } from '../src/race'
import {
  championshipPaint,
  MODE_DUEL,
  MODE_KNOCKOUT,
  modes,
  descriptions,
  raceModes,
  maps,
} from '../src/data'
import { pilot } from './pilot'
const storage = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem(k: string) {
      return storage.get(k)
    },
    setItem(k: string, v: string) {
      storage.set(k, v)
    },
  },
})
await R.init()
assert.equal(modes.length, 17)
assert.equal(descriptions.length, modes.length)
assert.equal(raceModes.length, 15)
assert(!validSeason({ level: 1, results: [{ order: [0, 1, 1, 3], dnf: false }] }))
Object.assign(save, { mode: MODE_DUEL, map: 2, hour: 3, reverse: true, level: 0, weather: 4 })
tune().paint = championshipPaint
normalize()
assert.notEqual(tune().paint, championshipPaint)
for (const scenario of ['win', 'dnf', 'drive']) {
  beginSeason()
  const season = save.season!
  assert.equal(season.results.length, 0)
  const saved = JSON.stringify(save.board)
  for (const [stage, mode] of calendar.entries()) {
    const r = new Race(0, 23458 + stage, stage)
    assert.equal(r.mode, mode)
    assert.equal(r.road.id, stage)
    assert(!r.road.reverse)
    assert.equal(r.v.level, season.level)
    assert.equal(r.v.tune, tune(save.car, stage))
    assert.equal(r.hour, maps[stage].hour)
    assert.deepEqual(
      [save.mode, save.map, save.hour, save.reverse, save.weather],
      [MODE_DUEL, 2, 3, true, 4],
    )
    r.settle()
    assert.equal(save.season!.results.length, stage)
    if (scenario === 'drive') {
      for (let i = 0; i < 120 * 500 && !r.end; i++) r.tick(pilot(r.v, mode === 3 ? 17 : 24))
    } else if (mode === MODE_KNOCKOUT) {
      for (const time of [30, 55, 80]) {
        r.time = time
        r.progress = scenario === 'win' || time === 30 ? 100 : 0
        r.rules.tick()
        if (r.end) break
      }
    } else {
      r.progress = scenario === 'win' ? r.finish : 0
      r.time = scenario === 'win' ? 40 : 500
      if (scenario === 'dnf' && mode === 3) r.failure = '能源耗尽'
      r.end = true
    }
    assert(r.end)
    r.settle()
    assert(r.stageResult)
    const result = r.stageResult
    const xp = save.xp
    r.settle()
    assert.equal(save.xp, xp)
    assert.equal(result.complete, stage === 4)
    assert.equal(save.season!.results.length, stage + 1)
    assert.equal(JSON.stringify(save.board), saved)
    const reloaded = JSON.parse(storage.get('cruise-horizon.v1')!)
    assert(validSeason(reloaded.season))
    save.season = reloaded.season
    restoreSeason()
    normalize()
    if (scenario === 'win') {
      assert.equal(result.place, 1)
      assert.equal(result.points, 10)
      if (stage === 4) assert.equal(result.reward, 600)
    }
    if (scenario === 'dnf' && mode === 3) assert.equal(result.points, 0)
    if (scenario === 'drive') console.log('stage', stage + 1, r.mode, r.time.toFixed(1), result)
    r.v.dispose()
  }
  if (scenario === 'win') {
    assert.equal(save.championships, 1)
    assert.equal(save.seasonBest, 50)
    assert.deepEqual(save.trophies, [1, 1, 1, 1, 1])
    tune().paint = championshipPaint
    normalize()
    assert.equal(tune().paint, championshipPaint)
  }
}
assert.equal(save.seasons, 3)
save.leagueLevel = 2
beginSeason()
assert.equal(save.season!.level, 2)
assert.equal(save.level, 0)
assert.equal(
  standings([
    { order: [1, 0, 2, 3], dnf: false },
    { order: [0, 1, 2, 3], dnf: false },
  ])[0].id,
  0,
)
console.log('5-stage championship, DNF, trophies, repeated seasons, saved results and paint OK')
