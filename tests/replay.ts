import R from '@dimforge/rapier3d-compat'
import { Race } from '../src/race'
import { pilot } from './pilot'
import { save } from '../src/save'
import assert from 'node:assert/strict'
await R.init()
export const replaySeed = 14439
export const branchSeed = 745
export function recordLap(branches = false, change = false) {
  save.mode = 0
  save.car = 0
  save.map = 0
  const r = new Race(0, branches ? branchSeed : replaySeed),
    seen = new Set(),
    inputs: string[][] = []
  if (change) r.strategy.queue(3)
  let steering = 0,
    gas = 0,
    brake = 0
  for (let i = 0; i < 1600 && !r.end; i++) {
    const path = branches
      ? r.road.junctions.find((j) => r.progress >= j.start - 70 && r.progress < j.end + 26)?.type
      : 'main'
    const target = pilot(r.v, branches ? 14 : 16, path)
    seen.add(r.v.point.path)
    steering += target.steer
    gas += target.gas
    brake += target.brake
    const input = {
      steer: Math.round(steering),
      gas: Math.round(gas),
      brake: Math.round(brake),
      hand: false,
    }
    steering -= input.steer
    gas -= input.gas
    brake -= input.brake
    inputs.push(
      [
        input.gas ? 'KeyW' : '',
        input.brake ? 'KeyS' : '',
        input.steer < 0 ? 'KeyA' : input.steer > 0 ? 'KeyD' : '',
      ].filter(Boolean),
    )
    for (let j = 0; j < 12; j++) r.tick(input)
  }
  console.log(
    'keyboard lap',
    r.time.toFixed(2),
    's',
    r.penalty,
    'penalty',
    Math.round(r.progress),
    'm',
  )
  if (branches) {
    console.log('Traversed', ...seen)
    assert.deepEqual(seen, new Set(['main', 'dive', 'cut', 'ridge']))
  }
  if (change) assert.equal(r.strategy.pit.stops, 1)
  assert(r.end)
  assert(r.penalty < 4)
  r.v.dispose()
  return inputs
}
if (process.argv[1]?.endsWith('replay.ts')) recordLap(process.argv.includes('branches'))
