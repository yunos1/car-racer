import assert from 'node:assert/strict'
import { FrameBudget } from '../src/performance'

const budget = new FrameBudget()
const feed = (dt: number, count: number) => {
  let changes = 0
  for (let i = 0; i < count; i++) if (budget.sample(dt)) changes++
  return changes
}
assert.equal(feed(0, 200), 0)
assert.equal(feed(1, 200), 0)
assert.equal(feed(1 / 25, 50), 0)
assert.equal(feed(1 / 50, 100), 0)
assert.equal(feed(1 / 25, 200), 2)
assert.equal(budget.level, 2)
assert.equal(feed(1 / 25, 100), 0)
assert.equal(feed(1 / 60, 600), 0)
assert.equal(feed(1 / 60, 900), 2)
assert.equal(budget.level, 0)
assert.equal(feed(1 / 60, 800), 0)
const severe = new FrameBudget()
for (let i = 0; i < 11; i++) assert(!severe.sample(0.08))
assert(severe.sample(0.08))
assert.equal(severe.level, 1)
for (let i = 0; i < 12; i++) severe.sample(0.07)
assert.equal(severe.level, 2)
console.log('Adaptive rendering: spike rejection, slow frames, cooldown and recovery OK')
