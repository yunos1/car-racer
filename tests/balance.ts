import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { maps } from '../src/data'
import { Race } from '../src/race'
import { save } from '../src/save'
import { dt } from '../src/vehicle'
await R.init()

// Compare the same three drivers on the same surfaces. Isolate target pace
// from random caps, player collisions, weather transitions and pit timing.
for (const [map, course] of maps.entries()) {
  for (const reverse of [false, true]) {
    const distributions = []
    for (const level of [0, 1, 2]) {
      Object.assign(save, { mode: 2, car: 0, map, reverse, weather: course.weathers[0], level })
      const race = new Race(0, 51)
      race.events.list = []
      const speeds: number[] = []
      const driverTotals = race.rivals.map(() => 0)
      // Sample a full lap at equal distance intervals for each rival.
      const next = race.rivals.map(() => 0)
      const start = race.rivals.map(ai => ai.s)
      for (let i = 0; i < 240 / dt && next.some(n => n < 96); i++) {
        race.time += dt
        race.traffic()
        for (const [index, ai] of race.rivals.entries()) {
          assert(Number.isFinite(ai.v) && ai.v >= 0 && ai.v < 50)
          if (next[index] >= 96 || ai.s - start[index] < race.road.length * (next[index] + 1) / 96) continue
          speeds.push(ai.v)
          driverTotals[index] += ai.v / 96
          next[index]++
        }
      }
      race.v.dispose()
      assert.deepEqual(next, [96, 96, 96])
      speeds.sort((a, b) => a - b)
      const percentile = (q: number) => speeds[Math.floor(speeds.length * q)]
      const stats = [percentile(0.1), percentile(0.5), percentile(0.9)]
      assert(stats[0] > 5 && stats[2] > stats[0] * 1.1 && stats[2] < 36)
      const previous = distributions.at(-1)
      if (previous) {
        for (const [i, speed] of driverTotals.entries()) {
          const ratio = speed / previous.driverTotals[i]
          assert(ratio > 1.04 && ratio < 1.4, JSON.stringify({ map, reverse, level, ratio }))
        }
        assert(stats[1] > previous.stats[1] && stats[2] > previous.stats[2])
      }
      distributions.push({ stats, driverTotals })
    }
    console.log('AI speed p10/p50/p90 m/s', map, reverse ? 'reverse' : 'forward',
      distributions.map(d => d.stats.map(n => n.toFixed(1)).join('/')).join(' → '))
  }
}
console.log('5 maps × 2 directions × 3 levels × 3 rivals OK')
