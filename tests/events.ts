import R from '@dimforge/rapier3d-compat'
import assert from 'node:assert/strict'
import { Race, ghostFrame } from '../src/race'
import { save, prefs, tune, loadGhost, trackKey } from '../src/save'
import { pilot } from './pilot'
import { empty } from '../src/vehicle'
import { maps, MODE_ACADEMY, MODE_KING } from '../src/data'
const storage = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: {
    setItem: (k: string, v: string) => storage.set(k, v),
    getItem: (k: string) => storage.get(k),
  },
})
await R.init()
const issues: string[] = []
for (const mode of [0, 1, 2, 3, 4, MODE_KING, MODE_ACADEMY]) {
  for (let id = 0; id < (mode === MODE_ACADEMY ? 3 : 5); id++) {
    const map = mode === MODE_ACADEMY ? 0 : id
    Object.assign(save, {
      map,
      mode,
      car: mode === MODE_ACADEMY ? 0 : 1,
      weather: mode === MODE_ACADEMY ? 0 : maps[map].weathers[0],
    })
    tune().tire = [0, 2, 3, 4, 0][map]
    const race = new Race(id, 212131 + mode * 137 + id * 2201),
      v = race.v
    let flow = false,
      drafted = false
    for (let i = 0; i < 57000 && !race.end; i++) {
      let input = pilot(v, mode === 3 ? 17 : 21)
      if (mode === MODE_ACADEMY && id === 0 && race.progress > 80) input = { ...empty, brake: 1 }
      if (race.flow >= 100 && !flow) {
        race.activate()
        flow = true
      }
      race.tick(input)
      if (mode === MODE_KING) assert.equal(race.target, race.leaderIndex)
      drafted ||= v.draft > 0
      if (mode === 4 && race.visits.size === 3) race.end = true
    }
    console.log(
      'event',
      mode,
      id,
      race.end ? 'finish' : 'timeout',
      race.failure || '',
      Math.round(race.progress),
      'm',
      race.time.toFixed(1),
      's',
      race.penalty,
      'penalty',
      race.energy.toFixed(1),
      'energy',
      drafted ? 'draft' : '',
      flow ? 'flow' : '',
    )
    if (!race.end || race.failure) issues.push(mode + '-' + id)
    race.settle()
    const xp = save.xp
    race.settle()
    assert.equal(save.xp, xp)
    if (mode < 4) assert.equal(race.sectors.length, race.laps * 3)
    if (mode === 1) assert.equal(race.transition, 2)
    if (mode === 3) assert(drafted && race.energy > 0 && race.energy < 50)
    if (mode === 4) assert.equal(race.visits.size, 3)
    if (mode === MODE_KING) assert.equal(race.laps, 2)
    if (mode !== MODE_ACADEMY) assert(flow)
    if (mode === 0) {
      assert(ghostFrame(loadGhost(race.key)!.frames, 1))
      assert(save.board[trackKey(race.seed)][0].time > 0)
    }
    v.dispose()
  }
}
console.log('issues', issues, 'xp', save.xp, 'lessons', save.lessons)
assert.equal(issues.length, 0)
assert.equal(save.lessons, 7)
