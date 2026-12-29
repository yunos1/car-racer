import R from '@dimforge/rapier3d-compat'
import { clamp, damp, lerp, wrap, angle, type Car, type Tune } from './data'
import { Course, surfaces, type RoutePoint } from './course'
import { Tires } from './tires'
import type { Controls } from './input'
import { dt, type Pose } from './motion'
export { dt, interpolate, type Pose } from './motion'
const g = 9.81,
  gears = [-3.1, 3.18, 2.17, 1.59, 1.23, 1, 0.82]
export const empty: Controls = { gas: 0, brake: 0, steer: 0, hand: false }
function wheel() {
  return {
    load: 0,
    omega: 0,
    slip: 0,
    alpha: 0,
    compression: 0,
    vel: 0,
    ground: 0,
    water: 0,
    grip: 1,
    spin: 0,
    locked: false,
  }
}
// The solver integrates motion in the track plane. Each corner has its own vertical
// suspension state. Road height and pitch are reconstructed in the local tangent frame.
export class Vehicle {
  world = new R.World({ x: 0, y: 0, z: 0 })
  body: R.RigidBody
  wheels = Array.from({ length: 4 }, wheel)
  point: RoutePoint
  pose!: Pose
  prev!: Pose
  speed = 0
  forward = 0
  side = 0
  yaw = 0
  ax = 0
  ay = 0
  rpm = 900
  gear = 1
  shift = 0
  gas = 0
  brake = 0
  steer = 0
  steerAngle = 0
  impact = 0
  wallTimer = 0
  active = 0
  reverseHold = 0
  manual = false
  sensitivity = 1
  level = 1
  draft = 0
  adapt = 0
  power = 1
  lockedSurface = -1
  nitro = false
  tires = new Tires()
  tireWear = true
  jumpOffset = 0
  jumpVelocity = 0
  jumpTime = 0
  lastJumpAirTime = 0
  get tire() {
    return this.tune.tire
  }
  get moisture() {
    if (this.wheels[0].load > 0) return this.wheels.reduce((sum, wheel) => sum + wheel.water, 0) / 4
    return this.road.moisture(
      this.point.s,
      this.point.d,
      this.lockedSurface >= 0 ? this.lockedSurface : undefined,
    )
  }
  lateralGrip(s: number, d: number) {
    const base = this.lockedSurface >= 0 ? this.lockedSurface : this.road.substrate(s, d)
    const mat = surfaces[base]
    const water = this.road.moisture(s, d, base)
    return mat.lat * this.terrainGrip(base, water) * this.tires.grip(water, this.speed, base)
  }
  private terrainGrip(base: number, water: number) {
    const grip = surfaces[base].grip[this.tire]
    return base === 0 ? lerp(grip, surfaces[1].grip[this.tire], water) : grip
  }
  speedLimit = Infinity
  get depth() {
    return Math.max(0, -this.point.y)
  }
  // AI and the physical car obey the same pace limits. Restrict both the
  // rigid body and the cached velocity used by the next tire solve.
  limitSpeed(max: number) {
    if (this.speed <= max) return
    const ratio = max / this.speed,
      vel = this.body.linvel()
    this.body.setLinvel({ x: vel.x * ratio, y: 0, z: vel.z * ratio }, true)
    this.forward *= ratio
    this.side *= ratio
    this.speed = max
    for (const w of this.wheels) w.omega *= ratio
  }
  constructor(
    public road: Course,
    public car: Car,
    public tune: Tune,
  ) {
    this.world.timestep = dt
    this.body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .enabledTranslations(true, false, true)
        .enabledRotations(false, true, false)
        .setCanSleep(false),
    )
    this.world.createCollider(
      R.ColliderDesc.cuboid(car.width / 2, 0.45, car.len / 2)
        .setMass(car.mass)
        .setRestitution(0.08),
      this.body,
    )
    this.point = road.at(0)
    this.reset(0)
  }
  dispose() {
    this.world.free()
  }
  reset(s: number, d = 0, v = 0) {
    const q = (this.point = this.road.at(s, d))
    const p = q.path === 'main' ? q : this.road.line(s, q.path, d - this.road.lane(s, q.path))
    this.body.setTranslation({ x: p.x, y: 0, z: p.z }, true)
    this.body.setRotation({ x: 0, y: -Math.sin(p.h / 2), z: 0, w: Math.cos(p.h / 2) }, true)
    this.body.setLinvel({ x: v * Math.sin(p.h), y: 0, z: -v * Math.cos(p.h) }, true)
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    this.speed = this.forward = v
    this.ax =
      this.ay =
      this.impact =
      this.side =
      this.yaw =
      this.reverseHold =
      this.steer =
      this.gas =
      this.brake =
      this.shift =
        0
    this.jumpOffset = this.jumpVelocity = this.jumpTime = this.lastJumpAirTime = 0
    this.rpm = 900
    this.gear = v > 20 ? 3 : 1
    this.wheels.forEach((w) => Object.assign(w, wheel(), { omega: v / this.radius }))
    this.prev = this.pose = {
      ...p,
      y: p.y + this.tune.height * 0.01,
      pitch: Math.atan(p.grade),
      roll: 0,
    }
  }
  get radius() {
    return this.car.name === 'Dune T6' ? 0.414 : 0.346
  }
  get electric() {
    return this.car.name === 'Lumen E1'
  }
  get kph() {
    return this.speed * 3.6
  }
  get jumping() {
    return this.jumpOffset > 0.001 || this.jumpVelocity > 0.001
  }
  triggerJump(power = 7.2) {
    if (this.jumping) return false
    this.jumpVelocity = power
    this.jumpTime = 0
    this.lastJumpAirTime = 0
    return true
  }
  applyBoost(power: number) {
    const velocity = this.body.linvel(),
      heading = this.pose.h
    this.body.setLinvel(
      {
        x: velocity.x + Math.sin(heading) * power,
        y: 0,
        z: velocity.z - Math.cos(heading) * power,
      },
      true,
    )
  }
  change(n: number) {
    if (this.shift > 0 || this.electric) return
    const next = clamp(this.gear + n, 1, 6)
    if (next !== this.gear) {
      this.gear = next
      this.shift = 0.18
    }
  }
  get surface() {
    return this.lockedSurface >= 0
      ? this.lockedSurface
      : this.road.ground(this.point.s, this.point.d)
  }
  step(input: Controls) {
    const { car: c, tune: t, body, road, point: p } = this,
      m = c.mass,
      v = this.speed,
      u = this.forward,
      h = this.pose.h
    const cs = Math.cos(h),
      sn = Math.sin(h),
      r = this.radius
    this.prev = this.pose
    this.impact = 0
    if (this.jumping) {
      this.jumpTime += dt
      this.jumpVelocity -= g * dt
      this.jumpOffset += this.jumpVelocity * dt
      if (this.jumpOffset <= 0) {
        this.lastJumpAirTime = this.jumpTime
        this.jumpOffset = this.jumpVelocity = this.jumpTime = 0
      }
    }
    this.wallTimer -= dt
    this.shift -= dt
    this.active = 0
    const steerRate = input.analog
      ? 19
      : Math.sign(input.steer) !== Math.sign(this.steer) || !input.steer
        ? 10
        : 5.9
    this.steer = damp(this.steer, input.steer, steerRate * this.sensitivity, dt)
    const maxAngle = 0.55 / (1 + 0.0039 * v * v) + 0.016
    this.steerAngle = this.steer * maxAngle * (0.7 + 0.3 * this.sensitivity) * (2.66 / c.wb)
    // A held brake must come to a full stop before selecting reverse.
    this.reverseHold = input.brake > 0.2 && Math.abs(u) < 0.32 ? this.reverseHold + dt : 0
    if (this.reverseHold > 0.32 && v < 0.8) this.gear = 0
    if (input.gas && this.gear === 0 && u > -0.4) this.gear = 1
    const reverse = this.gear === 0
    this.gas = damp(
      this.gas,
      (reverse ? input.brake : input.gas) * this.power,
      this.electric ? 18 : 9,
      dt,
    )
    this.brake = damp(this.brake, reverse ? input.gas : input.brake, 24, dt)
    const ratio =
      ((this.electric ? (reverse ? -8.4 : 8.4) : gears[this.gear] * c.final) * t.ratio) / 100
    const driven = this.wheels.filter((_, i) => c.drive === 'AWD' || (c.drive === 'FWD') === i < 2)
    const shaft = driven.reduce((sum, w) => sum + Math.abs(w.omega), 0) / driven.length
    const rev = Math.max(Math.abs(u / r), shaft * 0.96) * Math.abs(ratio) * 9.5493
    this.rpm = damp(
      this.rpm,
      this.electric ? rev : clamp(Math.max(rev, 900 + this.gas * 1700), 900, c.red + 100),
      18,
      dt,
    )
    if (!this.manual && !this.electric && !reverse && this.shift <= -0.16) {
      if (this.rpm > c.red * 0.935 && Math.abs((u * ratio) / r) * 9.55 > c.red * 0.84)
        this.change(1)
      else if (this.gear > 1 && this.rpm < c.red * (this.gas > 0.5 ? 0.44 : 0.31)) this.change(-1)
    }
    const curve = this.electric
      ? Math.min(1, 5100 / Math.max(1, this.rpm))
      : 0.99 - 0.82 * (this.rpm / c.red - 0.59) ** 2
    let torque =
      c.tq *
      this.gas *
      curve *
      (this.shift > 0 || this.rpm >= c.red || (reverse && v > 13) ? 0 : 0.93)
    if (this.nitro && !reverse) torque *= 1.42
    const regen = (this.electric ? 75 : 18) * (1 - this.gas) * clamp(v / 4)
    torque -= regen * Math.sign(u * ratio)
    const delta = angle(h - p.h),
      longGrade = p.grade * Math.cos(delta),
      sideGrade = p.grade * Math.sin(-delta)
    // Hill-start assistance fades out at road speed. A two-wheel-drive car
    // on street tires must still be able to restart on steep ice or mud.
    const uphill = longGrade * (reverse ? -1 : 1) > 0
    const assist = uphill ? 0.82 * clamp(this.gas * 3) * clamp((11 - v) / 7) : 0
    const aero = v * v * (0.18 + t.aero * 0.0078)
    const cg = c.cg + t.height * 0.01 + this.adapt * 0.035,
      track = c.width - 0.29
    const st = (1.25 * t.spring) / 100 + 0.45,
      dam = 0.25 + t.damping * 0.012 + this.adapt * 0.23
    const loadX = (this.ax * m * cg) / c.wb,
      loadY = (this.ay * m * cg) / track
    let fx =
      -Math.sign(u) * v * v * (0.37 + t.aero * 0.0019) * (1 - this.draft * 0.36) -
      m * g * longGrade * (1 - assist)
    const immersed = clamp(this.depth / 1.5)
    fx -= immersed * m * 0.0029 * u * Math.abs(u)
    let fy =
        (1 - immersed) * road.wind * 17 * clamp(v / 8) - m * g * sideGrade - this.side * v * 1.2,
      moment = 0
    let cornerGrip = 0
    const aid = this.level === 0 ? 1.25 : this.level === 2 ? 0.7 : 1
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i],
        front = i < 2,
        sign = i % 2 ? 1 : -1
      const a = (front ? 1 - c.bias : -c.bias) * c.wb,
        b = (sign * track) / 2
      const s = p.s + a * Math.cos(delta) - b * Math.sin(delta),
        d = p.d + b * Math.cos(delta) + a * Math.sin(delta)
      const ground = this.lockedSurface >= 0 ? this.lockedSurface : road.substrate(s, d)
      const travel = this.jumping ? 0 : dt * v
      const water = (w.water = road.moisture(s, d, ground, travel))
      w.ground = ground === 0 && water > 0.25 ? 1 : ground
      const mat = surfaces[ground]
      const rut = mat.sink ? road.rut(s, d, 0.1 * clamp(v / 10)) : 0
      const packed =
        ground === 4
          ? rut * 0.14 - road.snow * 0.15
          : ground === 6
            ? -rut * 0.081 - water * 0.054
            : 0
      const bump =
        mat.bump *
          (Math.sin(s * mat.hz + b * 3) + 0.35 * Math.sin(s * mat.hz * 2.17 + b)) *
          (1 - rut * 0.3) -
        mat.sink * (0.22 + rut * 0.56)
      const staticLoad = m * g * (front ? c.bias : 1 - c.bias) * 0.5
      const transfer = (front ? -1 : 1) * loadX * 0.5 - sign * loadY * (front ? 0.54 : 0.46)
      const spring = m * 32 * st,
        bar = (w.compression - this.wheels[i ^ 1].compression) * spring * 0.26
      const limit = c.travel * 0.57 + t.height * 0.004 + this.adapt * 0.022
      const target = (transfer + aero * 0.25 - bar) / spring + bump
      w.vel += dt * ((target - w.compression) * 165 * st - w.vel * 21 * dam)
      w.compression = clamp(w.compression + dt * w.vel, -c.travel * 0.6, limit)
      const stop = Math.max(0, target - limit) * spring * 1.9
      w.load = clamp(
        staticLoad +
          transfer +
          aero * 0.25 +
          (bump - w.compression) * spring * 0.25 -
          w.vel * m * dam * 0.65 +
          stop,
        staticLoad * 0.06,
        staticLoad * 2.6,
      )
      const mu =
        this.terrainGrip(ground, water) *
        this.tires.grip(water, v, ground) *
        (1 + packed) *
        (1 - road.stormIce * (this.tire === 2 ? 0.4 : 1)) *
        (1 - 0.085 * (w.load / staticLoad - 1))
      w.grip = mu * mat.mu
      cornerGrip += mu * mat.lat * 0.25
      const cap = w.load * mu * mat.mu
      const steer = front ? this.steerAngle : 0,
        co = Math.cos(steer),
        si = Math.sin(steer)
      const vx = (u - this.yaw * b) * co + (this.side + this.yaw * a) * si
      const vy = (this.side + this.yaw * a) * co - (u - this.yaw * b) * si
      const divisor = Math.max(2.8, Math.abs(vx))
      w.alpha = Math.atan2(vy, divisor)
      const drive =
        c.drive === 'AWD' ? (front ? 0.23 : 0.27) : (c.drive === 'FWD') === front ? 0.5 : 0
      let driveForce = (torque * ratio * drive) / r
      let brake = this.brake * m * 8.1 * (front ? t.brake / 100 : 1 - t.brake / 100)
      if (Math.abs(driveForce) > cap * 0.94 && t.tcs && !input.hand) {
        driveForce = lerp(driveForce, Math.sign(driveForce) * cap * 0.94, clamp(t.tcs * 0.44 * aid))
        this.active |= 2
      }
      if (t.abs && brake > cap * 0.95 && v > 1) {
        brake = lerp(brake, cap * 0.94, clamp(t.abs * 0.49 * aid))
        this.active |= 1
      }
      w.locked = input.hand && !front
      // Implicit longitudinal tire stiffness keeps the contact patch stable at walking pace.
      const inertia = 1.44,
        slip0 = (w.omega * r - vx) / divisor
      if (drive) driveForce *= clamp((c.red + 160 - Math.abs(w.omega * ratio) * 9.55) / 340)
      const demand = driveForce - Math.sign(vx) * Math.min(brake, (Math.abs(vx) * m) / (dt * 6))
      const response = (dt * r * r) / (inertia * divisor)
      const trial = (slip0 + demand * response) / (1 + response * cap * 11)
      const traction = clamp(trial * 11, -1, 1) * cap
      w.omega += (dt * (demand - traction) * r) / inertia
      if (brake && w.omega * vx < 0) w.omega = 0
      if (w.locked) w.omega = 0
      w.omega = clamp(w.omega, -280, 280)
      w.slip = (w.omega * r - vx) / divisor
      if (this.tireWear && travel > 0) {
        const slip = clamp((Math.abs(w.slip) - 0.055) * 3.2)
        const scrub = clamp((Math.abs(w.alpha) - 0.055) * 3.8)
        const stress =
          (1 +
            2.3 * slip +
            2.7 * scrub +
            this.brake ** 2 * 0.75 +
            (w.locked ? 2 : 0) +
            (this.nitro ? 0.34 : 0)) *
          (w.load / staticLoad) ** 1.25
        this.tires.scrub(travel / 4, water, ground, stress)
      }
      let tx = w.locked ? -cap * clamp(vx / 2, -1, 1) : traction
      let ty =
        -w.load *
        mu *
        mat.lat *
        Math.tanh(w.alpha * 9.2) *
        (1 - 0.27 * clamp((Math.abs(w.alpha) - 0.15) * 2.2))
      if (w.locked) ty *= 0.25
      const circle = Math.max(1, Math.hypot(tx / cap, ty / (mu * w.load * mat.lat)))
      const slide = 1 - 0.21 * clamp((Math.abs(w.slip) - 0.14) * 2)
      tx =
        (tx / circle) * slide -
        w.load *
          (mat.roll * (0.52 + 0.48 * clamp(v / 10)) +
            (mat.water + (ground === 0 ? 0.012 * water : 0)) * v * 0.056) *
          clamp(vx, -1, 1)
      ty = (ty / circle) * slide
      const long = tx * co - ty * si,
        lat = ty * co + tx * si
      fx += long
      fy += lat
      moment += lat * a - long * b
      w.spin = wrap(w.spin + w.omega * dt, Math.PI * 2)
    }
    const cornerLimit = (g * cornerGrip) / Math.max(1, v)
    const expected = clamp((u * Math.tan(this.steerAngle)) / c.wb, -cornerLimit, cornerLimit)
    if (t.esc && !input.hand && v > 3) {
      const error = this.yaw - expected + (this.side / Math.max(v, 6)) * -0.65
      const action = clamp(error * 1.4, -1, 1) * t.esc * m * aid * 1.65
      moment -= action
      fx -= Math.sign(u) * Math.abs(action) * 0.28
      if (Math.abs(action) > 500) this.active |= 4
    }
    moment -= this.yaw * m * (0.3 + 5 * clamp(1 - v / 5))
    this.ax = damp(this.ax, fx / m, 9, dt)
    this.ay = damp(this.ay, fy / m, 9, dt)
    body.applyImpulse({ x: (fx * sn + fy * cs) * dt, y: 0, z: (-fx * cs + fy * sn) * dt }, true)
    body.applyTorqueImpulse({ x: 0, y: -moment * dt, z: 0 }, true)
    if (v < 0.26 && this.gas < 0.02 && !(reverse ? input.brake : input.gas)) {
      body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      body.setAngvel({ x: 0, y: 0, z: 0 }, true)
      for (const w of this.wheels) w.omega = 0
    }
    this.world.step()
    const pos = body.translation(),
      rot = body.rotation(),
      heading = -2 * Math.atan2(rot.y, rot.w)
    const next = (this.point = road.locate(pos.x, pos.z, p.s, p))
    const [left, right] = road.bounds(next.s, next.path),
      rel = heading - next.h
    const margin = c.width * 0.5 * Math.abs(Math.cos(rel)) + c.len * 0.5 * Math.abs(Math.sin(rel))
    const edge = clamp(next.d, left + margin, right - margin)
    if (Math.abs(edge - next.d) > 0.0001) {
      const sign = Math.sign(next.d - edge)
      const boundary = (s: number) =>
        road.at(s, road.bounds(s, next.path)[sign > 0 ? 1 : 0], next.path)
      const before = boundary(next.s - 0.3),
        after = boundary(next.s + 0.3)
      const wall = Math.atan2(after.x - before.x, before.z - after.z)
      const nx = Math.cos(wall) * sign,
        nz = Math.sin(wall) * sign
      const vel = body.linvel(),
        vn = Math.max(0, vel.x * nx + vel.z * nz)
      pos.x += (edge - next.d) * Math.cos(next.h)
      pos.z += (edge - next.d) * Math.sin(next.h)
      next.d = edge
      body.setTranslation(pos, true)
      const loss = 1 - clamp(vn * 0.02, 0.003, 0.33)
      body.setLinvel(
        { x: (vel.x - vn * nx * 1.12) * loss, y: 0, z: (vel.z - vn * nz * 1.12) * loss },
        true,
      )
      body.setAngvel(
        { x: 0, y: Math.sin(heading - wall) * Math.cos(heading - wall) * 3, z: 0 },
        true,
      )
      if (this.wallTimer < 0 && vn > 2) {
        this.impact = vn
        this.wallTimer = 0.65
      }
    }
    const vel = body.linvel()
    this.speed = Math.hypot(vel.x, vel.z)
    this.forward = vel.x * Math.sin(heading) - vel.z * Math.cos(heading)
    this.side = vel.x * Math.cos(heading) + vel.z * Math.sin(heading)
    this.yaw = -body.angvel().y
    this.limitSpeed(this.speedLimit)
    const [fl, fr, rl, rr] = this.wheels.map((w) => w.compression)
    this.pose = {
      x: pos.x,
      z: pos.z,
      h: heading,
      y: next.y - (fl + fr + rl + rr) * 0.25 + t.height * 0.01 + this.adapt * 0.035,
      pitch: Math.atan(next.grade) * Math.cos(rel) + (rl + rr - fl - fr) / 2 / c.wb,
      roll: Math.atan(next.grade) * Math.sin(-rel) + (fl + rl - fr - rr) / 2 / track,
    }
    this.pose.y += this.jumpOffset
  }
}
