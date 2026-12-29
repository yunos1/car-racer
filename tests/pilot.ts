import type { Path } from '../src/routes'
import type { Vehicle } from '../src/vehicle'
import { clamp, angle } from '../src/data'
export function pilot(v: Vehicle, limit = 23, path: Path = 'main') {
  const p = v.point,
    r = v.road,
    ahead = 6 + v.speed * 0.6
  const dest = (s: number) => r.line(s, path)
  const q = dest(p.s + ahead)
  const err = angle(Math.atan2(q.x - v.pose.x, v.pose.z - q.z) - v.pose.h)
  let target = limit
  for (let s = 0; s < 67; s += 8) {
    const l = p.s + s,
      turn = Math.abs(angle(dest(l + 18).h - dest(l).h))
    const grip = v.lateralGrip(l, r.lane(l, path))
    const max = Math.sqrt((grip * 9.8 * 16) / Math.max(0.01, turn))
    target = Math.min(target, Math.sqrt((max * 0.79) ** 2 + Math.max(0, s - 12) * 4))
  }
  if (Math.abs(err) > 0.5) target = 6
  return {
    gas: clamp((target - v.forward) * 0.43 + 0.075),
    brake: clamp((v.forward - target - 0.3) * 0.42),
    steer: clamp(err * 3.4, -1, 1),
    hand: false,
  }
}
