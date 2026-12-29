import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
export const tau = Math.PI * 2,
  V = T.Vector3
export function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
// Create a fresh texture object per scene, while sharing the immutable
// canvas pixels. Three tracks uploads and disposal by texture source.
export function sharedTexture(draw: () => T.CanvasTexture) {
  let source: T.CanvasTexture | undefined
  return () => (source ??= draw()).clone()
}
export function mat(color: T.ColorRepresentation, metalness = 0.08, roughness = 0.64) {
  return new T.MeshStandardMaterial({ color, metalness, roughness, side: T.DoubleSide })
}
export function lit(color: T.ColorRepresentation) {
  return new T.MeshBasicMaterial({ color, side: T.DoubleSide })
}
export function add(parent: T.Object3D, geo: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geo, m)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}
export function box(
  parent: T.Object3D,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r = 0,
) {
  return add(parent, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), m, x, y, z)
}
export function cyl(
  parent: T.Object3D,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  top: number,
  base: number,
  h: number,
  n = 24,
) {
  return add(parent, new T.CylinderGeometry(top, base, h, n), m, x, y, z)
}
export function beam(parent: T.Object3D, m: T.Material, a: number[], b: number[], radius: number) {
  const p = new V(...a),
    q = new V(...b),
    c = p.clone().lerp(q, 0.5)
  const mesh = cyl(parent, m, c.x, c.y, c.z, radius, radius, p.distanceTo(q), 7)
  mesh.quaternion.setFromUnitVectors(new V(0, 1, 0), q.sub(p).normalize())
  return mesh
}
export function sheet(parent: T.Object3D, m: T.Material, rows: number[][][]) {
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  const count = rows[0].length
  for (const [i, row] of rows.entries())
    for (const [j, p] of row.entries()) {
      pos.push(...p)
      uv.push(j / (count - 1), i / (rows.length - 1))
      const k = i * count + j
      if (i && j) idx.push(k - count - 1, k - count, k, k - count - 1, k, k - 1)
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return add(parent, g, m)
}
// Static detailing is batched by material so rims and trim need only a few draws.
export function batch(group: T.Group) {
  for (const _ of batchSteps(group)) { /* small dynamic groups finish immediately */ }
}
export function* batchSteps(group: T.Group) {
  let count = 0
  const bins = new Map<T.Material, T.BufferGeometry[]>()
  for (const obj of [...group.children]) {
    if (!(obj instanceof T.Mesh) || Array.isArray(obj.material) || obj.userData.dynamic) continue
    if (++count % 96 === 0) yield
    obj.updateMatrix()
    const geo: T.BufferGeometry = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone()
    geo.applyMatrix4(obj.matrix)
    if (!bins.has(obj.material)) bins.set(obj.material, [])
    bins.get(obj.material)!.push(geo)
    group.remove(obj)
    obj.geometry.dispose()
  }
  for (const [m, geos] of bins) {
    if (geos.length > 64) yield
    const merged = mergeGeometries(geos)
    if (merged) add(group, merged, m)
    for (const g of geos) g.dispose()
  }
}
// On a software rasterizer a single draw of the entire circuit costs more
// than several smaller draws. Partition static meshes once, sharing vertex
// attributes so Three can skip tiles outside the camera frustum.
export function* tileScenery(root: T.Group) {
  const meshes: T.Mesh[] = []
  root.traverse(obj => {
    if (obj instanceof T.Mesh && !(obj instanceof T.InstancedMesh) &&
        obj.geometry.attributes.position.count > 5000) meshes.push(obj)
  })
  const point = new T.Vector3()
  for (const mesh of meshes) {
    const source = mesh.geometry
    const pos = source.getAttribute('position')
    const indices = source.index?.array
    const end = indices?.length ?? pos.count
    const tiles = new Map<number, { bounds: T.Box3; faces: number[] }>()
    for (let i = 0; i < end; i += 3) {
      if (i % 30000 === 0) yield
      const a = indices?.[i] ?? i
      const key = Math.floor(pos.getX(a) / 110) * 100 + Math.floor(pos.getZ(a) / 110)
      let tile = tiles.get(key)
      if (!tile) {
        tile = { bounds: new T.Box3(), faces: [] }
        tiles.set(key, tile)
      }
      for (let j = i; j < i + 3; j++) {
        const index = indices?.[j] ?? j
        tile.faces.push(index)
        tile.bounds.expandByPoint(point.fromBufferAttribute(pos, index))
      }
    }
    if (tiles.size <= 1) continue
    for (const { bounds, faces } of tiles.values()) {
      const geo = new T.BufferGeometry()
      for (const [key, attr] of Object.entries(source.attributes)) geo.setAttribute(key, attr)
      geo.setIndex(faces)
      geo.boundingSphere = bounds.getBoundingSphere(new T.Sphere())
      const part = mesh.clone(false)
      part.geometry = geo
      mesh.parent!.add(part)
    }
    mesh.removeFromParent()
  }
}
export function dispose(group: T.Object3D) {
  const mats = new Set<T.Material>()
  group.traverse((obj) => {
    if (obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Line) {
      obj.geometry.dispose()
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) mats.add(m)
      if (obj instanceof T.InstancedMesh) obj.dispose()
    }
  })
  for (const m of mats) {
    for (const item of Object.values(m))
      if (item instanceof T.Texture && !item.isRenderTargetTexture) item.dispose()
    m.dispose()
  }
  group.removeFromParent()
}
export function environment() {
  const tex = canvasTex(1024, 512, (c) => {
    const grad = c.createLinearGradient(0, 0, 0, 512)
    for (const [i, col] of [
      '#8fb0d1',
      '#adcfee',
      '#ecf3ff',
      '#ffffff',
      '#353c4b',
      '#748498',
      '#545561',
      '#383748',
      '#161828',
    ].entries())
      grad.addColorStop(i / 8, col)
    c.fillStyle = grad
    c.fillRect(0, 0, 1024, 512)
    for (let i = 0; i < 14; i++) {
      c.fillStyle = i % 2 ? '#fff8dd' : '#4c6476'
      c.fillRect(i * 77, 196 + (i % 4) * 8, 40, 52)
    }
    c.fillStyle = 'white'
    c.fillRect(0, 239, 1024, 10)
    c.fillRect(0, 280, 1024, 4)
  })
  tex.mapping = T.EquirectangularReflectionMapping
  return tex
}
export function softShadow(parent: T.Object3D, w: number, d: number, alpha = 0.9) {
  const map = canvasTex(384, 512, (c) => {
    // Soft penumbra, undertray occlusion and four dense tyre contact patches.
    c.fillStyle = '#000'
    c.filter = 'blur(17px)'
    c.globalAlpha = 0.61
    c.beginPath()
    c.roundRect(57, 52, 268, 402, 54)
    c.fill()
    c.filter = 'blur(8px)'
    c.globalAlpha = 0.75
    c.beginPath()
    c.roundRect(79, 76, 226, 352, 39)
    c.fill()
    for (const x of [81, 303])
      for (const y of [141, 371]) {
        c.globalAlpha = 0.93
        c.filter = 'blur(5px)'
        c.beginPath()
        c.ellipse(x, y, 29, 23, 0, 0, Math.PI * 2)
        c.fill()
        c.globalAlpha = 1
        c.filter = 'blur(1px)'
        c.fillRect(x - 17, y - 7, 34, 14)
      }
  })
  const m = new T.MeshBasicMaterial({ map, transparent: true, opacity: alpha, depthWrite: false })
  const plane = add(parent, new T.PlaneGeometry(w, d), m, 0, 0.027, 0)
  plane.rotation.x = -Math.PI / 2
  plane.renderOrder = 1
  return plane
}
