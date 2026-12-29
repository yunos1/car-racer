import * as T from 'three'
import { add, batch, box, canvasTex, cyl, lit, mat, sheet } from './art'
import type { Race } from './race'
import type { Incident } from './events'
import { cars, defaultTune, wrap } from './data'
import { supplies, powerColors, powerNames, laneOffset } from './powerups'
import { Model } from './model'

// Build the small set of physical markers once per race. Position messages
// and wheel contact tests both refer to the same patch dimensions.
export class Marshals {
  group = new T.Group()
  zones: { event: Incident; group: T.Group; index: number }[] = []
  pace?: Model
  beacon = lit(0xffad22)
  constructor(public race: Race) {
    const r = race.road,
      hazard = mat(0x2c3444),
      stripe = lit(0xff7527),
      yellow = lit(0xffcb24),
      green = lit(0x62ffad),
      blue = lit(0x72d9ff)
    const puddle = new T.MeshStandardMaterial({
      color: 0x298fcc,
      metalness: 0.5,
      roughness: 0.1,
      transparent: true,
      opacity: 0.88,
      side: T.DoubleSide,
    })
    const padGroup = new T.Group()
    this.group.add(padGroup)
    const boost = lit(0x45eaff),
      jump = lit(0xffa63d),
      padDark = mat(0x162436)
    for (const item of r.trackItems) {
      const p = r.at(item.s, item.d)
      const color = item.kind === 'boost' ? boost : jump
      const base = box(
        padGroup,
        padDark,
        p.x,
        p.y + 0.045,
        p.z,
        item.width,
        0.08,
        item.length,
        0.08,
      )
      base.rotation.set(Math.atan(p.grade), -p.h, 0, 'YXZ')
      for (let i = -2; i <= 2; i++) {
        const q = r.at(item.s + i * 1.05, item.d)
        const stripe = box(padGroup, color, q.x, q.y + 0.11, q.z, item.width * 0.86, 0.055, 0.28)
        stripe.rotation.set(Math.atan(q.grade), -q.h, 0, 'YXZ')
      }
      if (item.kind === 'boost') {
        for (const d of [-1, 1]) {
          const q = r.at(item.s, d * 1.8)
          const arrow = box(padGroup, color, q.x, q.y + 0.14, q.z, 0.14, 0.055, 2.1)
          arrow.rotation.set(Math.atan(q.grade), -q.h, 0, 'YXZ')
        }
      } else {
        const q = r.at(item.s - item.length * 0.36, item.d)
        const ramp = box(
          padGroup,
          color,
          q.x,
          q.y + 0.23,
          q.z,
          item.width * 0.78,
          0.36,
          item.length * 0.34,
        )
        ramp.rotation.set(Math.atan(q.grade) - 0.24, -q.h, 0, 'YXZ')
      }
    }
    if (race.rules.powers) {
      const colors = powerColors.map(lit)
      const signs = powerNames.map(
        (name, i) =>
          new T.MeshBasicMaterial({
            map: canvasTex(256, 96, (ctx) => {
              ctx.fillStyle = '#' + powerColors[i].toString(16)
              ctx.fillRect(0, 0, 256, 96)
              ctx.fillStyle = '#081a32'
              ctx.font = 'bold 46px sans-serif'
              ctx.textAlign = 'center'
              ctx.fillText(name, 128, 65)
            }),
          }),
      )
      for (const u of supplies) {
        const s = u * r.length,
          part = r.section(s)
        for (const path of ['main', ...(part?.inRoad ? [part.j.type] : [])] as const) {
          const center = r.lane(s, path)
          for (const [i, color] of colors.entries()) {
            const p = r.at(s, center + (i - 1) * laneOffset, path)
            box(padGroup, signs[i], p.x, p.y + 3.6, p.z, 2.34, 0.89, 0.1).rotation.y = -p.h
            box(padGroup, color, p.x, p.y + 0.07, p.z, 2.3, 0.08, 0.85).rotation.set(
              Math.atan(p.grade),
              -p.h,
              0,
              'YXZ',
            )
            add(padGroup, new T.OctahedronGeometry(0.47), color, p.x, p.y + 1.05, p.z)
          }
        }
      }
    }
    for (const s of race.rules.gates) {
      const part = r.section(s)
      for (const path of ['main', ...(part?.inRoad ? [part.j.type] : [])] as const) {
        const [a, b] = r.bounds(s, path)
        for (const d of [a + 0.18, b - 0.18]) {
          const p = r.at(s, d, path)
          cyl(padGroup, green, p.x, p.y + 2, p.z, 0.09, 0.14, 4, 7)
        }
        const p = r.at(s, (a + b) / 2, path)
        box(padGroup, green, p.x, p.y + 4, p.z, b - a, 0.15, 0.18).rotation.y = -p.h
        box(padGroup, green, p.x, p.y + 0.06, p.z, b - a, 0.05, 0.36).rotation.y = -p.h
      }
    }
    batch(padGroup)
    for (const event of race.events.list) {
      if (event.id === 'safety') {
        const car = cars[1]
        this.pace = new Model(car, { ...defaultTune(car), paint: 2, sticker: 2 }, 'traffic')
        this.group.add(this.pace.group)
        box(this.pace.body, hazard, 0, car.roof + 0.03, 0, 1.1, 0.09, 0.38)
        box(this.pace.body, this.beacon, 0, car.roof + 0.16, 0, 1.02, 0.18, 0.29)
      }
      if (event.id === 'sprint' || event.id === 'yellow') {
        const g = new T.Group(),
          m = event.id === 'yellow' ? yellow : blue
        this.zones.push({ event, group: g, index: -1 })
        this.group.add(g)
        for (const s of [event.start, event.end]) {
          const part = r.section(s)
          for (const path of ['main', ...(part?.inRoad ? [part.j.type] : [])] as const) {
            const [a, b] = r.bounds(s, path),
              color = s === event.end ? green : m
            for (const d of [a + 0.22, b - 0.22]) {
              const p = r.at(s, d, path)
              cyl(g, color, p.x, p.y + 2, p.z, 0.069, 0.12, 4, 7)
              const sign = box(g, color, p.x, p.y + 3.6, p.z, 1.22, 0.71, 0.04)
              sign.rotation.y = -p.h
            }
            sheet(
              g,
              color,
              [s, s + 0.33].map((u) =>
                [a, b].map((d) => {
                  const p = r.at(u, d, path)
                  return [p.x, p.y + 0.041, p.z]
                }),
              ),
            )
          }
        }
        batch(g)
      }
      event.patches.forEach((p, index) => {
        const g = new T.Group()
        this.group.add(g)
        this.zones.push({ event, group: g, index })
        if (p.type === 'debris') {
          for (let i = 0; i < 13; i++) {
            const pos = r.at(p.s + Math.sin(i * 7) * 2.5, p.d + Math.cos(i * 21) * 2.2)
            const piece = add(
              g,
              new T.DodecahedronGeometry(0.45),
              i % 3 ? hazard : stripe,
              pos.x,
              pos.y + 0.21,
              pos.z,
            )
            piece.scale.set(1.57, 0.6, 1)
            piece.rotation.y = i * 1.35
          }
          for (const side of [-1, 1]) {
            const pos = r.at(p.s - 2.8, p.d + side * p.radius * 0.91)
            cyl(g, stripe, pos.x, pos.y + 0.52, pos.z, 0.09, 0.36, 1.04, 7)
            cyl(g, yellow, pos.x, pos.y + 0.52, pos.z, 0.21, 0.29, 0.26, 7)
          }
        } else {
          const pit = p.type === 'repair',
            rows = []
          for (let i = 0; i <= 24; i++) {
            const s = p.s + p.half * (i / 12 - 1)
            const radius = pit
              ? p.radius
              : p.radius *
                (0.81 + 0.18 * Math.sin(i * 0.51) ** 2) *
                Math.min(1, 0.33 + Math.min(i, 24 - i) * 0.34)
            rows.push(
              [-1, 1].map((side) => {
                const u = r.at(s, p.d + radius * side)
                if (pit && i % 4 === 0) cyl(g, green, u.x, u.y + 0.35, u.z, 0.055, 0.11, 0.74, 6)
                return [u.x, u.y + 0.044, u.z]
              }),
            )
          }
          sheet(g, pit ? mat(0x158254) : puddle, rows)
          if (pit) {
            const u = r.at(p.s - p.half, p.d)
            const map = canvasTex(512, 128, (c) => {
              c.fillStyle = '#0b453a'
              c.fillRect(0, 0, 512, 128)
              c.fillStyle = '#9fffd4'
              c.font = 'bold 77px sans-serif'
              c.fillText('＋ 维修 65', 42, 92)
            })
            add(
              g,
              new T.BoxGeometry(5, 1.25, 0.16),
              new T.MeshBasicMaterial({ map }),
              u.x,
              u.y + 4.25,
              u.z,
            ).rotation.y = -u.h
          }
        }
        batch(g)
      })
    }
  }
  update() {
    const r = this.race
    for (const { event: e, group: g, index } of this.zones) {
      g.visible =
        (e.phase === 'live' && (index < 0 || r.road.patches.includes(e.patches[index]))) ||
        (e.phase === 'waiting' && e.start - r.progress < 90)
    }
    if (!this.pace) return
    this.pace.group.visible = !!r.events.safety
    if (!this.pace.group.visible) return
    const s = r.targetProgress + 14
    const p = r.road.line(
      wrap(Math.max(s, ...r.rivals.map((a) => a.s + 14)), r.road.length),
      r.v.point.path,
    )
    this.pace.place({ ...p, pitch: Math.atan(p.grade), roll: 0 })
    this.beacon.color.set(Math.sin(r.time * 10) > 0 ? 0xffb012 : 0xffef9a)
    this.pace.wheels.forEach((_, j) => this.pace!.spinWheel(j, s / 0.346))
  }
}
