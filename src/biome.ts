import * as T from 'three'
import { canvasTex, tau } from './art'
import { clamp, lerp, rng } from './data'
import type { Course } from './course'
import { smooth } from './routes'

// A periodic lattice lets the same field drive geology at mountain scale and
// seamless, metre-scale detail textures. No asset downloads at scene load.
const lattice = Float32Array.from({ length: 65536 }, rng(46191))
function noise(x: number, z: number, mask = 255) {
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
function minerals() {
  const tex = canvasTex(256, 256, (c) => {
    const img = c.createImageData(256, 256),
      random = rng(890)
    for (let j = 0; j < 256; j++)
      for (let i = 0; i < 256; i++) {
        const x = i / 256,
          y = j / 256
        const coarse = noise(x * 8, y * 8, 7),
          chip = noise(x * 32, y * 32, 31),
          grain = noise(x * 128, y * 128, 127)
        const vein = Math.abs(noise(x * 16 + coarse * 2, y * 16 + chip * 0.63, 15) - 0.5)
        const t = clamp(
          0.43 +
            0.29 * coarse +
            0.18 * chip +
            0.16 * grain +
            0.14 * random() -
            0.18 * (1 - smooth(vein * 15)),
        )
        img.data.set([255 * t, 255 * t, 255 * t, 255], (j * 256 + i) * 4)
      }
    c.putImageData(img, 0, 0)
  })
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.colorSpace = T.NoColorSpace
  return tex
}
export function rockGeometry(seed: number) {
  const g = new T.IcosahedronGeometry(1, 2),
    p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const f =
      0.74 + noise(x * 2.8 + z + seed, y * 3 - z * 1.8) * 0.42 + 0.09 * noise(x * 8 - y, z * 9)
    p.setXYZ(i, (x + y * 0.18) * f, Math.min(y, 0.78 + x * 0.08) * f, z * f)
  }
  g.computeVertexNormals()
  return g
}

// The terrain, shore depth atlas, plant roots and exclusion zone for each
// road use the same triangulation, including the secondary routes.
export function wilderness(root: T.Group, r: Course, quality: number, compact: boolean) {
  const id = r.id,
    sea = id === 0,
    snow = id === 1,
    desert = id === 2,
    salt = id === 4
  const n = compact ? 160 : [230, 352, 448][quality],
    size = 1660,
    cell = size / n,
    stride = n + 1
  const grid = new T.PlaneGeometry(size, size, n, n)
  grid.rotateX(-Math.PI / 2)
  grid.translate(165, 0, 0)
  const pos = grid.getAttribute('position')
  const limit = new Float32Array(pos.count).fill(600)
  const support = new Float32Array(pos.count).fill(-30)
  const clearance = new Float32Array(pos.count).fill(100)
  const basins = r.junctions
    .filter((j) => j.type !== 'cut')
    .map((j) => {
      const u = (j.start + j.end) * 0.5,
        p = r.line(u, j.type === 'dive' ? 'dive' : 'main')
      return { x: p.x, z: p.z, radius: (j.end - j.start) * 0.5 + 28 }
    })
  const range = Math.ceil(80 / cell)
  for (let s = 0; s < r.length; s += 3) {
    const segment = r.section(s)
    for (const path of ['main', ...(segment?.inRoad ? [segment.j.type] : [])] as const) {
      const p = r.at(s, r.lane(s, path), path)
      const col = Math.round((p.x - 165 + size / 2) / cell),
        row = Math.round((p.z + size / 2) / cell)
      const co = Math.cos(p.h),
        si = Math.sin(p.h)
      const half =
        path === 'main'
          ? segment && !segment.inRoad
            ? segment.outer
            : r.width + 2
          : segment!.j.half
      for (let j = -range; j <= range; j++)
        for (let i = -range; i <= range; i++) {
          const k = (row + j) * stride + col + i,
            dx = pos.getX(k) - p.x,
            dz = pos.getZ(k) - p.z
          const d = Math.sqrt(dx * dx + dz * dz) - half
          clearance[k] = Math.min(clearance[k], d)
          const lateral = dx * co + dz * si
          const island = !sea || lateral * (r.reverse ? -1 : 1) > 0
          if (
            path === 'main' &&
            island &&
            segment?.j.type !== 'ridge' &&
            !(segment && lateral * segment.j.side > 0)
          )
            support[k] = Math.max(support[k], p.y - 1.5 - Math.max(0, d - 10) * 0.64)
          limit[k] = Math.min(limit[k], p.y - 1.55 + Math.max(0, d - cell * 1.38) * 1.27)
        }
    }
  }
  const shore = new Uint8Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      u = x - 165
    const distance = Math.hypot(u, z)
    const detail = noise(x * 0.083, z * 0.083) - 0.5
    const warp = noise(x * 0.008 + 15, z * 0.009 + 9) - 0.5
    const coast = noise(x * 0.026 + 12, z * 0.024) - 0.5
    const dist =
      Math.min(...basins.map((b) => Math.hypot(x - b.x, z - b.z) - b.radius)) +
      coast * 31 +
      detail * 9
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
  grid.computeVertexNormals()
  const normal = grid.getAttribute('normal'),
    colors = new Float32Array(pos.count * 3)
  const base = new T.Color([0x727953, 0xe2e8ee, 0xc39a72, 0x445534, 0xcecabe][id])
  const cliff = new T.Color([0x625f59, 0x626669, 0x955639, 0x585548, 0x726f69][id])
  const ice = new T.Color(0xe4edf2),
    sand = new T.Color([0xb9ad91, 0x879498, 0xc4a27f, 0x8b835d, 0xbfbab0][id])
  const floor = new T.Color(0x364a44),
    dark = new T.Color(0x303633)
  const c = new T.Color()
  for (let k = 0; k < pos.count; k++) {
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
  grid.setAttribute('color', new T.BufferAttribute(colors, 3))
  const map = minerals()
  const soil = new T.MeshStandardMaterial({
    map,
    roughness: 0.94,
    vertexColors: true,
    envMapIntensity: 0.29,
  })
  // Project the grain along the dominant rock face, not just vertically.
  soil.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 earthPos; varying vec3 earthN;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n earthPos=position; earthN=normal;',
      )
    shader.fragmentShader =
      'varying vec3 earthPos; varying vec3 earthN;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec3 stoneW=pow(abs(earthN),vec3(4.0));
      stoneW/=max(.001,dot(stoneW,vec3(1.)));
      vec3 p=earthPos*.071;
      float grain=dot(stoneW,vec3(texture2D(map,p.zy).r,texture2D(map,p.xz).r,texture2D(map,p.xy).r));
      float stratum=texture2D(map,vec2((p.x+p.z)*.43,p.y*1.29+p.x*.074)).r;
      diffuseColor.rgb*=clamp(.88+1.47*(grain-.77)+.83*(stratum-.76),.42,1.29);
    `,
      )
  }
  const surface = new T.Mesh(grid, soil)
  surface.name = 'Ridgelines and glacial basins'
  surface.receiveShadow = true
  root.add(surface)
  const depth = new T.DataTexture(shore, stride, stride, T.RedFormat)
  depth.magFilter = depth.minFilter = T.LinearFilter
  depth.needsUpdate = true
  function sample(x: number, z: number) {
    const a = (x - 165 + size / 2) / cell,
      b = (z + size / 2) / cell
    const i = Math.floor(a) + Math.floor(b) * stride,
      u = a % 1,
      v = b % 1
    const y =
      u + v <= 1
        ? pos.getY(i) * (1 - u - v) + pos.getY(i + 1) * u + pos.getY(i + stride) * v
        : pos.getY(i + stride + 1) * (u + v - 1) +
          pos.getY(i + 1) * (1 - v) +
          pos.getY(i + stride) * (1 - u)
    return { y, gap: clearance[i], up: normal.getY(i) }
  }
  populate(root, r, quality, sample, map, compact)
  return depth
}

// A transparent spray contains a branching woody stem, side shoots and
// individual needles or leaves. Multiple sprays grow radially from a trunk.
function spray(broad: boolean, snow: boolean) {
  const rand = rng(213)
  return canvasTex(512, 256, (c) => {
    c.lineCap = 'round'
    const line = (x: number, y: number, a: number, b: number, width: number, color: string) => {
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(a, b)
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke()
    }
    line(0, 128, 490, 126, 5, '#463e32')
    for (let k = 0; k < 66; k++) {
      const side = k % 2 ? 1 : -1,
        t = k / 67,
        x = 455 * t,
        y = 128 + Math.sin(t * 11) * 4
      const w = (0.62 + rand() * 0.38) * (1 - 0.6 * t)
      const dx = w * (98 + rand() * 45),
        dy = side * w * (100 + rand() * 19)
      line(x, y, x + dx, y + dy, 2.2 * w, '#554e39')
      for (let j = 0; j < (broad ? 20 : 48); j++) {
        const f = rand(),
          a = x + dx * f,
          b = y + dy * f,
          sign = rand() > 0.5 ? 1 : -1
        const alpha = (broad ? 1.33 : 0.85) * sign + Math.atan2(dy, dx)
        const len = (8 + rand() * (broad ? 15 : 25)) * w
        const light = Math.floor(20 + rand() * 29 + f * 8)
        const color =
          'hsl(' +
          (broad ? 82 + rand() * 23 : 130 + rand() * 20) +
          ',' +
          (broad ? 31 : 19) +
          '%,' +
          light +
          '%)'
        if (broad) {
          c.fillStyle = color
          c.beginPath()
          c.ellipse(a, b, len, len * 0.47, alpha, 0, tau)
          c.fill()
        } else
          line(
            a,
            b,
            a + len * Math.cos(alpha),
            b + len * Math.sin(alpha),
            1.5 + rand() * 2.7,
            color,
          )
      }
      if (snow && rand() > 0.23) {
        for (let i = 0; i < 17; i++) {
          const t = rand()
          c.fillStyle = rand() > 0.45 ? '#c1d0d7' : '#e6eff2'
          c.beginPath()
          c.ellipse(x + dx * t, y + dy * t - 3, 3 + rand() * 9, 3 + rand() * 5, 0.48 * side, 0, tau)
          c.fill()
        }
      }
    }
  })
}
type Ground = (x: number, z: number) => { y: number; gap: number; up: number }
function populate(root: T.Group, r: Course, quality: number, ground: Ground, grain: T.Texture, compact: boolean) {
  const rand = rng(919 + 11 * r.id),
    snow = r.id === 1,
    broad = r.id === 3,
    arid = r.id === 2 || r.id === 4
  const treeMap = spray(broad, snow)
  const leaves = new T.MeshLambertMaterial({
    map: treeMap,
    side: T.DoubleSide,
    alphaTest: 0.37,
    alphaToCoverage: true,
  })
  const woody = new T.MeshStandardMaterial({ map: grain, color: 0x46392d, roughness: 1 })
  const rockMat = new T.MeshStandardMaterial({
    map: grain,
    color: [0x777267, 0x787a7b, 0xa06140, 0x635e51, 0x93887a][r.id],
    roughness: 0.91,
  })
  const grassMat = new T.MeshLambertMaterial({
    side: T.DoubleSide,
    color: arid ? 0xa89262 : broad ? 0x697838 : 0x777745,
  })
  const make = (geo: T.BufferGeometry, m: T.Material, max: number, name: string) => {
    const mesh = new T.InstancedMesh(geo, m, max)
    mesh.name = name
    mesh.count = 0
    mesh.receiveShadow = true
    mesh.castShadow = quality > 0 && m !== grassMat
    root.add(mesh)
    return mesh
  }
  const stem = make(new T.CylinderGeometry(0.004, 0.016, 1, 7), woody, 800, 'Tapered trunks')
  const sprig = new T.PlaneGeometry(1, 1, compact ? 1 : 4, 1)
  sprig.translate(0.5, 0, 0)
  const position = sprig.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const t = position.getX(i)
    position.setZ(i, Math.sin(t * Math.PI) * 0.11)
  }
  sprig.computeVertexNormals()
  const sprays = make(sprig, leaves, [10500, 27900, 40000][quality], 'Needles and leaf clusters')
  const stones = make(rockGeometry(r.id + 218), rockMat, 1200, 'Scree')
  const grass = new T.BufferGeometry(),
    blades = []
  for (let k = 0; k < (compact ? 5 : 16); k++) {
    const a = rand() * tau,
      x = rand() - 0.5,
      z = rand() - 0.5
    blades.push(
      x - 0.035,
      0,
      z,
      x + 0.035,
      0,
      z,
      x + Math.sin(a) * 0.31,
      0.45 + rand() * 0.64,
      z + Math.cos(a) * 0.31,
    )
  }
  grass.setAttribute('position', new T.Float32BufferAttribute(blades, 3))
  grass.computeVertexNormals()
  const tufts = make(grass, grassMat, 4600, 'Grass and shoreline reeds')
  const pen = new T.Object3D(),
    shade = new T.Color()
  function instance(
    mesh: T.InstancedMesh,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw: number,
    pitch: number,
    roll: number,
    brightness: number,
  ) {
    if (mesh.count >= mesh.instanceMatrix.count) return
    pen.position.set(x, y, z)
    pen.scale.set(w, h, d)
    pen.rotation.set(pitch, yaw, roll, 'YXZ')
    pen.updateMatrix()
    mesh.setMatrixAt(mesh.count, pen.matrix)
    mesh.setColorAt(mesh.count++, shade.setScalar(brightness))
  }
  function tree(x: number, y: number, z: number, height: number, distant: boolean) {
    const h = height,
      light = (0.56 + rand() * 0.55) * (snow ? 0.82 : 0.73)
    const layers = compact ? 4 : distant ? 5 : quality === 0 ? 7 : quality === 1 ? 10 : 13
    const count = broad ? 6 : distant ? 4 : 5
    if (sprays.count + layers * count >= sprays.instanceMatrix.count) return
    instance(stem, x, y + h * 0.43, z, h, h * 1.1, h, rand() * tau, 0, 0, light)
    const az = rand() * tau
    for (let k = 0; k < layers; k++) {
      const f = k / layers
      for (let i = 0; i < count; i++) {
        const angle = az + (tau * (i + 0.35 * rand())) / count + k * 2.4
        const length =
          h *
          (0.75 + 0.34 * rand()) *
          (broad ? 0.17 + 0.17 * Math.sin(f * 3.3) : 0.237 * (1 - f) ** 0.78 + 0.023)
        const level = h * (broad ? 0.47 + 0.49 * f : 0.2 + 0.78 * f) + rand() * 0.029 * h
        const tilt = broad ? 0.25 + rand() * 0.7 : -0.48 + 0.69 * f + rand() * 0.25
        instance(
          sprays,
          x,
          y + level,
          z,
          length,
          length * (broad ? 0.96 : 0.71),
          length,
          angle,
          (i % 2 ? 1.08 : 1.92) + rand() * 0.32,
          tilt,
          light * (0.54 + 0.61 * f),
        )
      }
    }
  }
  const spacing = compact ? 12 : quality ? 4.8 : 8
  for (let s = 0; s < r.length; s += spacing)
    for (const side of [-1, 1]) {
      const p = r.at(s, side * (r.width + 9 + rand() * 8), 'main')
      const { y, gap, up } = ground(p.x, p.z)
      if (y < 0.4 || gap < 4.8 || r.section(s)?.j.side === side || up < 0.47) continue
      const patch = noise(p.x * 0.023, p.z * 0.023)
      if (!arid && rand() < 0.38 + patch * 0.6)
        tree(p.x, y - 0.36, p.z, (7 + rand() * 11) * (broad ? 1.23 : 1), false)
      if (rand() < 0.63 || arid) {
        const scale = 0.9 + rand() ** 2 * (r.id === 2 ? 5.2 : 2.7)
        instance(
          stones,
          p.x,
          y - 0.4,
          p.z,
          scale,
          scale * (r.id === 2 ? 1.7 : 0.84),
          scale * 1.32,
          rand() * tau,
          0.12,
          rand() * 0.3,
          0.62 + rand() * 0.58,
        )
      }
      if (!snow)
        for (let j = 0; j < 7; j++) {
          const x = p.x + rand() * 6 - 3,
            z = p.z + rand() * 6 - 3,
            q = ground(x, z)
          if (q.gap < 2.3 || q.y < 0) continue
          instance(
            tufts,
            x,
            q.y - 0.14,
            z,
            1.3,
            0.52 + rand() * 1.25,
            1.3,
            rand() * tau,
            0,
            0,
            0.52 + rand() * 0.6,
          )
        }
    }
  // Instances are appended in complete trees. Remember boundaries shared
  // by stems and crowns, retaining all roadside trees at every detail level.
  const foliage = [stem, sprays, tufts]
  const mark = (level: number) => {
    for (const mesh of foliage) (mesh.userData.detailCounts ??= [])[level] = mesh.count
  }
  const distant = compact ? 320 : quality ? 3800 : 1300
  for (let k = 0; k < distant; k++) {
    if (k === 0) mark(2)
    if (k === Math.floor(distant / 3)) mark(1)
    const x = 165 + rand() * 900 - 450,
      z = rand() * 910 - 455
    const { y, gap, up } = ground(x, z)
    if (gap < 14 || up < 0.54 || y < -0.15) continue
    if (y < 1.8 && !snow) {
      for (let i = 0; i < 6; i++) {
        const ax = x + rand() * 3 - 1.5,
          az = z + rand() * 3 - 1.5,
          base = ground(ax, az).y
        instance(
          tufts,
          ax,
          base - 0.17,
          az,
          1.45,
          1.2 + rand() * 1.15,
          1.45,
          rand() * tau,
          0,
          0,
          0.7 + rand() * 0.4,
        )
      }
    } else if (!arid && y < 87 && noise(x * 0.019, z * 0.019) > 0.43) {
      tree(x, y - 0.5, z, 6 + rand() * 15, true)
    } else if (y < 16) {
      const d = 0.52 + rand() * 2.7
      instance(
        stones,
        x,
        y - 0.36,
        z,
        d * 1.6,
        d * 0.72,
        d,
        rand() * tau,
        0,
        0.19,
        0.65 + rand() * 0.55,
      )
    }
  }
  mark(0)
}
