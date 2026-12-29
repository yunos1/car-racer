import * as T from 'three'
import { add, batch, box, canvasTex, cyl, lit, mat, sheet, tau } from './art'
import { clamp, lerp, paints, type Car, type Tune } from './data'

// Stations are in metres. The origin is on the ground between the axles, nose at -Z.
type Pt = number[]
type Rail = (u: number) => Pt
const range = (a: number, b: number, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n))
const curve = (a: Pt, b: Pt, t: number) => a.map((x, i) => lerp(x, b[i], t))
const ease = (v: number) => {
  const t = clamp(v)
  return t * t * (3 - 2 * t)
}
const bell = (v: number) => Math.exp(-v * v)
function panel(g: T.Group, m: T.Material, rail: (u: number, v: number) => Pt, cols = 14, rows = 4) {
  return sheet(
    g,
    m,
    range(0, 1, rows).map((v) => range(0, 1, cols).map((u) => rail(u, v))),
  )
}
function seam(g: T.Group, m: T.Material, fn: Rail, r = 0.0038, n = 20) {
  const path = new T.CatmullRomCurve3(range(0, 1, n).map((u) => new T.Vector3(...fn(u))))
  return add(g, new T.TubeGeometry(path, n, r, 5, false), m)
}
function oval(
  g: T.Group,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const mesh = add(g, new T.SphereGeometry(1, 24, 12), m, x, y, z)
  mesh.scale.set(w, h, d)
  return mesh
}
function weave() {
  const t = canvasTex(512, 256, (c) => {
    c.fillStyle = '#090b0f'
    c.fillRect(0, 0, 512, 256)
    c.lineWidth = 1.7
    for (let i = -2; i <= 33; i++)
      for (let j = -2; j <= 17; j++) {
        const x = i * 16 + 8 * (j % 2),
          y = j * 16
        c.strokeStyle = '#343b40'
        c.beginPath()
        c.moveTo(x - 8, y - 4)
        c.lineTo(x, y - 10)
        c.lineTo(x + 8, y - 4)
        c.lineTo(x + 8, y + 4)
        c.stroke()
        c.strokeStyle = '#191f25'
        c.beginPath()
        c.moveTo(x - 8, y - 4)
        c.lineTo(x - 8, y + 4)
        c.lineTo(x, y + 10)
        c.lineTo(x + 8, y + 4)
        c.stroke()
      }
  })
  t.wrapS = t.wrapT = T.RepeatWrapping
  return t
}

// Individual greenhouse hard points, belt and principal surface heights.
// [scuttle, top of windscreen, roof end, backlight foot, half roof width,
//  waist, nose, tail, ground clearance, arch free space, rear quarter inset]
const profiles: Record<string, number[]> = {
  'Aster S1': [-1.02, -0.208, 0.557, 1.723, 0.685, 0.895, 0.658, 0.989, 0.139, 0.038, 0.26],
  'Boreal R4': [-1.218, -0.482, 1.181, 1.892, 0.726, 0.972, 0.78, 1.042, 0.178, 0.067, 0.19],
  'Dune T6': [-1.181, -0.491, 0.607, 0.846, 0.827, 1.151, 1.028, 1.176, 0.273, 0.11, 0.091],
  'Vela F2': [-1.252, -0.531, 0.981, 1.752, 0.672, 0.923, 0.659, 1.002, 0.146, 0.048, 0.234],
  'Lumen E1': [-1.341, -0.384, 1.276, 2.144, 0.747, 0.963, 0.708, 1.058, 0.149, 0.045, 0.35],
  'Nova C8': [-0.921, -0.213, 0.457, 1.545, 0.647, 0.841, 0.606, 0.903, 0.138, 0.039, 0.252],
}

// One closed silhouette per vehicle, using the same windscreen, roof and
// deck stations as the visible shell. It stays in the shadow pass even when
// the cockpit camera hides the detailed exterior and wheels.
export function shadowHull(parent: T.Group, car: Car) {
  const [a, b, c, d, rw, belt, nose, tail, low] = profiles[car.name]
  const w = car.width / 2,
    l = car.len / 2
  const section = (z: number, side: number, waist: number, top = waist, roof = side * 0.8) => [
    [side * 0.9, low, z],
    [side, waist - 0.06, z],
    [roof, top - 0.055, z],
    [0, top, z],
    [-roof, top - 0.055, z],
    [-side, waist - 0.06, z],
    [-side * 0.9, low, z],
    [side * 0.9, low, z],
  ]
  const cap = (z: number) => Array.from({ length: 8 }, () => [0, low, z])
  const material = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  // Use the far surface to avoid projecting an approximate outline onto
  // the car's own curved panels.
  material.shadowSide = T.BackSide
  const hull = sheet(parent, material, [
    cap(-l),
    section(-l, w * 0.78, nose),
    section(-l + 0.28, w * 0.96, nose + 0.055),
    section(a, w, belt),
    section(b, w, belt, car.roof, rw),
    section(c, w, belt, car.roof, rw),
    section(d, w, tail),
    section(Math.max(l - 0.17, (d + l) / 2), w * 0.96, tail),
    section(l, w * 0.82, tail - 0.04),
    cap(l),
  ])
  hull.castShadow = true
  return hull
}

export function coachwork(
  g: T.Group,
  hood: T.Group,
  car: Car,
  t: Tune,
  brake: T.MeshBasicMaterial,
  detail: boolean,
) {
  const sport = car.name === 'Aster S1',
    rally = car.name === 'Boreal R4',
    truck = car.name === 'Dune T6',
    ev = car.name === 'Lumen E1',
    classic = car.name === 'Nova C8'
  const coupe = sport || classic,
    compact = car.name === 'Vela F2'
  const W = car.width / 2,
    L = car.len / 2,
    B = car.wb / 2,
    r = truck ? 0.414 : 0.346
  const [a, b, c, d, rw, belt, nose, tail, low, free, quarter] = profiles[car.name]
  const R = r + free,
    roof = car.roof
  const depth = truck ? 0.072 : classic ? 0.192 : 0.14
  const lacquer = new T.Color(paints[t.paint]).multiplyScalar(
    t.paint === 1 ? 0.81 : t.paint === 0 ? 0.73 : 0.78,
  )
  const paint = new T.MeshPhysicalMaterial({
    color: lacquer,
    metalness: ev ? 0.36 : 0.46,
    roughness: 0.257,
    clearcoat: 1,
    clearcoatRoughness: 0.092,
    side: T.DoubleSide,
  })
  paint.name = 'metallic base and clear coat'
  const carbon = mat(0x1a2027, 0.31, 0.415),
    rubber = mat(0x0c1016, 0.06, 0.76),
    gap = mat(0x110f0e, 0.04, 0.84),
    satin = mat(0x5b6269, 0.74, 0.323),
    chrome = mat(0xc2c8ce, 0.94, 0.18)
  const piano = mat(0x11161a, 0.38, 0.191),
    stripe = mat(t.sticker === 1 ? 0xe7e4d9 : 0x17202a, 0.35, 0.27)
  const glass = new T.MeshPhysicalMaterial({
    color: 0x0b1a23,
    metalness: 0.28,
    roughness: 0.105,
    clearcoat: 1,
    clearcoatRoughness: 0.067,
    side: T.DoubleSide,
    transparent: detail,
    opacity: detail ? 0.84 : 1,
    depthWrite: !detail,
  })
  glass.name = 'smoked laminated glass'
  const led = lit([0xf1f9ff, 0xffe5b2, 0x8bddff][t.light]),
    marker = lit(0xd42312),
    lens = mat(0x690815, 0.33, 0.168)
  const grille = mat(0xffffff, 0.19, 0.47)
  grille.map = weave()
  const n = detail ? 1 : 0.55
  // Superelliptic corners curve away from both fascias. The same mapping is used
  // for the apertures, trim and body so the lenses stay seated under grazing views.
  const width = (z: number) =>
    W -
    (truck ? 0.017 : 0.046) * (1 - bell((Math.abs(z) - B) / 0.585)) -
    (truck ? 0.029 : 0.049) * Math.pow(Math.abs(z / L), 9)
  const deck = (z: number) =>
    belt +
    (tail - belt) * ease((z + 0.68) / (L + 0.34)) -
    (belt - nose) * Math.pow(clamp((-z - 0.64) / (L - 0.64)), 1.78)
  const crown = (z: number) => 0.046 * bell((z + B) / 0.51) + 0.028 * bell((z - B) / 0.62)
  const drop = (z: number) => low + 0.04 * Math.pow(Math.abs(z / L), 4)
  const arch = (z: number) => {
    const k = Math.abs(Math.abs(z) - B)
    return k <= R ? r + Math.sqrt(Math.max(0, R * R - k * k)) : lerp(r, drop(z), ease((k - R) / 0.045))
  }
  const shoulder = (z: number) => Math.max(deck(z) + crown(z), arch(z) + 0.062)
  const capZ = (z: number, u: number) =>
    z - Math.sign(z) * depth * Math.pow(Math.abs(u), 4.5) * Math.pow(Math.abs(z) / L, 7)
  const surface = (z: number, u: number): Pt => {
    const f = Math.abs(u)
    const y =
      deck(z) +
      0.016 * (1 - f * f) +
      crown(z) * ease((f - 0.34) / 0.47) +
      (0.021 + 0.013 * bell((z - B) / 0.46)) * bell((f - 0.805) / 0.134) -
      0.054 * Math.pow(f, 15) +
      0.014 * bell((f - 0.554) / 0.049) * ease((-z - 0.52) / 0.63)
    return [
      u * width(z),
      lerp(y, Math.max(y, shoulder(z) - 0.032), ease((f - 0.83) / 0.131)),
      capZ(z, u),
    ]
  }
  const stations = new Set(range(-L, L, Math.round(111 * n)))
  for (const side of [-1, 1]) {
    for (const f of range(-Math.PI / 2, Math.PI / 2, Math.round(54 * n)))
      stations.add(side * B + R * Math.sin(f))
    for (const j of [-1, 1])
      for (const x of [0.001, 0.009, 0.023, 0.039, 0.045]) stations.add(side * B + j * (R + x))
  }
  const zs = [...stations]
    .filter((z) => z >= -L && z <= L)
    .sort((a, b) => a - b)
    .filter((v, i, arr) => i === 0 || v - arr[i - 1] > 0.00015)
  const cols = range(-0.984, 0.984, detail ? 42 : 24)
  const top = zs.map((z) => cols.map((x) => surface(z, x)))
  sheet(g, paint, top)
  sheet(
    hood,
    paint,
    top.filter((_, i) => zs[i] < -0.66),
  )
  const flank = (z: number, s: number, v: number): Pt => {
    const start = surface(z, 0.984),
      y0 = start[1],
      bottom = arch(z)
    const f = clamp(v),
      y = lerp(y0, bottom, f)
    const fender = bell((Math.abs(Math.abs(z) - B) - R) / 0.185)
    const tuck = (1 - ease((y - 0.21) / 0.55)) * (1 - 0.79 * fender)
    const x =
      width(z) * 0.984 +
      0.018 * (1 - Math.exp(-f * 26)) -
      0.013 * bell((f - 0.205) / 0.079) -
      0.036 * tuck -
      0.018 * bell((f - 0.728) / 0.16) * (1 - fender) +
      0.01 * bell((f - 0.91) / 0.062) -
      0.013 * ease((f - 0.96) / 0.04)
    return [x * s, y, capZ(z, 0.984)]
  }
  const levels = [
    0, 0.018, 0.053, 0.09, 0.128, 0.17, 0.2, 0.26, 0.35, 0.52, 0.67, 0.743, 0.815, 0.895, 0.926, 0.966,
    1,
  ]
  for (const s of [-1, 1]) {
    sheet(
      g,
      paint,
      zs.map((z) => levels.map((f) => flank(z, s, f))),
    )
    // A continuous rolled lip with a return flange, recessed matte liner and real opening.
    for (const axle of [-B, B]) {
      const samples = zs.filter((z) => Math.abs(z - axle) <= R + 0.043)
      const lip = samples.map((z) => {
        const edge = flank(z, s, 1),
          x = edge[0],
          y = edge[1],
          u = edge[2]
        const dx = clamp((z - axle) / R, -1, 1),
          dy = Math.max(0, (y - r) / R)
        const thick = truck ? 0.061 : rally ? 0.038 : 0.022
        return [
          [x + s * 0.001, y + dy * thick, u + dx * thick],
          [x + s * 0.021, y + dy * thick * 0.73, u + dx * thick * 0.73],
          [x + s * 0.025, y + 0.004, u],
          [x + s * 0.018, y - 0.003, u],
          [x - s * 0.014, y - 0.011, u - dx * 0.008],
        ]
      })
      sheet(g, truck || rally ? carbon : paint, lip)
      sheet(
        g,
        rubber,
        lip.map((row) => [row[4], [s * (W - 0.334), row[4][1] - 0.004, row[4][2]]]),
      )
      sheet(
        g,
        rubber,
        lip.map((row) => [
          [s * (W - 0.336), row[4][1], row[4][2]],
          [s * (W - 0.336), low, row[4][2]],
        ]),
      )
    }
    const sill = B - R - 0.038
    sheet(
      g,
      truck ? carbon : piano,
      range(-sill, sill, 22).map((z) => {
        const x = flank(z, s, 1)[0]
        return [
          [x, low + 0.046, z],
          [s * (W - 0.015), low + 0.015, z],
          [s * (W - 0.007), low - 0.014, z],
          [x - s * 0.116, low - 0.017, z],
        ]
      }),
    )
    if (truck) box(g, satin, s * (W + 0.017), low - 0.067, 0, 0.142, 0.054, 2 * sill, 0.023)
    const cut = (x: number, h: number) =>
      seam(
        g,
        gap,
        (u) => {
          const f = lerp(0.02, 0.964, u),
            z = x + h * (u - 0.5) - 0.062 * Math.pow(u, 6)
          const p = flank(z, s, f)
          p[0] += s * 0.002
          return p
        },
        0.0037,
      )
    const doorFront = clamp(a + 0.13, -sill + 0.038, -0.56),
      doorEnd = coupe ? 0.582 : truck ? 0.56 : clamp(B - R - 0.135, 0.517, 0.875)
    const split = truck ? -0.107 : ev ? 0.065 : -0.019
    cut(doorFront, -0.096)
    cut(doorEnd, -0.127)
    if (!coupe) cut(split, -0.044)
    for (const h of coupe ? [doorEnd - 0.151] : [split - 0.145, doorEnd - 0.135]) {
      const [x, y, z] = flank(h, s, 0.167)
      oval(g, gap, x + s * 0.005, y, z, 0.008, 0.018, 0.097)
      box(g, ev ? carbon : paint, x + s * 0.016, y + 0.006, z, 0.024, 0.022, 0.166, 0.01)
      if (detail) box(g, chrome, x + s * 0.028, y + 0.01, z, 0.004, 0.004, 0.128)
    }
    // Pressed-in channels running back from the headlamps.
    for (const target of [g, hood]) {
      seam(
        target,
        gap,
        (u) => {
          const z = lerp(-L + 0.112, a - 0.028, u),
            p = surface(z, s * (0.685 + 0.066 * u))
          p[1] += 0.002
          return p
        },
        0.0039,
        27,
      )
    }
    if (t.sticker) {
      for (const obj of [g, hood])
        panel(
          obj,
          stripe,
          (u, v) => {
            const p = surface(lerp(-L, a + 0.01, u), s * lerp(0.038, 0.234, v))
            p[1] += 0.004
            return p
          },
          32,
          4,
        )
    }
  }
  box(g, rubber, 0, low + 0.054, 0, W * 1.33, 0.113, L * 1.94, 0.049)

  // Greenhouse cross sections share a curved edge with the side glass. Both the
  // windscreen and the backlight have compound curvature and a black ceramic border.
  const roofAt = (z: number) => roof - 0.021 * Math.pow((z - (b + c) * 0.5) / ((c - b) * 0.5), 2)
  const roofLine = (u: number, z: number): Pt => [
    rw * u,
    roofAt(z) - 0.028 * u * u - 0.046 * Math.pow(u, 8),
    z,
  ]
  const screen = (rear: boolean, u: number, v: number) => {
    const bottom = rear ? d : a,
      upper = rear ? c : b
    const start = surface(bottom, u * (rear ? 0.865 : 0.881)),
      end = roofLine(u, upper)
    const p = curve(start, end, v)
    p[1] += 0.036 * Math.sin(v * Math.PI) + 0.018 * (1 - u * u) * (1 - v)
    p[2] += (rear ? 1 : -1) * ((1 - u * u) * 0.086 * (1 - v) + 0.031 * Math.sin(Math.PI * v))
    return p
  }
  panel(g, paint, (u, v) => roofLine(2 * u - 1, lerp(b, c, v)), 32, 12)
  if (t.sticker)
    for (const s of [-1, 1])
      panel(g, stripe, (u, v) => {
        const p = roofLine((s * lerp(0.038, 0.234, v) * W) / rw, lerp(b, c, u))
        p[1] += 0.003
        return p
      })
  for (const rear of [false, true]) {
    const edge = rear ? (coupe ? 0.812 : 0.907) : 0.949
    const rim = rear ? 0.951 : 0.965,
      lower = rear ? 0.088 : 0.055
    const glassEdge = (v: number) => edge + v * (rear ? 0.067 : 0.019)
    panel(
      g,
      glass,
      (u, v) => {
        const f = lerp(lower, rim, v)
        return screen(rear, (u * 2 - 1) * glassEdge(f), f)
      },
      detail ? 30 : 17,
      detail ? 12 : 7,
    )
    for (const s of [-1, 1]) {
      panel(g, paint, (u, v) => screen(rear, s * lerp(glassEdge(v), 1, u), v), 6, 13)
      seam(g, piano, (f) => screen(rear, s * glassEdge(f), f), 0.009, 19)
    }
    for (const [v0, v1] of [
      [0, lower],
      [rim, 1],
    ]) {
      panel(
        g,
        piano,
        (u, v) => {
          const f = lerp(v0, v1, v)
          return screen(rear, (u * 2 - 1) * glassEdge(f), f)
        },
        30,
        2,
      )
    }
    if (!rear) {
      for (const offset of [-0.51, 0.296])
        seam(
          g,
          carbon,
          (u) => {
            const p = screen(false, offset + u * 0.73, 0.087 + 0.025 * u)
            p[2] -= 0.009
            return p
          },
          0.009,
          16,
        )
    } else {
      if (detail)
        for (let k = 1; k <= 9; k++)
          seam(
            g,
            satin,
            (u) => {
              const p = screen(true, (u - 0.5) * 1.57, 0.11 + 0.079 * k)
              p[2] += 0.002
              return p
            },
            0.001,
            18,
          )
      seam(
        g,
        brake,
        (u) => {
          const p = screen(true, (u - 0.5) * 0.416, 0.922)
          p[2] += 0.005
          return p
        },
        0.012,
        10,
      )
    }
    // Close the small curved cowl between the sheet metal and bottom of the glass.
    panel(
      g,
      paint,
      (u, v) => {
        const x = u * 2 - 1
        return curve(surface(rear ? d : a, x * (rear ? 0.865 : 0.881)), screen(rear, x, 0), v)
      },
      32,
      2,
    )
  }
  for (const s of [-1, 1]) {
    const sideWindow = (u: number, v: number) => {
      const front = screen(false, s, v),
        back = screen(true, s, v),
        p = curve(front, back, u)
      const z = lerp(a, d, u)
      const sill = surface(z, s * lerp(0.881, 0.865, u))
      const chord = curve(screen(false, s, 0), screen(true, s, 0), u)
      p[1] +=
        (sill[1] - chord[1]) * (1 - v) +
        v * (roofAt(lerp(b, c, u)) - roofAt(b)) +
        0.013 * Math.sin(Math.PI * v) * Math.sin(Math.PI * u)
      p[0] +=
        s *
        ((Math.abs(sill[0]) - Math.abs(chord[0])) * (1 - v) +
          0.022 * Math.sin(Math.PI * v) * Math.sin(Math.PI * u))
      return p
    }
    const left = (v: number) => 0.042 + 0.028 * (1 - v) ** 5
    const right = (v: number) => 1 - quarter * (1 - 0.52 * v) - 0.049 * Math.pow(v, 6)
    const lowGlass = 0.034,
      topGlass = 0.946
    panel(
      g,
      glass,
      (u, v) => {
        const f = lerp(lowGlass, topGlass, v)
        return sideWindow(lerp(left(f), right(f), u), f)
      },
      25,
      12,
    )
    panel(g, paint, (u, v) => sideWindow(left(v) * u, v), 5, 12)
    panel(g, paint, (u, v) => sideWindow(lerp(right(v), 1, u), v), 9, 12)
    for (const [lo, hi] of [
      [0, lowGlass],
      [topGlass, 1],
    ]) {
      panel(
        g,
        piano,
        (u, v) => {
          const f = lerp(lo, hi, v)
          return sideWindow(lerp(left(f), right(f), u), f)
        },
        24,
        3,
      )
    }
    const center = coupe ? 0.568 : ev ? 0.446 : truck ? 0.515 : 0.391
    for (const ratio of ev ? [center, 0.708] : [center]) {
      panel(
        g,
        piano,
        (u, v) => {
          const p = sideWindow(ratio + (u - 0.5) * (coupe ? 0.028 : 0.05) + v * 0.022, v)
          p[0] += s * 0.009
          return p
        },
        3,
        10,
      )
    }
    for (const fn of [left, right]) seam(g, piano, (v) => sideWindow(fn(v), v), 0.009, 15)
    seam(g, ev || classic ? chrome : piano, (u) => sideWindow(u, lowGlass), 0.009, 31)
    seam(g, paint, (u) => sideWindow(u, 1), 0.012, 27)
    const mZ = a + 0.34
    seam(
      g,
      carbon,
      (u) => [s * (W - 0.166 + u * 0.239), belt + 0.022 + 0.093 * u, mZ + 0.064 * u],
      truck ? 0.039 : 0.025,
      6,
    )
    oval(g, piano, s * (W + 0.061), belt + 0.132, mZ + 0.05, 0.139, 0.061, 0.091)
    oval(g, truck ? carbon : paint, s * (W + 0.063), belt + 0.158, mZ + 0.033, 0.139, 0.049, 0.078)
    oval(g, chrome, s * (W + 0.065), belt + 0.135, mZ + 0.118, 0.109, 0.043, 0.013)
    if (detail)
      seam(g, led, (u) => [s * (W + 0.113 + u * 0.074), belt + 0.134, mZ - 0.032 + 0.036 * u], 0.004, 7)
    if (ev || rally)
      seam(
        g,
        satin,
        (u) => [
          s * rw * 0.846,
          roofAt(lerp(b, c, u)) + 0.016 + 0.018 * Math.sin(u * Math.PI),
          lerp(b, c, u),
        ],
        0.016,
        19,
      )
  }
  if (detail) {
    // Dark seats and cabin under the tinted glass create real parallax.
    for (const s of [-1, 1]) {
      const x = s * 0.368
      box(g, rubber, x, belt + 0.016, 0.306, 0.49, 0.474, 0.186, 0.083).rotation.x = 0.19
      box(g, carbon, x, roof - 0.211, 0.382, 0.26, 0.158, 0.139, 0.061)
      for (const j of [-1, 1])
        box(g, carbon, x + j * 0.192, belt + 0.026, 0.229, 0.098, 0.343, 0.144, 0.041).rotation.x = 0.186
    }
    box(g, rubber, 0, belt + 0.016, a + 0.194, 1.393, 0.072, 0.41, 0.031)
    box(g, carbon, 0, belt + 0.038, d - 0.206, rw * 1.81, 0.079, 0.388, 0.026)
  }
  if (truck) {
    // Open cargo box: deep shadow, ribs and raised rail caps.
    const z0 = d + 0.015,
      z1 = L - 0.032,
      q = (z0 + z1) / 2
    box(g, rubber, 0, tail + 0.036, q, 1.719, 0.048, z1 - z0)
    for (let i = -6; i <= 6; i++)
      box(g, carbon, i * 0.124, tail + 0.059, q, 0.059, 0.018, z1 - z0 - 0.035, 0.007)
    for (const s of [-1, 1]) {
      box(g, paint, s * 0.878, tail + 0.107, q, 0.136, 0.205, z1 - z0, 0.036)
      box(g, carbon, s * 0.878, tail + 0.215, q, 0.145, 0.023, z1 - z0 + 0.005, 0.009)
    }
    box(g, paint, 0, tail + 0.098, z1 - 0.055, 1.82, 0.198, 0.124, 0.027)
    box(g, carbon, 0, tail + 0.205, z1 - 0.055, 1.83, 0.025, 0.126, 0.008)
    box(g, piano, 0, tail + 0.126, z1 + 0.015, 0.268, 0.059, 0.019, 0.009)
  } else if (!coupe) {
    panel(
      g,
      carbon,
      (u, v) => {
        const x = 2 * u - 1
        return [
          x * rw * 1.035,
          roof - 0.012 - 0.053 * x * x + v * 0.006,
          c - 0.073 + v * (rally ? 0.34 : 0.269),
        ]
      },
      20,
      3,
    )
    seam(
      g,
      paint,
      (u) => {
        const x = u * 2 - 1
        return [x * rw * 1.035, roof - 0.01 - 0.053 * x * x, c + (rally ? 0.266 : 0.195)]
      },
      0.021,
      24,
    )
  } else {
    // A low ducktail follows the deck curvature rather than a floating box wing.
    panel(
      g,
      classic ? paint : piano,
      (u, v) => {
        const f = (u * 2 - 1) * 0.878
        const p = surface(L - 0.118 + 0.116 * v, f)
        p[1] += 0.006 + 0.046 * v * v * (1 - 0.58 * f * f)
        return p
      },
      36,
      6,
    )
    panel(
      g,
      paint,
      (u, v) => {
        const f = (u * 2 - 1) * 0.878,
          p = surface(L - 0.002, f)
        p[1] += v * (0.006 + 0.046 * (1 - 0.58 * f * f))
        return p
      },
      36,
      2,
    )
    for (const s of [-1, 1])
      seam(
        g,
        gap,
        (u) => {
          const p = surface(lerp(d, L - 0.079, u), s * (0.753 - 0.051 * u))
          p[1] += 0.003
          return p
        },
        0.0035,
        16,
      )
  }
  if (!classic) {
    const fin = oval(g, carbon, 0, roofAt(c - 0.14) + 0.016, c - 0.14, 0.031, 0.04, 0.109)
    fin.rotation.x = -0.21
  }

  // Fascia, lower valance, lamp bezels and luminous ribbons follow the same
  // section. Submillimetre layer offsets prevent flicker between lenses.
  for (const face of [-1, 1]) {
    const rear = face > 0,
      z = L * face,
      H = rear ? tail : nose,
      w = width(z)
    const facePoint = (x: number, y: number, offset = 0): Pt => {
      const u = x / w,
        t = clamp((H - y) / (H - low))
      return [
        x,
        y,
        face *
          (L -
            depth * Math.pow(Math.abs(u), 4.5) +
            offset +
            0.023 * Math.sin(t * Math.PI) -
            0.073 * ease((t - 0.739) / 0.261)),
      ]
    }
    const edge = (u: number, v: number) => {
      const x = u * 0.984,
        top = surface(z, x)
      const p = facePoint(top[0], lerp(top[1], drop(z), v))
      p[2] = lerp(top[2], p[2], ease(v * 6))
      return p
    }
    panel(g, paint, (u, v) => edge(2 * u - 1, v), 42, 17)
    for (const s of [-1, 1]) panel(g, paint, (u, v) => curve(edge(s, v), flank(z, s, v), u), 3, 20)
    const ribbon = (
      m: T.Material,
      x0: number,
      x1: number,
      y0: (u: number) => number,
      y1: (u: number) => number,
      off: number,
      steps = 22,
    ) => panel(g, m, (u, v) => facePoint(lerp(x0, x1, u), lerp(y0(u), y1(u), v), off), steps, 3)
    const yLip = low + 0.038
    ribbon(
      carbon,
      -w * 0.982,
      w * 0.982,
      (u) => yLip - 0.06 + 0.035 * (2 * u - 1) ** 4,
      (u) => yLip + 0.076 + 0.026 * (2 * u - 1) ** 4,
      0.017,
      40,
    )
    panel(
      g,
      piano,
      (u, v) => {
        const p = facePoint((2 * u - 1) * w * 0.982, yLip - 0.048 + 0.029 * (2 * u - 1) ** 4, 0.012)
        p[2] += face * (0.06 - 0.17 * v)
        return p
      },
      34,
      2,
    )
    if (rear) {
      ribbon(
        piano,
        -w * 0.898,
        w * 0.898,
        (u) => H - 0.216 + 0.051 * (2 * u - 1) ** 2,
        (u) => H - 0.075 + 0.025 * (2 * u - 1) ** 2,
        0.009,
        40,
      )
      if (!classic && !truck) {
        const y = (u: number) => H - 0.141 + 0.056 * (2 * u - 1) ** 2
        ribbon(
          lens,
          -w * 0.934,
          w * 0.934,
          (u) => y(u) - 0.023,
          (u) => y(u) + 0.019,
          0.015,
          46,
        )
        ribbon(
          brake,
          -w * 0.932,
          w * 0.932,
          (u) => y(u) - 0.006,
          (u) => y(u) + 0.005,
          0.021,
          46,
        )
      }
      ribbon(
        carbon,
        -w * 0.95,
        w * 0.95,
        () => yLip - 0.02,
        (u) => yLip + 0.141 + 0.075 * (2 * u - 1) ** 4,
        0.024,
        32,
      )
      for (let i = -2; i <= 2; i++) {
        const x = i * 0.164
        box(g, piano, x, yLip + 0.01, L - 0.045, 0.018, 0.132, 0.166, 0.006)
      }
      const plateY = (H + low) * 0.5 + 0.006
      ribbon(
        carbon,
        -0.297,
        0.297,
        (u) => plateY - 0.084 + 0.013 * (2 * u - 1) ** 2,
        (u) => plateY + 0.082 - 0.008 * (2 * u - 1) ** 2,
        0.01,
      )
      const plate = canvasTex(640, 140, (ctx) => {
        ctx.fillStyle = '#181c22'
        ctx.fillRect(0, 0, 640, 140)
        ctx.strokeStyle = '#777d80'
        ctx.lineWidth = 3
        ctx.strokeRect(4, 4, 632, 132)
        ctx.fillStyle = '#e2e4e6'
        ctx.font = 'italic 600 76px Arial'
        ctx.textAlign = 'center'
        ctx.fillText(car.name.toUpperCase().split('').join(' '), 320, 98, 533)
        for (const x of [22, 618]) {
          ctx.beginPath()
          ctx.arc(x, 70, 5, 0, tau)
          ctx.fill()
        }
      })
      add(
        g,
        new T.PlaneGeometry(0.501, 0.111),
        new T.MeshStandardMaterial({ map: plate, roughness: 0.39 }),
        ...facePoint(0, plateY, 0.016),
      )
      for (const s of [-1, 1]) {
        seam(
          g,
          gap,
          (u) => facePoint(s * (0.748 - 0.085 * u) * w, lerp(H - 0.042, plateY - 0.114, u), 0.004),
          0.004,
          16,
        )
        ribbon(
          marker,
          s * w * 0.657,
          s * w * 0.883,
          (u) => yLip + 0.232 + 0.019 * u,
          (u) => yLip + 0.246 + 0.021 * u,
          0.009,
        )
        if (!ev) {
          for (const x of sport ? [0.575, 0.714] : [0.647]) {
            const p = facePoint(s * x, yLip + 0.074, 0.048)
            const rad = truck ? 0.071 : sport ? 0.057 : 0.067
            const tip = cyl(g, chrome, p[0], p[1], p[2], rad, rad, 0.093, 28)
            tip.rotation.x = Math.PI / 2
            tip.scale.x = 1.114
            const bore = cyl(g, gap, p[0], p[1], p[2] + 0.047, rad - 0.008, rad - 0.008, 0.003, 28)
            bore.rotation.x = Math.PI / 2
            bore.scale.x = 1.114
          }
        }
      }
    } else {
      const lip = yLip + 0.061,
        upper = ev ? lip + 0.084 : truck ? H - 0.237 : H - 0.239
      const size = ev ? 0.649 : truck ? 0.674 : 0.524
      ribbon(
        carbon,
        -size,
        size,
        (u) => lip - 0.028 + 0.035 * (u * 2 - 1) ** 6,
        (u) => upper + 0.028 - 0.063 * (u * 2 - 1) ** 6,
        0.012,
        36,
      )
      ribbon(
        grille,
        -size + 0.017,
        size - 0.017,
        (u) => lip - 0.014 + 0.037 * (u * 2 - 1) ** 6,
        (u) => upper + 0.017 - 0.064 * (u * 2 - 1) ** 6,
        0.017,
        36,
      )
      for (let i = 1; i <= (truck ? 5 : 2); i++) {
        const y = lerp(lip, upper, i / (truck ? 6 : 3))
        ribbon(
          truck ? satin : carbon,
          -size * 0.925,
          size * 0.925,
          () => y,
          () => y + 0.011,
          0.021,
        )
      }
      for (const s of [-1, 1]) {
        if (!truck)
          ribbon(
            piano,
            s * w * 0.665,
            s * w * 0.936,
            (u) => lip - 0.015 + 0.036 * u,
            (u) => H - 0.278 + 0.039 * u,
            0.012,
          )
        if (!truck && detail)
          for (let j = 0; j < 3; j++) {
            const y = lip + 0.024 + j * 0.033
            ribbon(
              carbon,
              s * w * 0.683,
              s * w * 0.917,
              (u) => y + 0.032 * u,
              (u) => y + 0.036 * u + 0.012,
              0.018,
            )
          }
      }
    }
    for (const s of [-1, 1]) {
      const base = H - (rear ? 0.134 : 0.138)
      if (classic) {
        for (const x of rear ? [0.471, 0.665] : [0.615]) {
          const point = facePoint(s * x, base, 0.027),
            radius = rear ? 0.079 : 0.105
          for (const [m, rr, thick] of [
            [piano, radius, 0.023],
            [chrome, radius - 0.008, 0.008],
            [rear ? brake : led, radius - 0.028, 0.009],
          ] as const) {
            const ring = add(
              g,
              new T.TorusGeometry(rr, thick, 7, 32),
              m,
              point[0],
              point[1],
              point[2] + face * 0.014,
            )
            ring.rotation.y = s * face * 0.23
          }
          oval(g, rear ? lens : satin, point[0], base, point[2], radius * 0.86, radius * 0.86, 0.025)
        }
      } else {
        const inner = s * w * (truck ? 0.692 : rear ? 0.443 : 0.446),
          outer = s * w * 0.964
        const center = (u: number) =>
          base + (truck ? 0 : (rear ? 0.045 : 0.061) * (u - 0.19)) - 0.013 * Math.sin(Math.PI * u)
        const half = (u: number) =>
          (truck ? (rear ? 0.166 : 0.094) : ev ? 0.04 : compact ? 0.077 : 0.061) *
          (0.38 + 0.62 * Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.77))) ** 0.66)
        ribbon(
          piano,
          inner,
          outer,
          (u) => center(u) - half(u) - 0.014,
          (u) => center(u) + half(u) + 0.013,
          0.023,
        )
        ribbon(
          rear ? lens : carbon,
          inner,
          outer,
          (u) => center(u) - half(u),
          (u) => center(u) + half(u),
          0.027,
        )
        const y = (u: number) => center(u) + half(u) * 0.57
        ribbon(
          rear ? brake : led,
          inner,
          outer,
          (u) => y(u) - 0.0075,
          (u) => y(u) + 0.008,
          0.031,
        )
        if (rear) {
          ribbon(
            brake,
            inner,
            outer,
            (u) => center(u) - half(u) * 0.62,
            (u) => center(u) - half(u) * 0.62 + 0.01,
            0.031,
          )
          for (let j = 0; j < (truck ? 5 : 9); j++) {
            const f = 0.22 + j * (truck ? 0.115 : 0.071),
              x = lerp(inner, outer, f)
            const p = facePoint(x, center(f), 0.034)
            const bar = box(g, brake, p[0], p[1], p[2], truck ? 0.011 : 0.009, half(f) * 0.715, 0.009)
            bar.rotation.z = -s * 0.46
          }
        } else {
          for (const k of [0.324, 0.604]) {
            const pt = facePoint(lerp(inner, outer, k), center(k) - 0.009, 0.033)
            const rr = truck ? 0.042 : ev ? 0.018 : 0.028
            oval(g, chrome, pt[0], pt[1], pt[2], rr * 1.38, rr, 0.013)
            oval(g, led, pt[0], pt[1], pt[2] - 0.009, rr * 0.89, rr * 0.52, 0.008)
          }
        }
      }
    }
    for (let i = -1; i <= 1; i++) {
      const p = facePoint(i * 0.027, H - (rear ? 0.187 : 0.102), 0.037)
      box(g, chrome, p[0], p[1], p[2], 0.014, 0.042, 0.008).rotation.z = -0.46
    }
  }
  batch(g)
  batch(hood)
  return { paint, black: carbon, chrome }
}
