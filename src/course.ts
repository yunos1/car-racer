import { WaterFilm } from './film'
import { Atmosphere } from './weather'
import { CatmullRomCurve3, Vector3 } from 'three'
import { angle, clamp, lerp, maps, wrap } from './data'
import { branchHeight, elevation, layout, sectionAt, type Junction, type Path } from './routes'
export const BED = 12
export const POOL = 13
export type Patch = {
  s: number
  d: number
  half: number
  radius: number
  type: 'debris' | 'pool' | 'repair'
}
export type TrackItem = {
  kind: 'boost' | 'jump'
  s: number
  d: number
  width: number
  length: number
  power: number
}
function surface(
  name: string,
  color: string,
  mu: number,
  lat: number,
  roll: number,
  water: number,
  bump: number,
  hz: number,
  sink: number,
  noise: number,
) {
  return { name, color, mu, lat, roll, water, bump, hz, sink, noise }
}
export const surfaces = [
  surface(
    '干沥青',
    '#a1b4ca',
    1.15,
    1.08,
    0.014,
    0,
    0.0015,
    0.94,
    0,
    540,
  ),
  surface(
    '湿沥青',
    '#42baff',
    0.83,
    0.8,
    0.021,
    0.013,
    0.002,
    1,
    0,
    1450,
  ),
  surface(
    '砂石',
    '#deb071',
    0.74,
    0.7,
    0.044,
    0,
    0.023,
    2.3,
    0.015,
    880,
  ),
  surface(
    '沙地',
    '#ffc04d',
    0.61,
    0.65,
    0.086,
    0,
    0.018,
    1.4,
    0.048,
    370,
  ),
  surface(
    '压雪',
    '#f2ffff',
    0.53,
    0.48,
    0.039,
    0,
    0.014,
    1.6,
    0.034,
    1300,
  ),
  surface(
    '黑冰',
    '#7b95ff',
    0.24,
    0.21,
    0.009,
    0,
    0.0005,
    0.6,
    0,
    2550,
  ),
  surface(
    '泥地',
    '#dd8259',
    0.51,
    0.47,
    0.084,
    0.027,
    0.036,
    1.86,
    0.059,
    230,
  ),
  surface(
    '浅水',
    '#1ee4d8',
    0.67,
    0.61,
    0.034,
    0.113,
    0.006,
    1.3,
    0.012,
    2250,
  ),
  surface(
    '裸岩',
    '#ac9996',
    0.93,
    0.88,
    0.024,
    0,
    0.028,
    1.04,
    0.002,
    805,
  ),
  surface(
    '湿土',
    '#c7aa83',
    0.79,
    0.73,
    0.049,
    0.008,
    0.017,
    1.25,
    0.023,
    410,
  ),
  surface('木桥', '#f3d296', 0.89, 0.82, 0.022, 0, 0.011, 9, 0, 170),
  surface(
    '盐壳',
    '#fff2dc',
    0.96,
    0.89,
    0.018,
    0,
    0.006,
    2.65,
    0.004,
    1020,
  ),
  surface(
    '水底',
    '#28e5ff',
    0.84,
    0.79,
    0.031,
    0.15,
    0.004,
    1.1,
    0.01,
    320,
  ),
  surface(
    '积水',
    '#3385ff',
    0.46,
    0.39,
    0.05,
    0.24,
    0.009,
    1,
    0.01,
    1900,
  ),
]
// Base friction belongs to the road. Both player and rivals lose grip
// progressively on wet pavement and through standing water.
export function surfaceGrip(base: number, water: number, speed: number) {
  const wetLoss = base === 0 ? 0.26 : base === 1 ? 0.12 : 0.06
  const spray = clamp((water - 0.55) / 0.45) * clamp((speed - 15) / 25)
  return (1 - wetLoss * water) * (1 - 0.12 * spray)
}
export type RoutePoint = {
  x: number
  z: number
  y: number
  h: number
  s: number
  d: number
  grade: number
  path: Path
}
// Cache the ten immutable centerlines only. Every race still owns its
// weather, shortcuts, tracks, surface water and event state.
const centerlines = new Map<number, { length: number; points: Vector3[] }>()
function centerline(id: number, reverse: boolean) {
  const key = id * 2 + Number(reverse)
  const cached = centerlines.get(key)
  if (cached) return cached
  const curve = new CatmullRomCurve3(
    maps[id].points.map(([x, z]) => new Vector3(x, 0, z)), true,
  )
  curve.arcLengthDivisions = 2048
  const length = curve.getLength(), n = Math.ceil(length / 2)
  const points = Array.from({ length: n }, (_, i) => {
    const u = (reverse ? wrap(-i, n) : i) / n
    const p = curve.getPointAt(u)
    p.y = elevation(id, u)
    return p
  })
  const line = { length, points }
  centerlines.set(key, line)
  return line
}

export class Course extends Atmosphere {
  readonly points: readonly Vector3[]
  length: number
  step: number
  n: number
  width: number
  junctions: Junction[]
  readonly tunnel: number[]
  cutOpen = false
  film: WaterFilm
  gust = 0
  dusk = 0
  blackout = false
  patches: Patch[] = []
  trackItems: TrackItem[] = []
  ruts = new Map<number, number>()
  snow = 0
  time = 0
  wind = 0
  stormIce = 0
  constructor(
    public id = 0,
    public reverse = false,
    weather = 0,
    public fork = true,
  ) {
    super(weather)
    const m = maps[id]
    this.width = m.width
    const line = centerline(id, reverse)
    this.length = line.length
    this.points = line.points
    const [a, b] = id === 1 ? [0.302, 0.378] : [0.397, 0.459]
    this.tunnel = (reverse ? [1 - b, 1 - a] : [a, b]).map((t) => t * this.length)
    this.n = line.points.length
    this.step = this.length / this.n
    this.film = new WaterFilm(this.n, this.step)
    this.junctions = fork ? layout(id, this.n, this.step, reverse) : []
    const layouts: [TrackItem['kind'], number, number][] = [
      ['boost', 0.13, 0],
      ['jump', 0.27, 0],
      ['boost', 0.42, 0],
      ['jump', 0.59, 0],
      ['boost', 0.76, 0],
      ['jump', 0.9, 0],
    ]
    const shift = [0, 0.035, -0.018, 0.022, -0.028][id] || 0
    this.trackItems = layouts.map(([kind, fraction, d], index) => {
      let s = wrap((fraction + shift) * this.length, this.length)
      for (let tries = 0; tries < 18; tries++) {
        const part = this.section(s)
        if (!part?.inRoad && Math.abs(this.at(s).y) > 0.08) break
        s = wrap(s + 11, this.length)
      }
      return {
        kind,
        s,
        d,
        width: this.width * 1.55,
        length: kind === 'boost' ? 6.4 : 8.2,
        power: kind === 'boost' ? 5.4 + (index % 2) * 0.8 : 0,
      }
    })
  }
  update(dt: number) {
    this.time += dt
    this.advance(dt)
    this.film.update(this.wet, this.sky, dt)
    this.snow = clamp(this.snow + dt * (this.weather === 3 ? 0.008 : -0.003))
    this.wind =
      this.gust + (this.weather === 4 ? 13 : this.id === 0 ? 5 : 1) * Math.sin(this.time * 0.72)
  }
  section(s: number) {
    return sectionAt(this.junctions, this.length, this.width, s)
  }
  inTunnel(s: number, path: Path) {
    const [a, b] = this.tunnel
    return path === 'main' && s >= a && s <= b
  }
  path(s: number, d: number): Path {
    const part = this.section(s)
    return part?.inRoad && d * part.j.side > (part.main + part.inner) / 2 ? part.j.type : 'main'
  }
  lane(s: number, path: Path) {
    if (path === 'main') return 0
    const part = this.section(s)
    return part?.j.type === path ? part.center * part.j.side : 0
  }
  // s measures shared race progress. d remains relative to the original spine,
  // even on a separately graded road. It never jumps when two roads merge.
  bounds(s: number, path: Path = 'main') {
    const w = this.width + 2,
      part = this.section(s)
    if (!part) return [-w, w]
    const { j, inner, outer, main, inRoad } = part
    if (path === j.type && inRoad) return j.side > 0 ? [inner, outer] : [-outer, -inner]
    const limit =
      j.type === 'cut' && !this.cutOpen && !inRoad && wrap(s, this.length) < j.start
        ? Math.min(main, 3.85 + -part.distance * 0.22)
        : main
    return j.side > 0 ? [-w, limit] : [-limit, w]
  }
  at(s: number, d = 0, path: Path = this.path(s, d)): RoutePoint {
    const f = wrap(s / this.step, this.n),
      i = Math.floor(f),
      a = this.points[i],
      b = this.points[(i + 1) % this.n]
    const prev = this.points[wrap(i - 1, this.n)],
      next = this.points[(i + 2) % this.n]
    const h = Math.atan2(
      lerp(b.x - prev.x, next.x - a.x, f - i),
      -lerp(b.z - prev.z, next.z - a.z, f - i),
    )
    const height = (index: number, p: Vector3) => {
      if (path === 'main') return p.y
      const part = this.section(index * this.step)
      return part?.j.type === path ? branchHeight(part, p.y, this.id) : p.y
    }
    const y0 = height(i, a),
      y1 = height(i + 1, b)
    const curvature =
      angle(Math.atan2(next.x - a.x, a.z - next.z) - Math.atan2(b.x - prev.x, prev.z - b.z)) /
      this.step
    return {
      path,
      x: lerp(a.x, b.x, f - i) + Math.cos(h) * d,
      z: lerp(a.z, b.z, f - i) + Math.sin(h) * d,
      y: lerp(y0, y1, f - i),
      s: wrap(s, this.length),
      d,
      h,
      grade: (y1 - y0) / (this.step * Math.max(0.3, 1 - d * curvature)),
    }
  }
  line(s: number, path: Path, offset = 0) {
    const sample = (u: number) => this.at(u, this.lane(u, path) + offset, path)
    const p = sample(s),
      a = sample(s - 1),
      b = sample(s + 1)
    const scale = Math.hypot(b.x - a.x, b.z - a.z) / 2
    const h = Math.atan2(b.x - a.x, a.z - b.z)
    return { ...p, h, scale, grade: (b.y - a.y) / Math.max(0.5, scale * 2) }
  }
  locate(x: number, z: number, hint: number, previous?: RoutePoint): RoutePoint {
    const idx = Math.round(hint / this.step)
    let best = Infinity,
      t = 0
    for (let k = idx - 6; k <= idx + 6; k++) {
      const i = wrap(k, this.n),
        a = this.points[i],
        b = this.points[(i + 1) % this.n]
      const dx = b.x - a.x,
        dz = b.z - a.z,
        u = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))
      const dist = (x - a.x - u * dx) ** 2 + (z - a.z - u * dz) ** 2
      if (dist < best) {
        best = dist
        t = (k + u) * this.step
      }
    }
    // Correct the segment projection for the interpolated normal at large
    // offsets. The iteration avoids progress jitter on tight inner bends.
    for (let n = 0; n < 3; n++) {
      const r = this.at(t, 0, 'main'),
        dx = x - r.x,
        dz = z - r.z
      const d = dx * Math.cos(r.h) + dz * Math.sin(r.h)
      const residual = dx * Math.sin(r.h) - dz * Math.cos(r.h)
      if (Math.abs(residual) < 0.001 || n === 2) {
        let path = this.path(t, d)
        const part = this.section(t)
        if (previous && part?.inRoad) {
          const last = this.section(previous.s)
          if (last?.inRoad && last.j === part.j) path = previous.path
          else if (path === 'cut' && !this.cutOpen) path = 'main'
        }
        return this.at(t, d, path)
      }
      const curvature = angle(this.at(t + 1, 0, 'main').h - this.at(t - 1, 0, 'main').h) / 2
      t += residual / Math.max(0.25, 1 - d * curvature)
    }
    return this.at(t)
  }
  depth(s: number, d = 0) {
    return Math.max(0, -this.at(s, d).y)
  }
  contains(p: Patch, s: number, d: number) {
    return Math.abs(s - p.s) <= p.half && Math.abs(d - p.d) <= p.radius
  }
  containsItem(item: TrackItem, s: number, d: number) {
    const delta = Math.abs(wrap(s - item.s + this.length * 0.5, this.length) - this.length * 0.5)
    return delta <= item.length * 0.5 && Math.abs(d - item.d) <= item.width * 0.5
  }
  surfaceAt(s: number, d = 0) {
    const u = wrap(s / this.length, 1),
      t = this.reverse ? wrap(1 - u, 1) : u
    const part = this.section(s)
    const path = this.path(s, d)
    if (
      (path === 'dive' || (part?.j.type === 'ridge' && path === 'main')) &&
      this.depth(s, d) > 0.04
    )
      return BED
    if (path === 'dive') return 1
    if (path === 'ridge') return [0, 4, 8, 10, 11][this.id]
    if (path === 'cut') return [2, 5, 3, 6, 7][this.id]
    if (Math.abs(d) > this.width && !part) return [2, 4, 3, 6, 11][this.id]
    switch (this.id) {
      case 1:
        return (t > 0.23 && t < 0.284) || (t > 0.613 && t < 0.698)
          ? 5
          : (t > 0.45 && t < 0.55) || (t > 0.81 && t < 0.9)
            ? 8
            : 4
      case 2:
        return (t > 0.33 && t < 0.48) || (t > 0.71 && t < 0.81) ? 3 : t > 0.5 && t < 0.64 ? 8 : 2
      case 3:
        return (t > 0.165 && t < 0.231) || (t > 0.74 && t < 0.804)
          ? 10
          : (t > 0.38 && t < 0.42) || (t > 0.83 && t < 0.865)
            ? 7
            : (t > 0.29 && t < 0.46) || (t > 0.59 && t < 0.72)
              ? 6
              : 9
      case 4:
        return (t > 0.23 && t < 0.34) || (t > 0.67 && t < 0.742) ? 7 : 11
      default:
        return (t > 0.31 && t < 0.35) || (t > 0.73 && t < 0.75) ? 7 : t > 0.61 && t < 0.7 ? 1 : 0
    }
  }
  substrate(s: number, d = 0) {
    for (const p of this.patches)
      if (p.type === 'pool' && this.contains(p, wrap(s, this.length), d)) return POOL
    return this.surfaceAt(s, d)
  }
  exposure(s: number, d: number) {
    return Math.abs(d) <= this.width + 2 && this.inTunnel(wrap(s, this.length), 'main') ? 0.14 : 1
  }
  moisture(s: number, d: number, surface = this.substrate(s, d), travel = 0) {
    if (surface === BED || surface === POOL || surface === 7) return 1
    // These surfaces are naturally damp even on a sunny day.
    const floor = surface === 1 ? 0.36 : surface === 6 ? 0.28 : surface === 9 ? 0.15 : 0
    if (!this.wet) return floor
    return Math.max(floor, this.film.sample(s, d, this.wet, travel) * this.exposure(s, d))
  }
  ground(s: number, d = 0) {
    const base = this.substrate(s, d)
    return base === 0 && this.moisture(s, d, base) > 0.25 ? 1 : base
  }
  upcoming(s: number, d = 0) {
    const now = this.ground(s, d),
      path = this.path(s, d),
      offset = d - this.lane(s, path)
    for (let m = 4; m <= 400; m += 4) {
      const next = this.ground(s + m, this.lane(s + m, path) + offset)
      if (next !== now) return { next, m }
    }
    return { next: now, m: 0 }
  }
  rut(s: number, d: number, write = 0) {
    const key = Math.floor(wrap(s, this.length)) * 512 + Math.round(d * 3)
    const v = this.ruts.get(key) || 0
    if (write) this.ruts.set(key, Math.min(1, v + write))
    return v
  }
}
