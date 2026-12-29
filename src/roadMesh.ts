import * as T from 'three'
import { add, batch, batchSteps, box, canvasTex, cyl, lit, mat, sheet } from './art'
import { type Course } from './course'
import { type Path, pathName, type Junction } from './routes'

// Append strips directly to a buffer per material. The two edges at a split
// belong to different strips but meet at identical vertices on the apron.
class Ribbons {
  buffers = new Map<T.Material, { p: number[]; uv: number[]; film: number[]; index: number[] }>()
  strip(
    m: T.Material,
    a: number[],
    b: number[],
    c: number[],
    d: number[],
    start: number,
    end: number,
    coords?: number[],
  ) {
    if (!this.buffers.has(m)) this.buffers.set(m, { p: [], uv: [], film: [], index: [] })
    const { p, uv, index, film } = this.buffers.get(m)!
    const i = p.length / 3,
      u = Math.hypot(a[0] - b[0], a[2] - b[2]) / 12
    p.push(...a, ...b, ...c, ...d)
    if (coords) film.push(...coords)
    uv.push(0, start / 12, u, start / 12, 0, end / 12, u, end / 12)
    index.push(i, i + 1, i + 3, i, i + 3, i + 2)
  }
  *finish(group: T.Group) {
    for (const [m, b] of this.buffers) {
      if (b.p.length > 10000) yield
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2))
      if (b.film.length) g.setAttribute('uv1', new T.Float32BufferAttribute(b.film, 2))
      g.setIndex(b.index)
      g.computeVertexNormals()
      add(group, g, m)
    }
  }
}

export function* buildRoad(
  group: T.Group,
  r: Course,
  pavement: T.Material[],
  lamps: T.Material,
  gate: T.Group,
  lights: T.MeshBasicMaterial,
) {
  const ribbons = new Ribbons(),
    props = new T.Group()
  group.add(props, gate)
  // The same posts and bridge supports repeat hundreds of times. Store
  // transforms directly, avoiding thousands of meshes, copies and merges.
  const posts = new Map<T.Material, T.Matrix4[]>()
  function post(m: T.Material, x: number, y: number, z: number, w: number, h: number) {
    if (!posts.has(m)) posts.set(m, [])
    posts.get(m)!.push(new T.Matrix4().makeScale(w, h, w).setPosition(x, y, z))
  }
  const white = mat(0xecefe6),
    red = mat(0xf05530),
    steel = mat(0x929cac, 0.47),
    concrete = mat(0x556170),
    dark = mat(0x242e38),
    sun = lit(0xffb538),
    ice = lit(0x53fff1),
    timber = mat(0x39261d),
    sideRoad = mat([0x957d68, 0xa3b7cb, 0xb37148, 0x624433, 0xbfc5cc][r.id])
  const accent = { main: white, dive: ice, ridge: sun, cut: lit(0xaafb73) }
  function frame(i: number, path: Path, inRoad: boolean) {
    const s = i * r.step,
      p = r.at(s, 0, path),
      part = r.section(s)
    const A = Math.cos(p.h),
      B = Math.sin(p.h)
    let left = -r.width - 2,
      right = r.width + 2
    if (part) {
      const { j, inner, outer, main } = part
      if (path !== 'main') {
        left = j.side > 0 ? inner : -outer
        right = j.side > 0 ? outer : -inner
      } else if (j.side > 0) right = inRoad ? main : outer
      else left = -(inRoad ? main : outer)
    }
    return {
      s,
      p,
      left,
      right,
      point: (d: number, y: number) => [p.x + A * d, p.y + y, p.z + B * d],
    }
  }
  const segment = (i: number, path: Path, inRoad: boolean) => {
    const a = frame(i, path, inRoad),
      b = frame(i + 1, path, inRoad)
    const main = path === 'main',
      wet = a.p.y + b.p.y < 0
    const mid = a.s + r.step * 0.5,
      center = r.lane(mid, path)
    const id = r.surfaceAt(mid, center)
    const strip = (m: T.Material, x: number, y: number, z: number, w: number, dx = x, dz = z) =>
      ribbons.strip(m, a.point(x, y), a.point(z, w), b.point(dx, y), b.point(dz, w), a.s, b.s)
    const shoulder = main ? 1.65 : 0.42
    // Second UV set follows the unwrapped road coordinates. Each branch
    // uses its physical offset, not a duplicate of the main line texture.
    const x = (d: number) => 0.5 + (d + 0.5) / r.film.width
    const y0 = (i + 0.5) / r.n,
      y1 = (i + 1.5) / r.n
    const left = a.left + shoulder,
      right = a.right - shoulder
    const nextLeft = b.left + shoulder,
      nextRight = b.right - shoulder
    ribbons.strip(
      pavement[id],
      a.point(left, 0),
      a.point(right, 0),
      b.point(nextLeft, 0),
      b.point(nextRight, 0),
      a.s,
      b.s,
      [x(left), y0, x(right), y0, x(nextLeft), y1, x(nextRight), y1],
    )
    if (id === 10)
      for (let j = 0; j < 4; j++) {
        const slice = (t: number) =>
          [a.left + shoulder, a.right - shoulder].map((d) => {
            const pt = r.at(a.s + t * r.step, d, path)
            return [pt.x, pt.y + 0.014, pt.z]
          })
        const u = slice(j / 4),
          v = slice(j / 4 + 0.019)
        ribbons.strip(timber, u[0], u[1], v[0], v[1], a.s, b.s)
      }
    if (i % 7 < 3 && (main || wet)) {
      const x = main ? 0 : (a.left + a.right) / 2,
        y = main ? 0 : (b.left + b.right) / 2
      strip(wet ? ice : white, x - 0.069, 0.014, x + 0.069, 0.014, y - 0.069, y + 0.069)
    }
    for (const sign of [-1, 1]) {
      const x = sign > 0 ? a.right : a.left,
        y = sign > 0 ? b.right : b.left
      const paint = wet ? ice : main ? (r.id === 4 ? lamps : white) : accent[path]
      strip(wet ? dark : sideRoad, x, 0, x - sign * shoulder, 0, y, y - sign * shoulder)
      strip(
        i % 4 < 2 ? (main && !wet ? red : paint) : white,
        x - sign * shoulder,
        0.009,
        x - sign * (shoulder + 0.45),
        0.009,
        y - sign * shoulder,
        y - sign * (shoulder + 0.45),
      )
      strip(
        paint,
        x - sign * (shoulder + 0.49),
        0.014,
        x - sign * (shoulder + 0.65),
        0.014,
        y - sign * (shoulder + 0.49),
        y - sign * (shoulder + 0.65),
      )
      strip(concrete, x, -0.9, x, 0.01, y, y)
      const section = r.section(mid)
      if (
        main &&
        !wet &&
        (r.id !== 0 || sign === (r.reverse ? -1 : 1)) &&
        section?.j.type !== 'ridge' &&
        section?.j.side !== sign
      ) {
        strip(sideRoad, x, -0.12, x + sign * 6, -5.4, y, y + sign * 6)
      }
      strip(steel, x, 0.24, x, 0.48, y, y)
      strip(paint, x, 0.62, x, 0.72, y, y)
      strip(steel, x, 0.72, x - sign * 0.1, 0.72, y, y - sign * 0.1)
      if (i % 3 === 0) {
        const [X, Y, Z] = a.point(x, 0)
        post(steel, X, Y + 0.36, Z, 0.14, 0.81)
        if (wet || i % 9 === 0)
          post(wet ? ice : main ? sun : paint, X, Y + 0.94, Z, 0.15, wet ? 0.72 : 0.34)
      }
      if (i % 10 === 0 && a.p.y > 1 && Math.abs(x) > 3.5) {
        const [X, Y, Z] = a.point(x - sign * 1.05, 0)
        post(concrete, X, (Y - 16) / 2 - 0.35, Z, 1, Y + 15)
      }
    }
    strip(concrete, a.left, -0.9, a.right, -0.9, b.left, b.right)
  }
  for (let i = 0; i < r.n; i++) {
    if (i % 40 === 0) yield
    const part = r.section((i + 0.5) * r.step)
    segment(i, 'main', !!part?.inRoad)
    if (part?.inRoad) segment(i, part.j.type, true)
  }
  for (const [material, transforms] of posts) {
    const geometry = material === concrete
      ? new T.CylinderGeometry(0.61, 0.82, 1, 7)
      : new T.BoxGeometry()
    const mesh = new T.InstancedMesh(geometry, material, transforms.length)
    transforms.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.receiveShadow = material instanceof T.MeshStandardMaterial
    group.add(mesh)
  }
  yield* ribbons.finish(group)
  for (let i = 0; i < 28; i++)
    for (let j = 0; j < 2; j++) {
      const p = r.at(j * 0.5, (i - 13.5) * 0.5)
      box(props, (i + j) % 2 ? white : dark, p.x, 0.022 + p.y, p.z, 0.502, 0.014, 0.502)
    }
  const board = (j: Junction) => {
    const s = j.start - 38,
      p = r.at(s),
      side = j.side
    const color = j.type === 'dive' ? '#46f5ff' : j.type === 'ridge' ? '#ffba4d' : '#beff83'
    const map = canvasTex(1024, 144, (c) => {
      c.fillStyle = '#102539'
      c.fillRect(0, 0, 1024, 144)
      c.fillStyle = color
      c.fillRect(side > 0 ? 512 : 0, 135, 512, 9)
      c.font = 'bold 65px sans-serif'
      c.textAlign = 'center'
      c.fillStyle = '#f0f6ff'
      c.fillText('↑  ' + (j.type === 'ridge' ? '水底主线' : '主线'), side > 0 ? 256 : 768, 90)
      c.fillStyle = color
      c.fillText(
        (side < 0 ? '↖  ' : '') + pathName[j.type] + (side > 0 ? '  ↗' : ''),
        side > 0 ? 768 : 256,
        90,
      )
    })
    const sign = add(
      props,
      new T.BoxGeometry(13.2, 1.84, 0.18),
      new T.MeshBasicMaterial({ map }),
      p.x,
      p.y + 6.4,
      p.z,
    )
    sign.rotation.y = -p.h
    for (const d of [r.width + 2, -r.width - 2]) {
      const q = r.at(s, d)
      box(props, steel, q.x, q.y + 3, q.z, 0.21, 6, 0.21)
      box(props, dark, q.x, q.y + 6.1, q.z, 5, 0.22, 0.18).rotation.y = -q.h
    }
    for (const end of [j.start, j.end]) {
      const q = r.at(end, 3.85 * side)
      cyl(props, dark, q.x, q.y + 1, q.z, 0.35, 0.44, 2, 8)
      for (const height of [0.32, 0.95, 1.58])
        cyl(props, accent[j.type], q.x, q.y + height, q.z, 0.46, 0.46, 0.31, 8)
    }
    for (let k = 0; k < 4; k++) {
      const p = r.line(j.start - 26 + k * 7, j.type)
      const d = j.side * (4.6 + k * 0.93),
        q = r.at(j.start - 26 + k * 7, d)
      for (const sign of [-1, 1]) {
        const obj = box(
          props,
          accent[j.type],
          q.x + Math.cos(p.h) * sign * 0.47,
          q.y + 0.038,
          q.z + Math.sin(p.h) * sign * 0.47,
          1.46,
          0.028,
          0.29,
        )
        obj.rotation.set(Math.atan(p.grade), -p.h - sign * 0.64, 0, 'YXZ')
      }
    }
    if (j.type === 'cut') {
      const stop = lit(0xff472d)
      for (let k = 0; k < 10; k++) {
        const q = r.at(j.start - 1, side * (4.08 + k * 0.724))
        box(gate, k % 2 ? white : stop, q.x, q.y + 0.68, q.z, 0.734, 1.28, 0.46).rotation.y = -q.h
      }
      for (let k = 0; k <= 24; k += 3) {
        const q = r.at(j.start - k, side * (3.85 + 0.22 * k))
        cyl(gate, stop, q.x, q.y + 0.5, q.z, 0.04, 0.35, 1, 7)
        cyl(gate, white, q.x, q.y + 0.52, q.z, 0.175, 0.23, 0.18, 7)
      }
    }
  }
  for (const j of r.junctions) board(j)
  const [start, end] = r.tunnel
  const roof = mat(0x354455, 0.36),
    trim = mat(0x212936, 0.25)
  const sections = Math.ceil((end - start) / 2)
  const rows: number[][][] = []
  for (let i = 0; i <= sections; i++) {
    const s = start + ((end - start) * i) / sections,
      w = r.width + 2.35
    const sample = (d: number, y: number) => {
      const p = r.at(s, d, 'main')
      return [p.x, p.y + y, p.z]
    }
    rows.push([
      sample(-w, -0.38),
      sample(-w, 4.2),
      sample(-w + 0.95, 6.8),
      sample(-w + 3, 8.1),
      sample(w - 3, 8.1),
      sample(w - 0.95, 6.8),
      sample(w, 4.2),
      sample(w, -0.38),
    ])
    if (i % 4 === 0 || i === sections) {
      const p = r.at(s)
      for (const side of [-1, 1]) {
        const q = r.at(s, side * (w - 0.16), 'main')
        box(props, trim, q.x, q.y + 2.1, q.z, 0.4, 4.3, 0.37).rotation.y = -p.h
        const a = r.at(s, side * (w - 1.32), 'main')
        box(props, lights, a.x, a.y + 6.3, a.z, 0.5, 0.34, 2.65).rotation.y = -p.h
        box(props, lights, q.x, q.y + 1.6, q.z, 0.48, 0.16, 2).rotation.y = -p.h
      }
      box(props, trim, p.x, p.y + 8, p.z, 2 * w - 4, 0.57, 0.61).rotation.y = -p.h
    }
  }
  sheet(props, roof, rows)
  yield* batchSteps(props)
  batch(gate)
  gate.visible = !r.cutOpen
}
