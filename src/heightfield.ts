import { BufferAttribute, Color } from 'three'
import { clamp, lerp, rng } from './data'
import type { Course } from './course'
import { smooth } from './routes'

// A periodic lattice lets the same field drive geology at mountain scale and
// seamless, metre-scale detail textures. No asset downloads at scene load.
const lattice = Float32Array.from({ length: 65536 }, rng(46191))
export function noise(x: number, z: number, mask = 255) {
  const i = Math.floor(x),
    j = Math.floor(z)
  const a = smooth(x - i),
    b = smooth(z - j)
  const u = i & mask,
    v = (i + 1) & mask,
    row = (j & mask) * 256,
    next = ((j + 1) & mask) * 256
  return lerp(
    lerp(lattice[row + u], lattice[row + v], a),
    lerp(lattice[next + u], lattice[next + v], a),
    b,
  )
}
function fold(x: number, z: number) {
  const a = x + 42 * noise(z / 83, x / 79),
    b = z + 33 * noise(x / 106, z / 71)
  let h = 0,
    w = 0.56,
    u = a / 125,
    v = b / 117
  for (let k = 0; k < 5; k++) {
    const ridge = 1 - Math.abs(2 * noise(u, v) - 1)
    h += w * ridge * ridge
    const t = u * 1.68 - v * 1.29
    v = v * 1.68 + u * 1.29 + 8.41
    u = t + 1.77
    w *= 0.51
  }
  return h
}

export const size = 1660

// Snapshot the road footprint only. No race state, vehicle or DOM resources
// are needed to generate the mountains, river beds and shoreline in a worker.
export function fieldPlan(r: Course, quality: number, compact: boolean) {
  const n = compact ? 160 : [230, 352, 448][quality]
  const basins = r.junctions
    .filter((j) => j.type !== 'cut')
    .map((j) => {
      const u = (j.start + j.end) * 0.5,
        p = r.line(u, j.type === 'dive' ? 'dive' : 'main')
      return { x: p.x, z: p.z, radius: (j.end - j.start) * 0.5 + 28 }
    })
  const samples = []
  for (let s = 0; s < r.length; s += 3) {
    const segment = r.section(s)
    for (const path of ['main', ...(segment?.inRoad ? [segment.j.type] : [])] as const) {
      const { x, y, z, h } = r.at(s, r.lane(s, path), path)
      const half = path === 'main'
        ? segment && !segment.inRoad ? segment.outer : r.width + 2
        : segment!.j.half
      const support = path === 'main' && segment?.j.type !== 'ridge'
      samples.push({ x, y, z, h, half, support, side: segment?.j.side ?? 0 })
    }
  }
  return { id: r.id, reverse: r.reverse, n, samples, basins }
}
export type FieldPlan = ReturnType<typeof fieldPlan>

// Keep the generator as a cooperative fallback if workers are unavailable.
export function* buildField({ id, reverse, n, samples, basins }: FieldPlan) {
  const sea = id === 0, snow = id === 1, desert = id === 2, salt = id === 4
  const cell = size / n, stride = n + 1
  const positions = new Float32Array(stride * stride * 3)
  const uv = new Float32Array(stride * stride * 2)
  const indices = new Uint32Array(n * n * 6)
  let cursor = 0
  for (let row = 0; row <= n; row++) {
    if (row % 64 === 0) yield
    for (let col = 0; col <= n; col++) {
      const i = row * stride + col
      positions[3 * i] = col * cell - size / 2 + 165
      positions[3 * i + 2] = row * cell - size / 2
      uv[2 * i] = col / n
      uv[2 * i + 1] = 1 - row / n
      if (row === n || col === n) continue
      indices[cursor++] = i
      indices[cursor++] = i + stride
      indices[cursor++] = i + 1
      indices[cursor++] = i + stride
      indices[cursor++] = i + stride + 1
      indices[cursor++] = i + 1
    }
  }
  const pos = new BufferAttribute(positions, 3)
  const limit = new Float32Array(pos.count).fill(600)
  const support = new Float32Array(pos.count).fill(-30)
  const clearance = new Float32Array(pos.count).fill(100)
  const range = Math.ceil(80 / cell)
  for (let sample = 0; sample < samples.length; sample++) {
    if (sample % 48 === 0) yield
    const p = samples[sample]
    const col = Math.round((p.x - 165 + size / 2) / cell),
      row = Math.round((p.z + size / 2) / cell)
    const co = Math.cos(p.h), si = Math.sin(p.h)
    for (let j = -range; j <= range; j++)
      for (let i = -range; i <= range; i++) {
        const k = (row + j) * stride + col + i
        const dx = pos.getX(k) - p.x, dz = pos.getZ(k) - p.z
        const d = Math.sqrt(dx * dx + dz * dz) - p.half
        clearance[k] = Math.min(clearance[k], d)
        const lateral = dx * co + dz * si
        const island = !sea || lateral * (reverse ? -1 : 1) > 0
        if (p.support && island && lateral * p.side <= 0)
          support[k] = Math.max(support[k], p.y - 1.5 - Math.max(0, d - 10) * 0.64)
        limit[k] = Math.min(limit[k], p.y - 1.55 + Math.max(0, d - cell * 1.38) * 1.27)
      }
  }
  const shore = new Uint8Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    if (i % 3072 === 0) yield
    const x = pos.getX(i),
      z = pos.getZ(i),
      u = x - 165
    const distance = Math.hypot(u, z)
    const detail = noise(x * 0.083, z * 0.083) - 0.5
    const warp = noise(x * 0.008 + 15, z * 0.009 + 9) - 0.5
    const coast = noise(x * 0.026 + 12, z * 0.024) - 0.5
    let nearest = Infinity
    if (!sea) for (const b of basins) {
      const dx = x - b.x, dz = z - b.z
      nearest = Math.min(nearest, Math.sqrt(dx * dx + dz * dz) - b.radius)
    }
    const dist = nearest + coast * 31 + detail * 9
    const bank = sea ? 0 : smooth((dist + 32) / 57)
    const valley =
      -16 + bank * (19 + (salt ? 1 : 6) * noise(x / 76, z / 85)) + detail * 1.85 + coast * 2.3
    const h = fold(x + id * 157, z)
    const edge = [317, 237, 265, 264, 354][id] + warp * 106 + coast * 30
    const rise = smooth((distance - edge) / [196, 244, 175, 220, 240][id])
    const peaks = [182, 370, 213, 225, 156][id]
    const cut = sea ? smooth((u + 520 + z * 0.18) / 400) : 1
    let bulk = peaks * rise * (0.24 + 1.05 * h + 0.31 * warp) * cut
    if (desert) {
      // Sandstone benches have eroded lips rather than cylindrical rings.
      const ramp = bulk / 19 + coast * 0.45
      bulk = lerp(bulk, 19 * (Math.floor(ramp) + smooth(((ramp % 1) - 0.27) / 0.39)), 0.57)
    }
    const foot =
      (sea ? 0 : salt ? 2 : desert ? 53 : snow ? 59 : 46) *
      bank *
      Math.pow(h, 1.7) *
      smooth((clearance[i] - 4) / 28)
    const y = Math.min(limit[i], Math.max(support[i] + detail * 0.96, valley + bulk + foot))
    pos.setY(i, y)
    shore[i] = Math.round(clamp((y + 12) / 16) * 255)
  }
  // Use centered differences on the regular height field instead of
  // traversing every triangle in one uninterruptible task.
  const normals = new Float32Array(pos.count * 3)
  const normal = new BufferAttribute(normals, 3)
  for (let k = 0; k < pos.count; k++) {
    if (k % 8192 === 0) yield
    const col = k % stride
    const west = col ? k - 1 : k, east = col < n ? k + 1 : k
    const north = k >= stride ? k - stride : k, south = k < n * stride ? k + stride : k
    const x = (pos.getY(west) - pos.getY(east)) / ((east - west) * cell)
    const z = (pos.getY(north) - pos.getY(south)) * stride / ((south - north) * cell)
    const up = 1 / Math.sqrt(1 + x * x + z * z)
    normal.setXYZ(k, x * up, up, z * up)
  }
  const colors = new Float32Array(pos.count * 3)
  const base = new Color([0x727953, 0xe2e8ee, 0xc39a72, 0x445534, 0xcecabe][id])
  const cliff = new Color([0x625f59, 0x626669, 0x955639, 0x585548, 0x726f69][id])
  const ice = new Color(0xe4edf2),
    sand = new Color([0xb9ad91, 0x879498, 0xc4a27f, 0x8b835d, 0xbfbab0][id])
  const floor = new Color(0x364a44),
    dark = new Color(0x303633)
  const c = new Color()
  for (let k = 0; k < pos.count; k++) {
    if (k % 8192 === 0) yield
    const x = pos.getX(k),
      z = pos.getZ(k),
      y = pos.getY(k),
      up = normal.getY(k)
    const fine = noise(x * 0.16, z * 0.16),
      f = noise(x * 0.031, z * 0.023)
    const lip = smooth((0.89 - up + (f - 0.5) * 0.29) * 4)
    c.copy(base).lerp(cliff, lip)
    if (snow) {
      const frost = smooth(
        (up - 0.68 + (f - 0.5) * 0.31 + (fine - 0.5) * 0.16 + clamp((y - 76) / 182) * 0.29) * 5,
      )
      c.copy(cliff).lerp(ice, frost)
    } else if (desert) {
      const bed = y + noise(x * 0.017, z * 0.02) * 3.8 + z * 0.052
      c.multiplyScalar(0.89 + 0.095 * Math.sin(bed * 1.94) + 0.1 * Math.sin(bed * 0.66))
    } else if (!salt) {
      c.lerp(dark, clamp((y - 26) / 110) * 0.49)
      if (sea) c.lerp(ice, smooth((y - 129 + f * 33) / 57) * smooth((up - 0.58) / 0.25))
    }
    c.lerp(sand, 1 - smooth((y - 0.16) / (1.2 + f * 1.9))).lerp(floor, 1 - smooth((y + 5) / 5))
    const curve =
      k < stride || k >= pos.count - stride
        ? 0
        : (pos.getY(k - stride) +
            pos.getY(k + stride) +
            pos.getY(k - 1) +
            pos.getY(k + 1) -
            4 * y) /
          cell
    c.multiplyScalar(
      (0.8 + 0.32 * f + 0.21 * fine) *
        (1 - 0.31 * clamp(curve * 0.68)) *
        (0.66 + 0.34 * smooth((y + 0.1) / 1.25)),
    )
    c.toArray(colors, k * 3)
  }
  return { positions, uv, indices, normals, colors, shore, clearance }
}
export type HeightField = ReturnType<typeof buildField> extends Generator<void, infer F> ? F : never
