import type { Race, Rival } from './race'
import { clamp } from './data'

export const supplies = [0.11, 0.34, 0.58, 0.83]
export const powerNames = ['护盾', '干扰器', '超级氮气']
export const powerColors = [0x5aecde, 0xcf8aff, 0xffb347]
export const laneOffset = 2.45
export class Pack {
  gate = 0
  item = -1
  protected = false
  jamUntil = 0
  turboUntil = 0
  readyAt = 0
  used = 0
  constructor(readonly slot: number) {}
  get next() {
    return Math.floor(this.gate / supplies.length) + supplies[this.gate % supplies.length]
  }
  get label() {
    return powerNames[this.item] ?? '空槽'
  }
  speed(time: number) {
    return this.jamUntil > time ? 0.5 : this.turboUntil > time ? 1.37 : 1
  }
  block() {
    if (!this.protected) return false
    this.protected = false
    return true
  }
}
export class Powerups {
  packs: Pack[]
  constructor(private r: Race) {
    this.packs = [new Pack(0), ...r.lineup.map((_, i) => new Pack(i + 1))]
  }
  get player() {
    return this.packs[0]
  }
  private driver(pack: Pack): Rival | undefined {
    return this.r.lineup[pack.slot - 1]
  }
  private position(pack: Pack) {
    return this.driver(pack)?.s ?? this.r.progress
  }
  use(pack = this.player) {
    const r = this.r
    if ((this.driver(pack)?.pit ?? r.strategy.pit).active) return
    if (pack.item < 0 || r.end || r.countdown > 0) return
    if (pack.item === 0) {
      pack.protected = true
      if (!pack.slot) r.say('护盾就绪 · 抵挡一次撞击损失或干扰')
    } else if (pack.item === 1) {
      const others = this.packs.filter((p) => p !== pack)
      const gap = (p: Pack) => Math.abs(this.position(pack) - this.position(p))
      const target = others.sort((a, b) => gap(a) - gap(b))[0]
      const blocked = target.block()
      if (!blocked) target.jamUntil = r.time + 2.8
      if (!pack.slot) r.say(blocked ? '击破对手护盾' : '干扰成功 · 最近对手减速')
      if (!target.slot) r.say(blocked ? '护盾拦截干扰' : '受到干扰 · 动力降低 2.8 秒')
    } else {
      pack.turboUntil = r.time + 3.5
      if (!pack.slot) {
        r.v.applyBoost(6)
        r.say('超级氮气 · 动力提升 3.5 秒')
      }
    }
    pack.item = -1
    pack.used++
  }
  tick() {
    const r = this.r
    for (const pack of this.packs) {
      const ai = this.driver(pack)
      const s = this.position(pack)
      if (pack.next < r.laps && s >= pack.next * r.road.length) {
        // Pick once on crossing, measured from the chosen road's centre.
        const path = ai?.path ?? r.v.point.path
        const offset = (ai?.d ?? r.v.point.d) - r.road.lane(s, path)
        if ((this.driver(pack)?.pit ?? r.strategy.pit).active) return
    if (pack.item < 0) {
          pack.item = clamp(Math.round(offset / laneOffset) + 1, 0, 2)
          pack.readyAt = r.time + 0.8 + pack.slot * 0.35
          if (!ai) r.say('拾取 ' + pack.label)
        } else if (!ai) r.say('道具槽已满')
        pack.gate++
      }
      if (ai && pack.item >= 0 && r.time >= pack.readyAt) this.use(pack)
    }
  }
}
