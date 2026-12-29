import * as T from 'three'
import { batch, box, canvasTex, cyl, mat, sheet, tau } from './art'
import type { Tune } from './data'

// Revolved cross sections run along the wheel's X axis. Profile pairs are
// [axial position, radius]. Outer shoulder, bead and rim are independent shapes.
function lathe(g: T.Group, m: T.Material, profile: number[][], segments: number) {
  const rows = Array.from({ length: segments + 1 }, (_, i) => {
    const a = (i / segments) * tau
    return profile.map(([x, r]) => [x, r * Math.sin(a), r * Math.cos(a)])
  })
  return sheet(g, m, rows)
}
function treadMap(tire: number) {
  const t = canvasTex(256, 512, (c) => {
    const rugged = tire >= 2,
      tracks = rugged ? 3 : 4
    c.fillStyle = '#303033'
    c.fillRect(0, 0, 256, 512)
    for (let i = 0; i < tracks; i++) {
      const x = ((i + 1) * 256) / (tracks + 1)
      c.fillStyle = '#131419'
      c.fillRect(x - 4, 0, 8, 512)
      c.fillStyle = '#46474a'
      c.fillRect(x - 5, 0, 1.4, 512)
    }
    const pitch = rugged ? 64 : 32
    for (let j = -1; j <= 512 / pitch; j++)
      for (let i = 0; i <= tracks; i++) {
        const x = (i * 256) / (tracks + 1),
          w = 256 / (tracks + 1)
        const dy = (i < tracks / 2 ? 1 : -1) * pitch * 0.33
        const y = pitch * j + (i % 2) * pitch * 0.44
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x + w * 0.63, y + dy * 0.77)
        c.lineTo(x + w, y + dy)
        c.strokeStyle = '#0e1014'
        c.lineWidth = rugged ? 8 : 3
        c.stroke()
        if (tire === 2)
          for (let k = 0; k < 4; k++) {
            c.beginPath()
            c.moveTo(x + 2, y + 9 + k * 12)
            c.lineTo(x + w - 3, y + dy + 9 + k * 12)
            c.lineWidth = 2
            c.stroke()
          }
      }
  })
  t.wrapT = T.RepeatWrapping
  t.repeat.y = tire >= 2 ? 5 : 4
  return t
}
export function wheelAssembly(radius: number, t: Tune, side: number, detailed: boolean) {
  const rim = t.rim,
    truck = radius > 0.4,
    g = new T.Group(),
    caliper = new T.Group()
  // The same local outward face serves both sides. Mirroring an assembly
  // preserves the inboard gap behind the spokes and the swept spoke geometry.
  g.scale.x = side
  const h = truck ? 0.145 : 0.128,
    R = radius,
    lip = R * (truck ? 0.62 : t.tire === 3 ? 0.662 : 0.731)
  const rubber = mat(0x222326, 0.025, 0.763),
    rub = mat(0x16171a, 0.02, 0.801)
  const satin = mat([0x686c71, 0xc4c8c8, 0xb28a51][rim], 0.839, 0.252),
    polished = mat([0xc3c8cd, 0xe8e9e9, 0xdab37b][rim], 0.877, 0.171)
  const inner = mat(0x16191e, 0.58, 0.409),
    disc = mat(0x939598, 0.763, 0.39),
    bore = mat(0x161619, 0.17, 0.62)
  const tread = mat(0xffffff, 0, 0.83)
  tread.map = treadMap(t.tire)
  tread.bumpMap = tread.map
  tread.bumpScale = 0.008
  const seg = detailed ? 64 : 34
  const band = [
    [-h + 0.026, R - 0.005],
    [-h + 0.031, R - 0.002],
    [-h * 0.54, R],
    [0, R],
    [h * 0.54, R],
    [h - 0.031, R - 0.002],
    [h - 0.026, R - 0.005],
  ]
  lathe(g, tread, band, seg)
  for (const j of [1, -1]) {
    lathe(
      g,
      rubber,
      [
        [h - 0.026, R - 0.005],
        [h - 0.015, R - 0.009],
        [h - 0.004, R - 0.023],
        [h + 0.003, R - 0.045],
        [h + 0.003, (R + lip) / 2],
        [h, lip + 0.01],
        [h - 0.007, lip - 0.005],
      ].map(([x, y]) => [x * j, y]),
      seg,
    )
  }
  lathe(
    g,
    inner,
    [
      [-h, lip],
      [-h + 0.01, lip - 0.017],
      [h - 0.024, lip - 0.017],
      [h - 0.004, lip - 0.002],
    ],
    seg,
  )
  lathe(
    g,
    polished,
    [
      [h - 0.014, lip + 0.002],
      [h + 0.001, lip],
      [h + 0.002, lip - 0.006],
      [h - 0.008, lip - 0.012],
    ],
    seg,
  )
  if (detailed) {
    for (const k of [0.22, 0.71, 0.795]) {
      const y = lip + (R - lip) * k
      lathe(
        g,
        rub,
        [
          [h + 0.001, y - 0.0023],
          [h + 0.004, y],
          [h + 0.001, y + 0.002],
        ],
        seg,
      )
    }
  }
  const hub = (m: T.Material, x: number, y: number, z: number, rad: number, width: number, n = 32) => {
    const o = cyl(g, m, x, y, z, rad, rad, width, n)
    o.rotation.z = Math.PI / 2
    return o
  }
  const rotor = lip * 0.755
  hub(disc, h - 0.068, 0, 0, rotor, 0.021, seg)
  hub(inner, h - 0.051, 0, 0, rotor * 0.51, 0.022, 32)
  if (detailed) {
    for (let i = 0; i < 22; i++)
      for (let j = 0; j < 3; j++) {
        const a = (i * tau) / 22 + j * 0.052,
          r = rotor * (0.676 + j * 0.115)
        hub(bore, h - 0.056, r * Math.cos(a), r * Math.sin(a), 0.0042, 0.0018, 6)
      }
    for (const k of [0.583, 0.943])
      lathe(
        g,
        satin,
        [
          [h - 0.057, rotor * k],
          [h - 0.057, rotor * k + 0.0012],
        ],
        seg,
      )
  }
  const red = mat(truck ? 0x79716a : 0x962316, 0.27, 0.313)
  box(caliper, red, h - 0.04, 0, rotor * 0.853, 0.039, rotor * 0.886, 0.064, 0.016)
  box(caliper, bore, h - 0.019, 0, rotor * 0.853, 0.005, rotor * 0.47, 0.014)
  // Bent, tapered faces with milled front bevels reveal the fixed caliper.
  const count = [5, 6, 8][rim]
  for (let i = 0; i < count; i++)
    for (const j of rim === 0 ? [-1, 1] : [1]) {
      const point = (u: number, k: number, dx: number) => {
        const a = (i * tau) / count + (rim === 0 ? j * (0.078 + u * 0.098) : 0.111 * u)
        const r = 0.042 + u * (lip - 0.047),
          w = (rim === 0 ? 0.013 : rim === 1 ? 0.028 : 0.018) * (1.16 - 0.48 * u + 0.22 * u ** 6)
        const x = h - 0.017 + 0.014 * Math.sin(u * 2.67) + 0.005 * u + dx
        return [x, r * Math.cos(a) - k * w * Math.sin(a), r * Math.sin(a) + k * w * Math.cos(a)]
      }
      const rows = Array.from({ length: detailed ? 9 : 4 }, (_, k) => {
        const u = k / (detailed ? 8 : 3)
        return [
          point(u, -1, -0.024),
          point(u, -1, -0.004),
          point(u, -0.76, 0),
          point(u, 0.76, 0),
          point(u, 1, -0.004),
          point(u, 1, -0.024),
        ]
      })
      sheet(g, satin, rows)
      sheet(
        g,
        polished,
        rows.map((_, k) => [
          point(k / (rows.length - 1), -0.78, 0.001),
          point(k / (rows.length - 1), rim === 1 ? 0.54 : -0.43, 0.001),
        ]),
      )
    }
  hub(satin, h - 0.017, 0, 0, 0.064, 0.049)
  hub(inner, h + 0.01, 0, 0, 0.032, 0.008)
  hub(polished, h + 0.015, 0, 0, 0.02, 0.003)
  for (let i = 0; i < 5; i++) {
    const y = 0.047 * Math.sin((i * tau) / 5),
      z = 0.047 * Math.cos((i * tau) / 5)
    hub(bore, h + 0.01, y, z, 0.0095, 0.008, 10)
    hub(polished, h + 0.014, y, z, 0.006, 0.009, 6)
  }
  batch(g)
  batch(caliper)
  g.add(caliper)
  return { wheel: g, caliper }
}
