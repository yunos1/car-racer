import R from '@dimforge/rapier3d-compat'
import assert from 'node:assert/strict'
import { Race } from '../src/race'
import { save, normalize, trackKey, submit } from '../src/save'
import {
  MODE_CLOCK,
  MODE_DRIFT,
  MODE_KNOCKOUT,
  MODE_ESCAPE,
  MODE_STUNT,
  MODE_ITEMS,
  MODE_DUEL,
  MODE_STORM,
  MODE_CARGO,
  maps,
} from '../src/data'
import { dt, empty } from '../src/vehicle'
import { pilot } from './pilot'

Object.defineProperty(globalThis, 'localStorage', {
  value: {
    setItem() {},
    getItem() {
      return null
    },
  },
})
await R.init()
function race(mode: number, map = 0, reverse = false) {
  Object.assign(save, { mode, map, reverse, weather: maps[map].weathers[0], car: 0, level: 1 })
  normalize()
  assert.equal(save.mode, mode)
  const r = new Race(0, 325807)
  r.countdown = 0
  return r
}
{
  const r = race(MODE_KNOCKOUT)
  r.time = 26
  assert(r.rules.alert)
  r.time = 30
  r.rules.tick()
  assert(r.end && r.failure && r.place === 4)
  r.v.dispose()
  const w = race(MODE_KNOCKOUT)
  w.progress = 150
  for (const time of [30, 55, 80]) {
    w.time = time
    w.rules.tick()
    assert.equal(w.end, time === 80)
    assert.equal(w.lineup.length, 3)
    assert.equal(w.rivals.length, time === 30 ? 2 : 1)
  }
  w.settle()
  assert.equal(w.medal, '淘汰赛冠军')
  w.v.dispose()
}
{
  const r = race(MODE_CLOCK)
  const c = r.rules
  r.progress = c.nextGate + 1
  c.tick()
  assert(Math.abs(c.remaining - (38 - dt)) < 1e-5)
  r.progress = 0
  c.tick()
  r.progress = c.distance + 1
  c.tick()
  assert.equal(c.passed, 1)
  r.contact(1, 'hit')
  c.tick()
  assert(Math.abs(c.remaining - (35 - 4 * dt)) < 1e-5)
  r.reset()
  assert(c.remaining < 32)
  r.v.dispose()
  const idle = race(MODE_CLOCK)
  for (let i = 0; i < 3700; i++) idle.tick(empty)
  assert(idle.end && idle.failure)
  idle.v.dispose()
}
{
  const r = race(MODE_DRIFT)
  assert.equal(r.v.tune.esc, 0)
  assert.equal(save.configs['0-0'].esc, 2)
  Object.assign(r.v, { side: 5, speed: 20, forward: 19 })
  r.progress = 5
  r.rules.tick()
  const a = r.rules.score
  assert(a > 0)
  r.v.side = -6
  r.progress = 10
  r.rules.tick()
  assert.equal(r.rules.chain.multiplier, 1.5)
  r.time = 3
  r.rules.tick()
  const b = r.rules.chain.bank
  assert(b > 2 * a)
  r.progress = 12
  r.rules.tick()
  r.contact(1, 'hit')
  r.rules.tick()
  assert.equal(r.rules.score, b)
  r.v.dispose()
  for (let score = 1; score <= 12; score++) submit({ score, time: score, medal: '', name: '' })
  assert.equal(save.board[trackKey()].length, 10)
  assert.equal(save.board[trackKey()][0].score, 12)
}
{
  const r = race(MODE_ESCAPE)
  for (let i = 0; i < 120 * 13 && !r.end; i++) r.tick(empty)
  assert(r.end && r.failure, 'stationary driver should be trapped')
  r.v.dispose()
  const runaway = race(MODE_ESCAPE)
  runaway.progress = 140
  for (let i = 0; i < 605; i++) runaway.rules.tick()
  assert(runaway.end && !runaway.failure)
  runaway.v.dispose()
}
{
  const r = race(MODE_ITEMS)
  const powers = r.rules.powers!
  r.progress = powers.player.next * r.road.length + 0.1
  r.v.point.d = -3
  powers.tick()
  assert.equal(powers.player.item, 0)
  powers.use()
  r.contact(1, 'test')
  assert.equal(r.damage, 0)
  assert(!powers.player.protected)
  powers.player.item = 1
  powers.use()
  assert(powers.packs.some((p) => p.speed(r.time) < 1))
  powers.player.item = 2
  powers.use()
  assert(powers.player.speed(r.time) > 1)
  assert.equal(powers.player.speed(4), 1)
  const ai = powers.packs[1]
  r.rivals[0].s = ai.next * r.road.length + 1
  r.rivals[0].d = 0
  powers.tick()
  r.time = 4
  powers.tick()
  assert.equal(ai.used, 1)
  assert.equal(powers.player.used, 3)
  assert.equal(r.laps, 2)
  r.v.dispose()
}
{
  const r = race(MODE_STUNT)
  r.v.triggerJump()
  r.rules.tick()
  r.v.jumpVelocity = 0
  r.v.lastJumpAirTime = 1
  r.progress = 30
  r.rivals.forEach((ai) => (ai.s += 20))
  r.rules.tick()
  assert.equal(r.rules.score, 450)
  r.progress = 32.1
  r.v.speed = 20
  r.rules.tick()
  assert.equal(r.rules.score, 1125)
  r.v.dispose()
}
for (const wins of [
  [true, true],
  [false, false],
  [true, false, true],
  [false, true, false],
]) {
  const r = race(MODE_DUEL)
  for (const [i, win] of wins.entries()) {
    assert.equal(r.rivals.length, 1)
    assert(!r.end)
    if (win) r.progress = (i + 1) * r.road.length
    else r.rivals[0].s = (i + 1) * r.road.length
    r.rules.tick()
    assert.equal(r.rules.duel!.results.length, i + 1)
    if (!r.end) assert(r.countdown > 2)
  }
  assert(r.end && !!r.failure === !wins.at(-1))
  r.v.dispose()
}
{
  const r = race(MODE_STORM)
  r.time = 71
  r.tick(empty)
  assert.equal(r.road.weather, 3)
  assert(r.road.stormIce > 0)
  r.time = 145
  r.progress = r.road.length * 0.6
  r.tick(empty)
  assert.equal(r.rules.endurance!.stage, 4)
  assert(r.road.rain && r.road.patches.length && r.road.gust)
  r.rules.endurance!.health = 0.001
  r.contact(1, 'hit')
  r.tick(empty)
  assert(r.end && !r.failure)
  r.v.dispose()
}
{
  const r = race(MODE_CARGO)
  const cargo = r.rules.endurance!
  r.reset()
  assert.equal(cargo.health, 95)
  r.contact(1, 'hit')
  r.rules.tick()
  assert.equal(cargo.health, 80)
  r.time = cargo.deadline + 1
  r.tick(empty)
  assert(r.end && r.failure)
  r.v.dispose()
}
{
  const r = race(MODE_CLOCK)
  let hits = 0
  r.v.applyBoost = () => {
    hits++
  }
  const boost = r.road.trackItems.find((x) => x.kind === 'boost')!
  r.progress = boost.s - 0.1
  r.trackItems(boost.s - 0.2)
  assert.equal(hits, 0)
  r.progress = boost.s + 0.1
  r.trackItems(boost.s - 0.1)
  r.reset()
  r.trackItems(boost.s - 0.1)
  assert.equal(hits, 1)
  r.progress += r.road.length
  r.trackItems(r.progress - 0.2)
  assert.equal(hits, 2)
  r.v.dispose()
}
{
  const r = race(MODE_CLOCK)
  const c = r.rules
  for (let i = 0; i < c.gates.length + 1; i++) {
    const before = c.remaining
    r.progress = c.nextGate
    r.v.reset(r.progress)
    c.tick()
    const bonus = (r.v.depth > 0.1 ? 12 : 8) * (i === c.gates.length ? 0.8 : 1)
    assert(Math.abs(c.remaining - before + dt - bonus) < 1e-6)
  }
  r.v.dispose()
}
console.log('best of three, storm stages, cargo timers OK')
console.log('escape, capture, 3 power-ups, AI and stunt combo OK')
console.log('elimination, gates, idle expiry, drift combos, ranking OK')
export async function simulate(modes: number[]) {
  for (const mode of modes)
    for (let map = 0; map < 5; map++)
      for (const reverse of [false, true]) {
        const r = race(mode, map, reverse)
        r.v.tune = { ...r.v.tune, tire: [0, 2, 3, 4, 0][map] }
        for (let frame = 0; frame < 120 * 480 && !r.end; frame++) {
          const input = pilot(r.v, 24)
          if (r.rules.powers) r.rules.powers.use()
          r.tick(input)
        }
        const log = [
          mode,
          map,
          +reverse,
          r.time.toFixed(1),
          r.place,
          r.rules.score,
          r.rules.summary,
          r.failure || 'finish',
        ]
        console.log(...log)
        assert(r.end && Number.isFinite(r.progress), log.join(' '))
        if (![MODE_ESCAPE, MODE_KNOCKOUT, MODE_DUEL].includes(mode)) assert(!r.failure)
        if (mode === MODE_KNOCKOUT) assert([30, 55, 80].includes(Math.round(r.time)))
        if (mode === MODE_STORM) assert.equal(r.rules.endurance!.health, 0)
        if (mode === MODE_CARGO) assert(r.rules.score > 0 && r.rules.score <= 100)
        if (mode === MODE_CLOCK) assert(r.rules.passed > 0 && r.rules.remaining < 1e-7)
        if (mode === MODE_ITEMS) assert.equal(r.rules.powers!.player.gate, 8)
        if (mode === MODE_DUEL) assert(r.rules.duel!.player === 2 || r.rules.duel!.opponent === 2)
        r.settle()
        const xp = save.xp
        r.settle()
        assert.equal(save.xp, xp)
        r.v.dispose()
      }
}
if (process.argv.includes('drive'))
  await simulate(
    process.argv.slice(3).length
      ? process.argv.slice(3).map(Number)
      : [
          MODE_KNOCKOUT,
          MODE_CLOCK,
          MODE_DRIFT,
          MODE_ESCAPE,
          MODE_STUNT,
          MODE_ITEMS,
          MODE_DUEL,
          MODE_STORM,
          MODE_CARGO,
        ],
  )
