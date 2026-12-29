import R from '@dimforge/rapier3d-compat'
import assert from 'node:assert/strict'
import { cars, defaultTune, wrap } from '../src/data'
import { Vehicle, dt } from '../src/vehicle'
import { Course } from '../src/course'
import { pilot } from './pilot'
import type { Path } from '../src/routes'

await R.init()
let failures = 0
for (let id = 0; id < 5; id++)
  for (const reverse of [false, true]) {
    const r = new Course(id, reverse)
    for (const path of ['main', 'dive', 'ridge', 'cut'] as const) {
      const route = r.junctions.find((j) => j.type === path)
      const c = cars[0],
        v = new Vehicle(r, c, defaultTune(c))
      r.cutOpen = path === 'cut'
      v.reset(route ? route.start - 74 : 0, 0, route ? 14 : 0)
      const end = route ? route.end + 65 : r.length
      let progress = v.point.s,
        hits = 0,
        maxDepth = 0,
        seen = new Set<Path>(),
        worst = 0
      for (let i = 0; i < (route ? 11000 : 25500) && progress < end; i++) {
        const prev = v.point
        v.step(pilot(v, path === 'main' ? 18 : path === 'cut' && id === 1 ? 10 : 13, path))
        progress += wrap(v.point.s - prev.s + r.length / 2, r.length) - r.length / 2
        r.update(dt)
        hits += +(v.impact > 0)
        seen.add(v.point.path)
        maxDepth = Math.max(maxDepth, v.depth)
        worst = Math.max(worst, Math.abs(v.point.d - r.lane(v.point.s, path)))
      }
      const ok =
        progress >= end &&
        hits === 0 &&
        seen.has(path) &&
        v.point.path === 'main' &&
        ((path !== 'dive' && path !== 'main') || maxDepth > 5)
      console.log(
        id,
        reverse ? '-' : '+',
        path,
        ok ? 'OK' : 'FAILED',
        hits,
        'hits',
        worst.toFixed(1),
        'dev',
        maxDepth.toFixed(1),
        'depth',
        ok
          ? ''
          : [
              progress.toFixed(),
              (v.point.s / r.length).toFixed(3),
              v.surface,
              v.point.grade.toFixed(2),
              v.speed.toFixed(1),
              ...seen,
            ].join(' '),
      )
      if (!ok) failures++
      v.dispose()
      r.ruts.clear()
    }
  }
assert.equal(failures, 0)
