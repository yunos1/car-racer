import * as T from 'three'
import { add, batch, beam, box, mat, lit, softShadow } from './art'
import { type Car, type Tune } from './data'
import { type Vehicle, type Pose } from './vehicle'
import { coachwork, shadowHull } from './coachwork'
import { prefs } from './save'
import { wheelAssembly } from './runningGear'
export function logo(parent: T.Group, m: T.Material, x: number, y: number, z: number, scale = 1) {
  for (let i = -1; i <= 1; i++) {
    const b = box(parent, m, x + i * 0.046 * scale, y, z, 0.024 * scale, 0.071 * scale, 0.008)
    b.rotation.z = -0.5
  }
}
export class Model {
  group = new T.Group()
  body = new T.Group()
  hood = new T.Group()
  inside = new T.Group()
  wheels: T.Group[] = []
  wheel = new T.Group()
  brake = lit(0xff3025)
  shadow: T.Mesh
  hull?: T.Mesh

  calipers: T.Group[] = []
  constructor(
    public car: Car,
    public setup: Tune,
    role: 'player' | 'traffic' | 'ghost' = 'player',
    compact = false,
  ) {
    const { body, group, hood } = this
    const detailed = role === 'player' && !compact
    group.add(body, hood, this.inside)
    this.inside.visible = hood.visible = false
    const { paint, black, chrome } = coachwork(body, hood, car, setup, this.brake, detailed)
    const truck = car.name === 'Dune T6',
      r = truck ? 0.414 : 0.346
    for (const sign of [-1, 1])
      for (const z of [-car.wb / 2, car.wb / 2]) {
        const { wheel, caliper } = wheelAssembly(r, setup, sign, detailed)
        wheel.position.set(sign * (car.width / 2 - (truck ? 0.158 : 0.141)), r, z)
        group.add(wheel)
        this.wheels.push(wheel)
        this.calipers.push(caliper)
      }
    this.shadow = softShadow(group, car.width * 1.49, car.len * 1.32, 0.96)
    if (role === 'player') this.cockpit(black, chrome, paint)
    if (!compact && prefs.quality && role !== 'ghost') {
      group.traverse((o) => {
        if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial) o.receiveShadow = true
      })
      this.hull = shadowHull(group, car)
    }
  }
  spinWheel(index: number, radians: number, steer = 0) {
    this.wheels[index].rotation.set(-radians, -steer, 0, 'YXZ')
    this.calipers[index].rotation.x = radians
  }
  cockpit(black: T.Material, chrome: T.Material, paint: T.Material) {
    const b = this.inside,
      w = this.wheel
    box(b, black, 0, 0.63, -0.964, 1.95, 0.415, 0.581, 0.064)
    box(b, black, 0, 0.721, -0.635, 1.86, 0.24, 0.19, 0.032)
    box(b, chrome, 0, 0.774, -0.532, 1.77, 0.015, 0.015)
    box(b, paint, 0, 0.704, -1.57, 1.85, 0.245, 1.314, 0.081)
    w.position.set(-0.31, 0.858, -0.412)
    b.add(w)
    add(w, new T.TorusGeometry(0.202, 0.022, 10, 48), black)
    for (const n of [0, Math.PI / 2, Math.PI]) {
      const arm = box(w, chrome, Math.cos(n) * 0.093, -Math.sin(n) * 0.093, 0, 0.19, 0.036, 0.025)
      arm.rotation.z = -n
    }
    box(w, black, 0, 0, 0.014, 0.151, 0.102, 0.074, 0.024)
    logo(w, chrome, 0, 0, 0.055, 0.74)
    for (const s of [-1, 1]) {
      beam(b, black, [s * 0.876, 0.741, -1.02], [s * 0.701, 1.54, -0.17], 0.04)
      box(w, mat(0x222a3c), s * 0.203, 0, 0.015, 0.086, 0.136, 0.085, 0.038)
      box(w, paint, s * 0.207, -0.041, 0.054, 0.079, 0.023, 0.009)
    }
    batch(b)
    batch(w)
  }
  place(p: Pose, v?: Vehicle) {
    this.group.position.set(p.x, p.y, p.z)
    this.group.rotation.set(0, -p.h, 0)
    this.body.rotation.set(p.pitch, 0, p.roll)
    this.hull?.rotation.copy(this.body.rotation)
    this.hood.rotation.copy(this.body.rotation)
    this.inside.rotation.copy(this.body.rotation)
    this.shadow.rotation.x =
      (v ? Math.atan(v.point.grade) * Math.cos(p.h - v.point.h) : p.pitch) - Math.PI / 2
    this.shadow.position.y = 0.035 + (v ? v.point.y - p.y : 0)
    if (!v) {
      const radius = this.car.name === 'Dune T6' ? 0.414 : 0.346
      this.brake.color.set(0xcf100a)
      this.wheels.forEach((w, i) => {
        this.spinWheel(i, 0)
        w.position.y = radius - Math.sin(p.pitch) * w.position.z
      })
      return
    }
    this.brake.color.set(v.brake > 0.12 ? 0xff5a3e : 0xcf100a)
    this.wheel.rotation.z = -v.steerAngle * 3.9
    this.wheels.forEach((o, i) => {
      const w = v.wheels[[0, 2, 1, 3][i]]
      this.spinWheel(i, w.spin, i % 2 === 0 ? v.steerAngle : 0)
      o.position.y =
        v.radius -
        p.pitch * o.position.z +
        p.roll * o.position.x +
        w.compression -
        v.tune.height * 0.01 -
        v.adapt * 0.035
    })
  }
}
