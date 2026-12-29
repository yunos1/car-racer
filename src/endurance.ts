import { clamp, MODE_CARGO, MODE_STORM, stormInterval } from './data'
import type { Race } from './race'
import { dt } from './motion'
import type { Incident } from './events'

import { stormNames } from './weather'
export { stormNames }

export function stormPools(r: Race): Incident {
  const l = r.road.length
  return {
    id: 'pool',
    start: 0.4 * l,
    end: Infinity,
    phase: 'waiting',
    result: '',
    side: 1,
    since: 0,
    patches: [0.06, 0.3, 0.546, 0.881].map((f, i) => ({
      type: 'pool',
      s: f * l,
      d: i % 2 ? 2 : -2,
      half: 9,
      radius: 2.75,
    })),
  }
}

export class Endurance {
  health = 100
  stage = 0
  cargoShock = 0
  private airborne = false
  private hits = 0
  constructor(private r: Race) {}
  get deadline() {
    return Math.ceil(this.r.pace[0] * 1.8)
  }
  // Executed after the normal event director, before tyre forces are evaluated.
  weather() {
    if (this.r.mode !== MODE_STORM) return
    const { road, time } = this.r
    const level = Math.min(4, Math.floor(time / stormInterval))
    if (level !== this.stage) this.r.say('天气升级 · ' + stormNames[level])
    this.stage = level
    if (level >= 1) {
      road.rain = level !== 2
      road.stormIce = level === 2 ? 0.22 : level === 4 ? 0.13 : 0
      road.gust = Math.sin(time * 0.62) * [0, 18, 35, 69, 98][level]
    }
  }
  tick() {
    const r = this.r,
      v = r.v
    const hit = r.events.hits > this.hits
    this.hits = r.events.hits
    if (r.mode === MODE_STORM) {
      this.health = Math.max(0, this.health - dt * (0.25 + this.stage * 0.135) - (hit ? 12 : 0))
      if (this.health <= 0) {
        r.end = true
        if (r.rules.distance < 100) r.failure = '未达最低生存距离 100 m'
      }
    }
    if (r.mode !== MODE_CARGO) return
    const landing = this.airborne && !v.jumping
    this.airborne = v.jumping
    const gForce = Math.hypot(v.ax, v.ay) / 9.81
    const vibration = Math.max(...v.wheels.map((w) => Math.abs(w.vel)))
    const shock = r.strategy.pit.active
      ? 0
      : Math.max(0, gForce - 0.68) * 3.8 + Math.max(0, vibration - 0.22) * 3.5
    const impact = (landing ? 4 + Math.min(10, Math.abs(v.side) * 2) : 0) + (hit ? 15 : 0)
    this.cargoShock = clamp(this.cargoShock + (shock * 0.5 - this.cargoShock) * dt * 5)
    this.health = Math.max(0, this.health - shock * dt - impact)
    if (impact) r.say((landing ? '落地冲击' : '货物碰撞') + '　−' + impact.toFixed(1) + '%')
    if (this.health <= 0 || r.elapsed > this.deadline) {
      r.end = true
      r.failure = this.health <= 0 ? '货物受损严重 · 减速过弯并避开跳台' : '超过交付时限'
    }
  }
  reset() {
    this.airborne = false
    this.health = Math.max(0, this.health - 5)
  }
}

// Each heat ends as soon as either car crosses the line. Total race time,
// damage and nitro carry over, both vehicles get a fresh grid.
export class Duel {
  player = 0
  opponent = 0
  results: boolean[] = []
  constructor(private r: Race) {}
  get style() {
    return ['弯道型', '直线型', '全能型'][this.results.length % 3]
  }
  pace(curve: number) {
    const corner = curve > 0.35
    return [corner ? 1.05 : 0.84, corner ? 0.82 : 1.12, 0.97][this.results.length] ?? 1
  }
  tick() {
    const r = this.r,
      ai = r.rivals[0],
      l = r.road.length
    const line = (this.results.length + 1) * l
    if (r.progress < line && ai.s < line) return
    const won = r.progress >= ai.s
    this.results.push(won)
    if (won) this.player++
    else this.opponent++
    if (this.player === 2 || this.opponent === 2) {
      r.end = true
      if (!won) r.failure = '宿敌获胜 · 下次试试在出弯后使用氮气'
      return
    }
    r.progress = line
    r.v.reset(0, -2.4)
    Object.assign(ai, { s: line, d: 2.4, offset: 2.4, bias: 2.4, path: 'main', v: 0, hit: 0 })
    r.placeRival(ai)
    r.countdown = 2.65
    r.v.draft = 0
    r.v.nitro = false
    r.say(
      (won ? '本局获胜' : '本局落败') +
        '　' +
        this.player +
        ' : ' +
        this.opponent +
        '　下一局 · ' +
        this.style,
      3.5,
    )
  }
}
