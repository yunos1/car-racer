import * as T from 'three'
import { canvasTex, sharedTexture, tau } from './art'
import { clamp, rng } from './data'
import type { Course } from './course'
import { smooth } from './routes'
import { buildField, fieldPlan, noise, size, type HeightField } from './heightfield'

const minerals = sharedTexture(() => {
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
})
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
export function* wilderness(
  root: T.Group, r: Course, quality: number, compact: boolean, field?: HeightField,
) {
  const { positions, uv, indices, normals, colors, shore, clearance } =
    field ?? (yield* buildField(fieldPlan(r, quality, compact)))
  const stride = Math.sqrt(shore.length), cell = size / (stride - 1)
  const grid = new T.BufferGeometry()
  const pos = new T.BufferAttribute(positions, 3)
  const normal = new T.BufferAttribute(normals, 3)
  grid.setAttribute('position', pos)
  grid.setAttribute('uv', new T.BufferAttribute(uv, 2))
  grid.setAttribute('normal', normal)
  grid.setIndex(new T.BufferAttribute(indices, 1))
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
  yield* populate(root, r, quality, sample, map, compact)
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
const foliageMaps = [
  sharedTexture(() => spray(false, false)),
  sharedTexture(() => spray(false, true)),
  sharedTexture(() => spray(true, false)),
]
type Ground = (x: number, z: number) => { y: number; gap: number; up: number }
function* populate(root: T.Group, r: Course, quality: number, ground: Ground, grain: T.Texture, compact: boolean) {
  const rand = rng(919 + 11 * r.id),
    snow = r.id === 1,
    broad = r.id === 3,
    arid = r.id === 2 || r.id === 4
  const treeMap = foliageMaps[broad ? 2 : snow ? 1 : 0]()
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
  for (let s = 0; s < r.length; s += spacing) {
    if (Math.round(s / spacing) % 48 === 0) yield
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
  }
  // Instances are appended in complete trees. Remember boundaries shared
  // by stems and crowns, retaining all roadside trees at every detail level.
  const foliage = [stem, sprays, tufts]
  const mark = (level: number) => {
    for (const mesh of foliage) (mesh.userData.detailCounts ??= [])[level] = mesh.count
  }
  const distant = compact ? 320 : quality ? 3800 : 1300
  for (let k = 0; k < distant; k++) {
    if (k % 512 === 0) yield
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
