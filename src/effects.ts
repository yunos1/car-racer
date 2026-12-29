import * as T from 'three'
import { box, lit, mat, canvasTex, add, batch, cyl } from './art'
import { prefs } from './save'
import { wrap, MODE_ACADEMY, MODE_FREE } from './data'
import { surfaces } from './course'
import type { Race } from './race'
import { lookouts, gates } from './competition'
import { pitMarkers } from './strategy'
import type { Path } from './routes'
import { Model } from './model'
import { Marshals } from './marshals'
import type { Pose } from './vehicle'

export class Effects {
  group = new T.Group()
  marshals: Marshals
  trails: T.InstancedMesh
  marks = 0
  previous?: Pose
  count: number
  drops: T.Points
  dust: T.InstancedMesh
  particles: { x: number; y: number; z: number; dx: number; dy: number; dz: number; t: number }[] =
    []
  cursor = 0
  obj = new T.Object3D()
  constructor(public race: Race) {
    const { road: r } = race
    this.marshals = new Marshals(race)
    this.group.add(this.marshals.group)
    const low = prefs.quality === 0
    this.count = low ? 260 : 1150
    this.trails = new T.InstancedMesh(
      new T.PlaneGeometry(0.226, 1),
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: 0.41,
        depthWrite: false,
        side: T.DoubleSide,
      }),
      this.count,
    )
    this.trails.count = 0
    this.trails.renderOrder = 2
    this.trails.frustumCulled = false
    const pos = []
    for (let i = 0; i < (low ? 300 : 1480); i++)
      pos.push(Math.random() * 50 - 25, Math.random() * 23, Math.random() * 50 - 25)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    const map = canvasTex(32, 32, (c) => {
      const grad = c.createRadialGradient(16, 16, 2, 16, 16, 16)
      grad.addColorStop(0, '#ffffff')
      grad.addColorStop(1, '#ffffff00')
      c.fillStyle = grad
      c.fillRect(0, 0, 32, 32)
    })
    this.drops = new T.Points(
      g,
      new T.PointsMaterial({
        map,
        size: 0.13,
        color: 0xf1fbff,
        transparent: true,
        depthWrite: false,
      }),
    )
    this.drops.frustumCulled = false
    this.dust = new T.InstancedMesh(
      new T.PlaneGeometry(),
      new T.MeshBasicMaterial({ map, transparent: true, opacity: 0.55, depthWrite: false }),
      low ? 48 : 160,
    )
    this.dust.count = 0
    this.dust.frustumCulled = false
    this.group.add(this.trails, this.drops, this.dust)
    const signs = new T.Group(),
      yellow = lit(0xffbd32),
      cyan = lit(0x60fbe5),
      orange = lit(0xfe5522),
      white = lit(0xffffff),
      black = lit(0x111929)
    const banner = (s: number, m: T.Material) => {
      const p = r.at(s)
      for (const j of [-1, 1]) {
        const q = r.at(s, (r.width + 1) * j)
        cyl(signs, m, q.x, q.y + 2, q.z, 0.088, 0.118, 4)
      }
      box(signs, m, p.x, p.y + 0.024, p.z, 2 * r.width, 0.025, 0.42).rotation.y = -p.h
    }
    const service = pitMarkers(race.mode, r.length, race.finish)
    if (service.length) {
      const violet = lit(0xbc8eff)
      const board = new T.MeshBasicMaterial({
        map: canvasTex(128, 128, (ctx) => {
          ctx.fillStyle = '#ad80ff'
          ctx.fillRect(0, 0, 128, 128)
          ctx.fillStyle = '#291747'
          ctx.fillRect(6, 6, 116, 116)
          ctx.fillStyle = '#f6edff'
          ctx.font = 'italic bold 106px Arial'
          ctx.textAlign = 'center'
          ctx.fillText('P', 59, 103)
        }),
      })
      for (const s of service) {
        const part = r.section(s)
        const paths: Path[] = ['main']
        if (part?.inRoad) paths.push(part.j.type)
        for (const path of paths) {
          const [lo, hi] = r.bounds(s, path)
          const p = r.line(s, path)
          for (const side of [-1, 1]) {
            const d = side < 0 ? lo + 0.1 : hi - 0.1
            const q = r.at(s, d, path)
            cyl(signs, violet, q.x, q.y + 1.35, q.z, 0.074, 0.074, 2.7)
            box(signs, board, q.x, q.y + 2.55, q.z, 1.58, 1.58, 0.08).rotation.y = -p.h
          }
          if (s !== 0) {
            for (let d = lo + 0.8; d < hi - 0.6; d += 1.3) {
              const q = r.at(s, d, path)
              box(signs, violet, q.x, q.y + 0.032, q.z, 0.71, 0.018, 0.19).rotation.set(
                Math.atan(q.grade),
                -q.h,
                0,
                'YXZ',
              )
            }
          }
        }
      }
    }
    if (race.mode === MODE_FREE) {
      for (const u of lookouts) {
        const p = r.at(u * r.length, r.width - 1.2)
        const ring = add(
          signs,
          new T.TorusGeometry(1.27, 0.11, 8, 28),
          yellow,
          p.x,
          p.y + 2.36,
          p.z,
        )
        ring.rotation.y = -p.h
        banner(u * r.length, yellow)
      }
    }
    if (race.mode === MODE_ACADEMY) {
      if (!race.lesson) {
        for (const d of gates) banner(d, cyan)
        for (let s = 85; s < 123; s += 3)
          for (const side of [-1, 1]) {
            const p = r.at(s, side * (r.width - 1))
            cyl(signs, orange, p.x, p.y + 0.31, p.z, 0.052, 0.224, 0.62, 8)
            cyl(signs, white, p.x, p.y + 0.312, p.z, 0.128, 0.16, 0.121, 8)
          }
      } else banner(race.start + race.finish, cyan)
    }
    if (race.mode === 1) {
      const part = r.section(race.finish)
      if (part?.inRoad) {
        const j = part.j
        const p = r.line(race.finish, j.type)
        box(signs, white, p.x, p.y + 4.2, p.z, j.half * 2, 0.8, 0.18).rotation.y = -p.h
        for (const d of [-1, 1]) {
          const q = r.line(race.finish, j.type, d * j.half)
          cyl(signs, white, q.x, q.y + 2, q.z, 0.12, 0.12, 4.2)
        }
      }
      banner(race.finish, white)
      for (let i = 0; i < 30; i++)
        for (let j = 0; j < 3; j++) {
          const p = r.at(race.finish, ((i - 14.5) * r.width) / 14.5)
          box(
            signs,
            (i + j) % 2 ? white : black,
            p.x,
            p.y + 4 + j * 0.37,
            p.z,
            r.width / 14.4,
            0.38,
            0.145,
          ).rotation.y = -p.h
        }
    }
    batch(signs)
    this.group.add(signs)
  }
  update(dt: number, cam: T.Camera) {
    const { v, road: r } = this.race,
      p = v.pose,
      id = v.surface
    const n = this.obj,
      mode = prefs.reduce
    this.marshals.update()
    const submerged = v.depth > 1
    const snow = r.weather === 3 && !r.rain,
      wet = r.sky > 0.08
    this.drops.visible =
      (wet || snow) && !mode && !submerged && !r.inTunnel(v.point.s, v.point.path)
    if (this.drops.visible) {
      const a = this.drops.geometry.getAttribute('position')
      this.drops.geometry.setDrawRange(0, Math.floor(a.count * (snow ? 0.88 : r.sky)))
      const m = this.drops.material as T.PointsMaterial
      m.size = snow ? 0.147 : 0.071
      m.opacity = snow ? 0.94 : 0.67
      this.drops.position.copy(cam.position)
      for (let i = 0; i < a.count; i++) {
        a.setXYZ(
          i,
          wrap(a.getX(i) + (r.wind * 0.23 - Math.sin(p.h) * v.speed) * dt + 25, 50) - 25,
          wrap(a.getY(i) + 6 - (snow ? 3.2 : 19) * dt, 23) - 6,
          wrap(a.getZ(i) + Math.cos(p.h) * v.speed * dt + 25, 50) - 25,
        )
      }
      a.needsUpdate = true
    }
    const slip = Math.max(...v.wheels.map((w) => Math.abs(w.slip) + Math.abs(w.alpha)))
    const distance = this.previous ? Math.hypot(p.x - this.previous.x, p.z - this.previous.z) : 0
    if (!this.previous || distance > 4) this.previous = p
    if (distance > 0.33 && distance <= 4 && v.speed > 1) {
      const old = this.previous!
      if (surfaces[id].sink || slip > 0.26)
        for (const side of [-1, 1]) {
          const d = side * (v.car.width / 2 - 0.14),
            a = v.car.wb * 0.5
          const x = (p.x + old.x) / 2 + d * Math.cos(p.h) - a * Math.sin(p.h),
            z = (p.z + old.z) / 2 + d * Math.sin(p.h) + a * Math.cos(p.h)
          const q = r.locate(x, z, v.point.s)
          n.position.set(x, q.y + 0.032, z)
          n.rotation.set(Math.atan(q.grade), -q.h, 0, 'YXZ')
          n.rotateX(-Math.PI / 2)
          n.scale.set(1, distance + 0.19, 1)
          n.updateMatrix()
          const index = this.marks++ % this.count
          this.trails.setMatrixAt(index, n.matrix)
          this.trails.setColorAt(
            index,
            new T.Color(id === 4 ? 0x6588b3 : id === 7 ? 0xd0edff : 0x141116),
          )
          this.trails.count = Math.min(this.count, this.marks)
          this.trails.instanceMatrix.needsUpdate = true
          this.trails.instanceColor!.needsUpdate = true
        }
      this.previous = p
    }
    const spray = v.moisture > 0.24
    const dusty = [2, 3, 4, 6, 7, 9, 1, 11, 12, 13].includes(id)
    if (
      !mode &&
      !this.race.strategy.pit.active &&
      dt > 0 &&
      v.speed > 4 &&
      (spray || dusty || slip > 0.24)
    ) {
      for (const side of [-1, 1]) {
        const index = this.cursor++ % this.dust.instanceMatrix.count
        const k = side * (0.77 + Math.random() * 0.21)
        this.particles[index] = {
          x: p.x - 1.46 * Math.sin(p.h) + k * Math.cos(p.h),
          y: p.y + 0.17,
          z: p.z + 1.46 * Math.cos(p.h) + k * Math.sin(p.h),
          dx: side * Math.cos(p.h) * 2.88,
          dy: submerged
            ? 1.8 + Math.random() * 3
            : 0.52 + Math.random() * (spray ? 1.42 + 2.14 * v.moisture : 1.42),
          dz: side * Math.sin(p.h) * 2.88,
          t: submerged ? 0.87 : 0.54,
        }
        this.dust.setColorAt(
          index,
          new T.Color(
            spray || id === 4 || id === 11
              ? 0xe4f6ff
              : id === 6
                ? 0x825337
                : dusty
                  ? 0xe7b588
                  : 0xdee4ec,
          ),
        )
      }
      this.dust.instanceColor!.needsUpdate = true
    }
    this.dust.count = this.particles.length
    for (const [i, part] of this.particles.entries()) {
      part.t = Math.max(0, part.t - dt)
      part.x += part.dx * dt
      part.y += part.dy * dt
      part.z += part.dz * dt
      n.position.set(part.x, part.y, part.z)
      n.quaternion.copy(cam.quaternion)
      n.scale.setScalar(
        Math.sin(Math.min(1, part.t / (submerged ? 0.87 : 0.54)) * Math.PI) *
          (submerged ? 0.28 : 0.91),
      )
      n.updateMatrix()
      this.dust.setMatrixAt(i, n.matrix)
    }
    this.dust.instanceMatrix.needsUpdate = true
  }
}

export class Interior {
  mirror = new T.WebGLRenderTarget(512, 128)
  camera = new T.PerspectiveCamera(43, 4, 0.2, 420)
  dial: T.CanvasTexture
  glass: T.Mesh[]
  clock = 0
  constructor(public model: Model) {
    const root = model.inside
    const black = mat(0x0c1320),
      rim = mat(0x3b4652, 0.34),
      leather = mat(0x212432)
    const dial = (this.dial = canvasTex(512, 152, () => {}))
    add(
      root,
      new T.PlaneGeometry(0.489, 0.145),
      new T.MeshBasicMaterial({ map: dial }),
      -0.31,
      0.92,
      -0.682,
    )
    box(root, black, -0.31, 0.907, -0.707, 0.561, 0.213, 0.047, 0.02)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++)
        box(root, rim, s * 0.707, 0.808 + i * 0.014, -0.579, 0.173, 0.006, 0.053)
      box(root, leather, s * 0.88, 0.653, -0.24, 0.17, 0.45, 1.36, 0.063)
      box(root, rim, s * 0.884, 0.87, -0.24, 0.177, 0.013, 1.32)
    }
    for (let j = 0; j < 2; j++) {
      const x = 0.21 + j * 0.108
      cyl(root, rim, x, 0.736, -0.496, 0.036, 0.036, 0.092).rotation.x = Math.PI / 2
      cyl(root, black, x, 0.736, -0.437, 0.028, 0.028, 0.028).rotation.x = Math.PI / 2
    }
    box(root, black, 0, 1.51, -0.282, 1.67, 0.095, 0.49, 0.036)
    const glass = (x: number, y: number, z: number, w: number, h: number) => {
      box(root, black, x, y, z - 0.01, w + 0.022, h + 0.024, 0.021, 0.008)
      const mesh = add(
        root,
        new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({ map: this.mirror.texture }),
        x,
        y,
        z + 0.006,
      )
      return mesh
    }
    this.glass = [
      glass(-0.123, 1.291, -0.456, 0.207, 0.052),
      glass(-0.852, 1.042, -0.51, 0.146, 0.081),
      glass(0.27, 1.042, -0.51, 0.146, 0.081),
    ]
    this.glass.forEach((m, i) => {
      const uv = m.geometry.getAttribute('uv')
      const start = [0.78, 1, 0.29][i],
        range = [0.56, 0.29, 0.29][i]
      for (let j = 0; j < 4; j++) uv.setX(j, start - range * uv.getX(j))
    })
    // Articulated gloves follow the steering rim. Sleeves remain anchored below the camera.
    for (const s of [-1, 1]) {
      const hand = box(model.wheel, leather, s * 0.204, -0.014, 0.042, 0.095, 0.127, 0.081, 0.038)
      hand.rotation.z = s * 0.19
      box(model.wheel, rim, s * 0.167, 0.015, 0.06, 0.034, 0.067, 0.039, 0.016)
      for (let i = 0; i < 3; i++)
        box(model.wheel, black, s * 0.237, 0.032 - i * 0.022, 0.073, 0.021, 0.016, 0.018, 0.007)
    }
  }
  render(renderer: T.WebGLRenderer, scene: T.Scene, race: Race, dt: number) {
    this.clock -= dt
    if (this.clock > 0) return
    this.clock = prefs.quality === 0 ? 0.12 : 0.055
    const { v } = race,
      p = v.pose,
      c = this.camera
    const canvas = this.dial.image as HTMLCanvasElement,
      ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#060d17'
    ctx.fillRect(0, 0, 512, 152)
    ctx.fillStyle = 'white'
    ctx.textAlign = 'center'
    ctx.font = 'italic 800 74px Arial'
    ctx.fillText(Math.round(v.kph).toString(), 233, 99)
    ctx.font = 'bold 19px Arial'
    ctx.fillStyle = '#7cceff'
    ctx.fillText('KM / H', 233, 130)
    ctx.font = 'italic bold 46px Arial'
    ctx.fillStyle = '#ff672b'
    ctx.fillText((v.manual ? 'M' : 'D') + (v.gear || 'R'), 345, 87)
    for (let i = 0; i < 33; i++) {
      ctx.fillStyle = i / 33 < v.rpm / v.car.red ? (i < 28 ? '#86f4fd' : '#ff5022') : '#243145'
      ctx.fillRect(55 + i * 12, 8, 10, 12)
    }
    this.dial.needsUpdate = true
    c.position.set(p.x - 1.8 * Math.sin(p.h), p.y + 1.22, p.z + 1.8 * Math.cos(p.h))
    c.rotation.set(-0.085 - p.pitch, Math.PI - p.h, 0, 'YXZ')
    this.model.group.visible = false
    renderer.setRenderTarget(this.mirror)
    renderer.render(scene, c)
    renderer.setRenderTarget(null)
    this.model.group.visible = true
  }
  dispose() {
    this.mirror.dispose()
  }
}
