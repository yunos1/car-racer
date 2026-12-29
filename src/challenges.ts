import {
  angle,
  clamp,
  MODE_DRIFT,
  MODE_KNOCKOUT,
  MODE_CLOCK,
  MODE_ESCAPE,
  MODE_STUNT,
  MODE_ITEMS,
  MODE_DUEL,
  MODE_STORM,
  MODE_CARGO,
  stormInterval,
} from './data'
import { Duel, Endurance, stormNames } from './endurance'
import { Powerups } from './powerups'
import { prefs } from './save'
import { dt } from './motion'
import type { Race } from './race'
import type { Course } from './course'

// Space the gates by road distance. Every branch has at least one scoring line.
// A monotonically increasing index prevents scoring again after reversing.
export function checkpoints(road: Course) {
  const count = Math.round(road.length / 150)
  return Array.from({ length: count }, (_, i) => (road.length * (i + 0.5)) / count)
}

export class SkillChain {
  bank = 0
  pending = 0
  multiplier = 1
  best = 0
  last = -Infinity
  direction = 0
  angle = 0
  close(keep: boolean) {
    if (keep) {
      const points = Math.round(this.pending * this.multiplier)
      this.bank += points
      this.best = Math.max(this.best, points)
    }
    this.pending = 0
    this.multiplier = 1
    this.direction = 0
    this.last = -Infinity
  }
  add(points: number, now: number, combo: boolean) {
    if (combo && this.pending) this.multiplier = Math.min(5, this.multiplier + 0.5)
    this.pending += points
    this.last = now
  }
  update(r: Race, meters: number, hit: boolean) {
    const v = r.v
    this.angle = (Math.atan2(Math.abs(v.side), Math.max(0.01, v.forward)) * 180) / Math.PI
    if (hit || (this.angle > 65 && v.speed > 4)) {
      if (this.pending) r.say('连击中断 · 已入账分数保留')
      this.close(false)
      return
    }
    if (this.pending && r.time - this.last > 2.5) this.close(true)
    const sign = Math.sign(v.side)
    const slide = meters > 0 && !v.jumping && v.kph >= 25 && this.angle >= 7 && this.angle <= 55
    if (slide) {
      const combo = sign !== this.direction
      this.add(meters * this.angle * (0.22 + Math.min(40, v.speed) / 55), r.time, combo)
      this.direction = sign
    }
  }
  get score() {
    return this.bank + Math.round(this.pending * this.multiplier)
  }
}

export class Challenges {
  duel?: Duel
  endurance?: Endurance
  trapped = 0
  clear = 0
  powers?: Powerups
  stunts = 0
  private passedCars = new Set<number>()
  nextCut = 30
  eliminated: number[] = []
  remaining = 30
  gates: number[] = []
  passed = 0
  distance = 0
  chain = new SkillChain()
  private airborne = false
  private cleanJump = false
  private lastLanding = -Infinity
  private shortcutLap = -1
  private hits = 0
  constructor(private r: Race) {
    if (r.mode === MODE_DUEL) this.duel = new Duel(r)
    if (r.mode === MODE_STORM || r.mode === MODE_CARGO) this.endurance = new Endurance(r)
    if (r.mode === MODE_ITEMS) this.powers = new Powerups(r)
    if (r.mode === MODE_CLOCK) this.gates = checkpoints(r.road)
    if (r.mode === MODE_DRIFT || r.mode === MODE_STUNT) {
      r.v.drifting = true
      r.v.tune = { ...r.v.tune, esc: 0, tcs: 0 }
    }
  }
  get nextGate() {
    const n = this.gates.length
    return this.gates[this.passed % n] + Math.floor(this.passed / n) * this.r.road.length
  }
  get positionBonus() {
    return this.r.rivals.length > 0 && ![MODE_ESCAPE, MODE_STUNT].includes(this.r.mode)
  }
  get rewardFraction() {
    return [MODE_CLOCK, MODE_STORM].includes(this.r.mode)
      ? clamp(this.distance / this.r.road.length)
      : 1
  }
  get handlesFinish() {
    return [MODE_KNOCKOUT, MODE_CLOCK, MODE_STORM, MODE_DUEL].includes(this.r.mode)
  }
  get score() {
    if (this.r.mode === MODE_DRIFT || this.r.mode === MODE_STUNT) return this.chain.score
    if (this.r.mode === MODE_ITEMS) return 5 - this.r.place
    if (this.duel) return 2 - this.duel.opponent
    if (this.r.mode === MODE_CARGO) return Math.floor(this.endurance!.health * 10) / 10
    if (this.r.mode === MODE_ESCAPE) return this.clear >= 5 ? 1 : 0
    return Math.floor(this.distance)
  }
  reset() {
    this.chain.close(false)
    this.cleanJump = this.airborne = false
    this.endurance?.reset()
    if (this.r.mode === MODE_CLOCK) this.remaining = Math.max(0, this.remaining - 3)
  }
  private knockout() {
    const r = this.r
    if (r.time + 1e-8 < this.nextCut) return
    const last = r.rivals.reduce((a, b) => (a.s < b.s ? a : b))
    if (r.progress < last.s) {
      r.failure = '末位淘汰 · 第 ' + (r.rivals.length + 1) + ' 名'
      r.end = true
      return
    }
    if (r.rivals.length === 1) {
      r.end = true
      return
    }
    this.eliminated.push(last.car)
    r.rivals.splice(r.rivals.indexOf(last), 1)
    this.nextCut += 25
    r.say(r.rivals.length === 1 ? '决胜冲刺 · 剩余 25 秒' : '晋级 · 还剩 3 辆车')
  }
  private extend(landing: boolean, hit: boolean) {
    const r = this.r,
      v = r.v
    this.remaining = Math.max(0, this.remaining - dt - (hit ? 3 : 0))
    if (this.remaining < 1e-8) {
      r.end = true
      if (this.distance < this.gates[0]) r.failure = '时间耗尽 · 请先通过第一道门'
      return
    }
    const lap = Math.floor(this.distance / r.road.length)
    const factor = 0.8 ** lap
    let bonus = 0
    if (this.distance >= this.nextGate) {
      this.passed++
      bonus += v.depth > 0.1 || v.point.path === 'dive' ? 12 : v.point.path === 'ridge' ? 10 : 8
    }
    // Award the shortcut only at its exit, never on entry followed by reversing.
    if (
      v.point.path === 'cut' &&
      this.shortcutLap < lap &&
      r.progress >= this.distance &&
      v.point.s >= (r.road.section(v.point.s)?.j.end ?? Infinity) - 3
    ) {
      this.shortcutLap = lap
      bonus += 5
    }
    if (landing) bonus += 3
    if (bonus) {
      this.remaining += bonus * factor
      r.say('续时 +' + (bonus * factor).toFixed(1) + ' 秒', 1.2)
    }
  }
  get gap() {
    return this.r.progress - Math.max(...this.r.rivals.map((ai) => ai.s))
  }
  private escape() {
    const r = this.r
    const danger = r.rivals.some(
      (ai) =>
        !ai.pit.active &&
        !r.strategy.pit.active &&
        Math.abs(ai.s - r.progress) < 12 &&
        Math.abs(ai.d - r.v.point.d) < 7,
    )
    const boxed =
      danger &&
      r.time >= 4 &&
      (r.v.speed < 8 ||
        (r.v.speed < 16 &&
          r.rivals.some(
            (ai) => ai.s > r.progress && ai.s - r.progress < 10 && Math.abs(ai.d - r.v.point.d) < 4,
          ) &&
          r.rivals.some(
            (ai) => ai.s < r.progress && r.progress - ai.s < 10 && Math.abs(ai.d - r.v.point.d) < 4,
          )))
    this.trapped = clamp(this.trapped + dt * (boxed ? 22 : -12), 0, 100)
    this.clear = this.gap >= 90 ? this.clear + dt : 0
    if (this.trapped >= 100) {
      r.failure = '被追击车围堵 · 尝试利用分路或提前加速'
      r.end = true
    } else if (this.clear >= 5) r.end = true
  }
  private stunt(landing: boolean, meters: number) {
    const r = this.r
    let points = landing ? 450 : 0
    for (const ai of r.rivals) {
      if (ai.s > r.progress || this.passedCars.has(ai.car)) continue
      this.passedCars.add(ai.car)
      if (meters > 0 && r.v.kph > 40 && Math.abs(ai.d - r.v.point.d) < 4.5) points += 300
    }
    if (!points) return
    this.stunts++
    this.chain.add(points, r.time, true)
    r.say((landing ? '精准落地' : '贴身超车') + '　+' + points)
  }
  tick() {
    const r = this.r,
      v = r.v
    const meters = Math.max(0, r.progress - this.distance)
    this.distance += meters
    const hit = r.events.hits !== this.hits
    this.hits = r.events.hits
    if (!this.airborne && v.jumping) this.cleanJump = true
    if (hit) this.cleanJump = false
    const landing =
      this.airborne &&
      !v.jumping &&
      this.cleanJump &&
      meters > 0 &&
      v.lastJumpAirTime > 0.4 &&
      Math.abs(v.side) < 2.5 &&
      Math.abs(angle(v.pose.h - v.point.h)) < 0.3 &&
      r.progress > this.lastLanding + 20
    if (this.airborne && !v.jumping) this.lastLanding = Math.max(this.lastLanding, r.progress)
    this.airborne = v.jumping
    if (r.mode === MODE_KNOCKOUT) this.knockout()
    if (r.mode === MODE_CLOCK) this.extend(landing, hit)
    if (r.mode === MODE_ESCAPE) this.escape()
    this.powers?.tick()
    this.duel?.tick()
    this.endurance?.tick()
    if (r.mode === MODE_DRIFT || r.mode === MODE_STUNT) {
      this.chain.update(r, meters, hit)
      if (r.mode === MODE_STUNT && !hit) this.stunt(landing, meters)
      if (r.progress >= r.finish) this.chain.close(true)
    }
  }
  get alert() {
    const r = this.r
    return (
      (this.endurance && this.endurance.health < 20) ||
      (r.mode === MODE_ESCAPE && this.trapped > 60) ||
      (r.mode === MODE_KNOCKOUT && this.nextCut - r.time <= 5) ||
      (r.mode === MODE_CLOCK && this.remaining <= 5)
    )
  }
  get hint() {
    const r = this.r
    if (r.mode === MODE_KNOCKOUT)
      return (
        (r.place > r.rivals.length ? '末位危险' : r.rivals.length === 1 ? '决胜冲刺' : '保持领先') +
        '　·　' +
        Math.max(0, this.nextCut - r.time).toFixed(1) +
        ' 秒后淘汰'
      )
    if (r.mode === MODE_CLOCK)
      return (
        '下一道门 ' + Math.ceil(this.nextGate - r.progress) + ' m　·　已通过 ' + this.passed + ' 道'
      )
    if (this.duel)
      return (
        '第 ' +
        Math.min(3, this.duel.results.length + 1) +
        ' 局　' +
        this.duel.style +
        '　·　' +
        this.duel.player +
        ' : ' +
        this.duel.opponent
      )
    if (this.endurance) {
      const e = this.endurance
      if (r.mode === MODE_CARGO)
        return (
          '剩余 ' +
          Math.max(0, e.deadline - r.elapsed).toFixed(1) +
          ' 秒　·　' +
          (e.cargoShock > 0.2 ? '减速防震' : '货物平稳')
        )
      return (
        (e.stage ? stormNames[e.stage] : r.strategy.current) +
        '　·　车况 ' +
        Math.ceil(e.health) +
        '%' +
        (e.stage < 4 ? '　·　' + Math.ceil(stormInterval * (e.stage + 1) - r.time) + ' 秒后升级' : '')
      )
    }
    if (r.mode === MODE_ESCAPE)
      return (
        '围堵 ' +
        Math.floor(this.trapped) +
        '%　·　' +
        (this.clear
          ? '甩脱倒计时 ' + (5 - this.clear).toFixed(1) + ' 秒'
          : this.gap < 0
            ? '前车距你 ' + Math.ceil(-this.gap) + ' m'
            : '领先 ' + Math.floor(this.gap) + ' / 90 m')
      )
    if (this.powers) {
      const p = this.powers.player
      const state =
        p.jamUntil > r.time
          ? '干扰中'
          : p.turboUntil > r.time
            ? '加速中'
            : p.protected
              ? '护盾生效'
              : ''
      return (
        (p.item >= 0
          ? prefs.keys.item.replace('Key', '') + ' 使用 ' + p.label
          : p.next < 2
            ? '补给 ' + Math.ceil(p.next * r.road.length - r.progress) + ' m'
            : '最后冲刺') +
        '　' +
        state +
        '<br>左 护盾　·　中 干扰　·　右 氮气'
      )
    }
    if (r.mode === MODE_DRIFT || r.mode === MODE_STUNT) {
      const c = this.chain
      return (
        (c.pending
          ? '连击 ×' + c.multiplier.toFixed(1) + '　' + Math.round(c.pending) + ' 分'
          : r.mode === MODE_STUNT
            ? '飞跃 · 侧滑 · 贴身超车'
            : '时速 ≥ 25　侧滑 7°–55°') +
        '　·　' +
        Math.round(c.angle) +
        '°'
      )
    }
    return ''
  }
  get summary() {
    if (this.r.mode === MODE_CLOCK)
      return '通过 ' + this.passed + ' 道门 · 行驶 ' + this.r.time.toFixed(1) + ' 秒'
    if (this.duel)
      return (
        '战绩 ' +
        this.duel.player +
        ' : ' +
        this.duel.opponent +
        '　' +
        this.duel.results.map((x) => (x ? '胜' : '负')).join(' · ')
      )
    if (this.endurance)
      return this.r.mode === MODE_CARGO
        ? '交付时限 ' + this.endurance.deadline + ' 秒 · 用时 ' + this.r.elapsed.toFixed(1) + ' 秒'
        : stormNames[this.endurance.stage] + ' · 生存 ' + this.r.time.toFixed(1) + ' 秒'
    if (this.r.mode === MODE_ESCAPE)
      return this.clear >= 5 ? '已甩脱追击车' : '围堵值 ' + Math.floor(this.trapped) + '%'
    if (this.powers) return '使用道具 ' + this.powers.player.used + ' 次'
    if (this.r.mode === MODE_STUNT)
      return '稳落或贴身超车 ' + this.stunts + ' 次 · 最佳连击 ' + this.chain.best + ' 分'
    if (this.r.mode === MODE_DRIFT) return '最佳连击 ' + this.chain.best + ' 分'
    return '已淘汰 ' + (this.eliminated.length + (this.r.failure ? 0 : 1)) + ' 位对手'
  }
  get tier() {
    const r = this.r
    if (r.mode === MODE_KNOCKOUT) return 0
    if (r.mode === MODE_ESCAPE)
      return this.clear >= 5 ? 0 : r.pace.filter((t) => r.elapsed > t).length
    if (r.mode === MODE_ITEMS) return r.place - 1
    if (r.mode === MODE_CARGO) return [90, 70, 40].filter((x) => this.score < x).length
    if (this.duel) return this.duel.opponent
    const target = r.mode === MODE_STUNT ? 2000 : r.mode === MODE_DRIFT ? 2500 : r.road.length * 2
    return clamp([1, 0.65, 0.3].filter((x) => this.score < target * x).length, 0, 3)
  }
}
