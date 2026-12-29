import { clamp, lerp, wrap } from './data'

export type Branch = 'dive' | 'ridge' | 'cut'
export type Path = 'main' | Branch
export const pathName = { main: '主线', dive: '潜航道', ridge: '云岭高架', cut: '限时捷径' }
export type Junction = {
  type: Branch
  start: number
  end: number
  side: number
  half: number
  reach: number
}

// Positions are fractions of the original circuit. A negative reach puts a road
// on the outside of a right turn. Keep the inside edge clear of the bend radius.
const layouts = [
  [
    [0.093, 0.264, -40],
    [0.647, 0.808, 29],
    [0.344, 0.491, 24],
  ],
  [
    [0.089, 0.251, -39],
    [0.414, 0.562, 29],
    [0.595, 0.736, 21],
  ],
  [
    [0.089, 0.268, -37],
    [0.548, 0.693, 31],
    [0.326, 0.494, 25],
  ],
  [
    [0.086, 0.239, -36],
    [0.633, 0.808, 26],
    [0.369, 0.519, 23],
  ],
  [
    [0.09, 0.266, -44],
    [0.616, 0.808, 34],
    [0.333, 0.502, 28],
  ],
]
export const apron = 36
export const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
export function layout(id: number, n: number, step: number, reverse: boolean) {
  return layouts[id].map(([a, b, reach], i): Junction => ({
    type: (['dive', 'ridge', 'cut'] as const)[i],
    start: Math.round((reverse ? 1 - b : a) * n) * step,
    end: Math.round((reverse ? 1 - a : b) * n) * step,
    side: Math.sign(reach) * (reverse ? -1 : 1),
    half: i === 2 ? 3.65 : 5.35,
    reach: Math.abs(reach),
  }))
}

// Each split starts at a shared pavement fan. After the nose of the barrier,
// the two strips have independent roadbeds, elevations and physical edges.
export function section(j: Junction, distance: number, width: number) {
  const span = j.end - j.start
  const inRoad = distance >= -1e-6
  const wave = Math.sin(Math.PI * clamp(distance / span))
  const nose = 3.85
  const center = nose + j.half + (j.reach - nose - j.half) * wave ** 1.25
  const approach = smooth(1 + distance / apron)
  const outer = lerp(width + 2, center + j.half, approach)
  const inner = center - j.half
  const main = inRoad ? Math.min(inner, lerp(nose, width + 2, smooth(distance / 39))) : outer
  return { j, inRoad, distance, outer, inner, main, center: center * approach, wave }
}
export type Section = ReturnType<typeof section>

// A smooth vertical profile in physical map coordinates so reversing a race
// traverses exactly the same hills. Preserve a short, level starting grid.
export function elevation(id: number, t: number) {
  const [[a, b], [c, d]] = layouts[id]
  const peak = [24, 16, 19, 20, 21][id]
  const knots = [
    [0, 3],
    [0.032, 3],
    [a, 4.5],
    [(a + b) / 2, [17, 19, 17, 13, 19][id]],
    [b, 4.5],
    ...(id === 1
      ? [[0.335, 19]]
      : [
          [0.365, [18, 21, 16, 15, 15][id]],
          [0.412, 12],
          [(0.412 + c) / 2, id === 2 ? 16 : peak],
        ]),
    [c, 4.5],
    [(c + d) / 2, -[7, 6, 5.7, 6.5, 8][id]],
    [d, 4.5],
    ...(id === 1
      ? [
          [0.706, peak],
          [0.79, 15],
        ]
      : id === 2
        ? [[0.795, peak]]
        : []),
    [id === 1 ? 0.873 : 0.89, id === 1 ? 26 : id === 3 ? 13 : 16],
    [0.98, 3],
    [1, 3],
  ]
  for (let i = 1; i < knots.length; i++) {
    const [u, y] = knots[i],
      [v, prev] = knots[i - 1]
    if (t <= u) return lerp(prev, y, smooth((t - v) / (u - v)))
  }
  return 3
}

export function branchHeight(part: Section, base: number, id: number) {
  if (!part.inRoad) return base
  const destination =
    part.j.type === 'dive' ? -[8, 7, 6, 6, 9][id] : part.j.type === 'ridge' ? 12 : base + 2
  // Tangent at both ends, including the small rounding to the mesh grid.
  return part.j.type === 'cut'
    ? base + 2 * part.wave ** 2
    : lerp(4.5, destination, part.wave ** 2) + (base - 4.5) * (1 - smooth(part.distance / 10))
}

export function sectionAt(junctions: Junction[], length: number, width: number, s: number) {
  s = wrap(s, length)
  for (const j of junctions) {
    const dist = Math.min(s - j.start, j.end - s)
    if (dist >= -apron) return section(j, dist, width)
  }
}
