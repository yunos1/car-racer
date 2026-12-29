import { clamp, clock, MODE_ACADEMY, MODE_FREE, MODE_KNOCKOUT, MODE_STORM, rng, wrap } from './data'
import { prefs } from './save'
import type { Patch } from './course'
import type { Race } from './race'
import type { Controls } from './input'
import { stormPools } from './endurance'
import { dt } from './motion'

export const names = {
  yellow: '临时黄旗',
  safety: '安全车',
  virtual: '虚拟安全车',
  rain: '突然降雨',
  pool: '局部积水',
  wind: '强烈侧风',
  debris: '赛道碎片',
  repair: '临时维修区',
  charge: '超级充能圈',
  bounty: '最快圈悬赏',
  double: '最后一圈双倍积分',
  sunset: '日落变化',
  outage: '隧道停电',
  shortcut: '临时开放捷径',
  sprint: '冲刺赛段',
  clean: '无碰撞挑战',
}
export type EventId = keyof typeof names
export type Incident = {
  id: EventId
  start: number
  end: number
  phase: 'waiting' | 'live' | 'done'
  since: number
  patches: Patch[]
  result: string
  side: number
}
const patchTypes = ['pool', 'debris', 'repair']
const controls = ['yellow', 'safety', 'virtual']
const lapEvents = ['charge', 'bounty', 'double']
const freeEvents = [
  'rain',
  'pool',
  'wind',
  'charge',
  'sunset',
  'outage',
  'shortcut',
  'debris',
  'repair',
]
const ids = Object.keys(names) as EventId[]

export function plan(r: Race, seed: number) {
  if (r.mode === MODE_ACADEMY) return []
  const random = rng(seed)
  const count = 1 + Math.floor(random() * 3)
  const list: Incident[] = []
  const { road, finish, laps } = r,
    length = road.length
  const pool = ids.filter((id) => {
    if (r.mode >= MODE_KNOCKOUT && !['charge', 'clean', 'shortcut', 'sunset'].includes(id))
      return false
    if (r.mode === MODE_FREE && !freeEvents.includes(id)) return false
    if (!r.rivals.length && (id === 'safety' || id === 'sprint')) return false
    if (laps === 1 && (id === 'bounty' || id === 'double')) return false
    if (id === 'rain' && road.weather === 5) return false
    if (id === 'sunset' && r.hour === 3) return false
    return true
  })
  // Place events by unwrapped race distance. Lap bonuses can coexist with
  // local instructions, but only one pace rule or road hazard can be live.
  while (list.length < count && pool.length) {
    const id = pool.splice(Math.floor(random() * pool.length), 1)[0]
    if (
      [controls, patchTypes, lapEvents].some(
        (group) => group.includes(id) && list.some((e) => group.includes(e.id)),
      )
    )
      continue
    const slot = list.length
    const lap = Math.floor(random() * laps)
    let start = finish * (0.09 + (0.74 * slot) / count + random() * 0.065)
    let end = Math.min(start + 0.146 * length, finish * 0.96)
    if (lapEvents.includes(id)) {
      start = (id === 'charge' ? lap : laps - 1) * length
      end = Math.min(finish, start + length)
    }
    if (id === 'outage') {
      const [a, b] = road.tunnel
      start = lap * length + a - 8
      end = lap * length + b + 5
    }
    if (id === 'shortcut') {
      const j = road.junctions.find((j) => j.type === 'cut')!
      start = lap * length + j.start - 96
      end = lap * length + j.end + 2
    }
    if (id === 'safety' || id === 'virtual') {
      start = (0.115 + random() * 0.14) * length
      end = Math.min(start + length * 0.33, finish)
    }
    if (id === 'sprint') {
      start = (0.26 + random() * 0.25) * length
      end = start + length * 0.145
    }
    if (id === 'sunset') end = Math.min(finish, start + 0.28 * length)
    if (id === 'yellow') end = start + 144
    const patches: Patch[] = []
    const side = random() > 0.5 ? 1 : -1
    if (id === 'repair' || id === 'pool' || id === 'debris') {
      // Find an above-water main road with room on both sides. Avoid a
      // junction nose so an obstacle never spans the only available lane.
      const options: number[] = []
      for (let s = 110; s < finish - 90; s += 8) {
        const seg = road.section(s)
        if (
          (seg && Math.abs(seg.distance) < 45) ||
          road.at(s).y < 2.5 ||
          wrap(s, length) < 90 ||
          wrap(s, length) > length - 70
        )
          continue
        options.push(s)
      }
      const center = options.reduce((a, b) =>
        Math.abs(b - start - 75) < Math.abs(a - start - 75) ? b : a,
      )
      start = center - 84
      end = center + 62
      const repair = id === 'repair'
      for (let i = 0; i < (repair ? 1 : 2); i++) {
        patches.push({
          type: id,
          s: wrap(center + (repair ? 0 : i * 44 - 22), length),
          d: (i ? -side : side) * (repair ? 3.65 : 1.85),
          half: repair ? 18 : id === 'pool' ? 10 : 3,
          radius: repair ? 2.5 : 2.85,
        })
      }
    }
    if (
      (id === 'sprint' && list.some((e) => controls.includes(e.id))) ||
      (controls.includes(id) && list.some((e) => e.id === 'sprint'))
    )
      continue
    list.push({ id, start, end, phase: 'waiting', since: 0, patches, side, result: '' })
  }
  return list.sort((a, b) => a.start - b.start)
}

export class Director {
  list: Incident[]
  bonus = 0
  double = false
  hits = 0
  cleanStart = 0
  lapTimes: number[] = []
  segmentIn: number[] = []
  segmentTimes: number[] = []
  previousS: number[] = []
  order: number[] = []
  constructor(
    public r: Race,
    seed: number,
  ) {
    this.list = plan(r, seed)
    if (r.mode === MODE_STORM) {
      this.list = [...this.list.slice(0, 2), stormPools(r)].sort((a, b) => a.start - b.start)
    }
  }
  active(id: EventId) {
    return this.list.find((e) => e.id === id && e.phase === 'live')
  }
  get safety() {
    return this.active('safety')
  }
  get capped() {
    return this.list.find((e) => e.phase === 'live' && controls.includes(e.id))
  }
  get next() {
    return this.list.find((e) => e.phase === 'waiting')
  }
  get sprintTarget() {
    return Math.min(...this.segmentTimes.slice(1).filter(Number.isFinite), Infinity)
  }
  remaining(e: Incident) {
    return Math.max(
      0,
      (e.id === 'shortcut' ? 13 : e.id === 'safety' ? 6 : 8) - (this.r.time - e.since),
    )
  }
  add(e: Incident, amount: number) {
    this.bonus += amount
    e.result = '+' + amount + ' XP'
    this.r.say(names[e.id] + '　' + e.result)
  }
  start(e: Incident) {
    const r = this.r
    e.phase = 'live'
    e.since = r.time
    if (e.id === 'clean') this.cleanStart = this.hits
    if (controls.includes(e.id)) {
      const s = [r.progress, ...r.rivals.map((x) => x.s)]
      this.order = s.map((_, i) => i).sort((i, j) => s[j] - s[i])
      if (e.id === 'safety') {
        // A rolling restart. Re-form the AI grid around the player's actual
        // position, preserving the order and never moving the player.
        for (const [i, x] of r.rivals.entries()) {
          x.s = r.progress + this.grid(i)
          x.v = Math.min(r.v.speed, 12.5)
        }
      }
    }
    if (e.patches.length) r.road.patches = [...e.patches]
    if (e.id === 'charge') r.nitro = Math.min(100, r.nitro + 20)
  }
  grid(i: number) {
    return (this.order.indexOf(0) - this.order.indexOf(i + 1)) * 9
  }
  finish(e: Incident) {
    const { r } = this
    e.phase = 'done'
    if (e.patches.length) r.road.patches = []
    if (e.id === 'repair' && !e.result) e.result = '未进站'
    if (e.id === 'clean') {
      if (this.hits === this.cleanStart) this.add(e, 45)
      else e.result = '发生接触'
    }
    if (e.id === 'rain') {
      r.road.rain = false
    }
    if (e.id === 'shortcut') r.road.cutOpen = false
    if (e.id === 'outage') r.road.blackout = false
    if (e.id === 'wind') r.road.gust = 0
    if (e.id === 'bounty') {
      const best = Math.min(...this.lapTimes.slice(0, -1))
      if (this.lapTimes.at(-1)! < best) this.add(e, 90)
      else e.result = '未刷新'
    }
    if (e.id === 'double') this.double = true
    if (e.id === 'safety' || e.id === 'virtual' || e.id === 'yellow') r.say('绿旗　恢复竞速')
  }
  hint(e: Incident) {
    const r = this.r,
      v = r.v
    const time = Math.ceil(this.remaining(e))
    const side = e.side > 0 ? '右' : '左'
    const distance = Math.max(0, Math.ceil(e.end - r.progress)) + ' m'
    switch (e.id) {
      case 'yellow':
        return '限速 60 · 禁止超车　' + distance
      case 'safety':
        return '跟车 45 km/h · ' + time + ' 秒后重启'
      case 'virtual':
        return '自动控速 54 km/h　' + time + ' s'
      case 'rain':
        return prefs.keys.service.replace('Key', '') + ' 轮胎策略 · 雨停后仍湿滑'
      case 'wind':
        return '向' + side + '吹 · 反向修正'
      case 'charge':
        return '本圈氮气恢复 ×2'
      case 'bounty':
        return this.lapTimes.length
          ? '目标 < ' + clock(Math.min(...this.lapTimes))
          : '刷新个人最快圈'
      case 'double':
        return '末圈完赛积分 ×2'
      case 'sprint':
        return (
          (r.time - e.since).toFixed(1) +
          ' s　' +
          (Number.isFinite(this.sprintTarget)
            ? '对手 ' + this.sprintTarget.toFixed(1) + ' s'
            : distance)
        )
      case 'clean':
        return this.hits === this.cleanStart ? '无碰撞 +45 XP　' + distance : '挑战失败'
      case 'pool':
        if (r.mode === MODE_STORM) {
          const next = r.road.patches
            .slice()
            .sort(
              (a, b) => wrap(a.s - v.point.s, r.road.length) - wrap(b.s - v.point.s, r.road.length),
            )[0]
          return next
            ? (next.d > 0 ? '靠左避让' : '靠右避让') +
                ' · ' +
                Math.ceil(wrap(next.s - v.point.s, r.road.length)) +
                ' m'
            : '积水路段'
        }
        return '局部积水 · 减速并保持直线'
      case 'debris': {
        const next = r.road.patches.find((p) => p.s + p.half >= v.point.s)
        return next ? (next.d > 0 ? '← 靠左' : '靠右 →') + '避让' : '已通过'
      }
      case 'repair':
        return e.result || side + '侧绿区 ≤ 65 km/h' + (r.mode === MODE_FREE ? '' : ' · +0.5 s')
      case 'outage':
        return '自动车灯已开启'
      case 'sunset':
        return '能见度降低　' + distance
      case 'shortcut':
        return v.point.path === 'cut'
          ? r.road.id === 1
            ? '黑冰窄道 · 建议 36 km/h'
            : '窄道减速'
          : r.road.cutOpen
            ? '入口开放 ' + time + ' s'
            : '入口已关闭'
    }
  }
  before(input: Controls): Controls {
    const r = this.r,
      { road, v } = r
    for (const e of this.list) {
      if (e.phase === 'waiting' && r.progress >= e.start) {
        // Do not teleport a stopped car onto the safety-car grid.
        if (
          controls.includes(e.id) &&
          (r.strategy.pit.active || r.rivals.some((ai) => ai.pit.active))
        )
          continue
        this.start(e)
      }
      if (e.phase === 'live' && (e.id === 'safety' || e.id === 'virtual') && !this.remaining(e))
        this.finish(e)
    }
    const cut = this.active('shortcut'),
      wind = this.active('wind')
    road.cutOpen = !!cut && this.remaining(cut) > 0
    road.blackout = !!this.active('outage')
    road.rain = !!this.active('rain')
    road.gust = wind ? wind.side * (66 + Math.sin(r.time * 2.8) * 23) : 0
    road.dusk = clamp(road.dusk + (this.active('sunset') ? dt * 0.29 : -dt * 0.2))
    v.speedLimit = this.limit(r.progress)
    v.limitSpeed(v.speedLimit)
    const virtual = this.active('virtual')
    if (virtual && !input.brake && !input.hand && v.gear !== 0) {
      return { ...input, gas: clamp((15.3 - v.forward) * 0.68) }
    }
    return input
  }
  limit(s: number) {
    if (this.safety) return 12.5
    if (this.active('virtual')) return 15
    const yellow = this.list.find((e) => e.id === 'yellow')
    if (
      yellow &&
      ((s >= yellow.start && s < yellow.end) || (yellow.phase === 'live' && s === this.r.progress))
    )
      return 60 / 3.6
    return Infinity
  }
  after(previous: number) {
    const r = this.r,
      { v, road } = r
    const sprint = this.list.find((e) => e.id === 'sprint')
    if (sprint) {
      const positions = [r.progress, ...r.rivals.map((ai) => ai.s)]
      for (const [i, s] of positions.entries()) {
        const before = this.previousS[i] ?? 0
        const crossing = (line: number) =>
          r.time - dt * clamp((s - line) / Math.max(0.0001, s - before))
        if (before < sprint.start && s >= sprint.start) this.segmentIn[i] ??= crossing(sprint.start)
        if (before < sprint.end && s >= sprint.end)
          this.segmentTimes[i] ??= crossing(sprint.end) - this.segmentIn[i]
      }
      this.previousS = positions
    }
    const n = this.lapTimes.length + 1
    if (r.progress >= road.length * n && previous < road.length * n) {
      this.lapTimes.push(r.elapsed - this.lapTimes.reduce((a, b) => a + b, 0))
    }
    for (const p of road.patches) {
      if (!road.contains(p, v.point.s, v.point.d)) continue
      if (p.type === 'repair' && v.kph <= 65) {
        const e = this.active('repair')!
        r.service()
        e.result = r.mode === MODE_FREE ? '已维修' : '已维修 · +0.5 s'
        road.patches = []
      }
      if (p.type === 'debris') {
        v.limitSpeed(v.speed * 0.61)
        r.contact(1, '撞上碎片')
        road.patches = road.patches.filter((q) => q !== p)
      }
    }
    for (const e of this.list) {
      if (e.phase !== 'live') continue
      if (e.id === 'shortcut' && v.point.path === 'cut') e.result = '已驶入'
      if (
        r.progress >= e.end ||
        (e.id === 'shortcut' && !this.remaining(e) && v.point.path !== 'cut')
      ) {
        if (e.id === 'shortcut' && !e.result) e.result = '未驶入'
        this.finish(e)
      }
    }
    if (sprint?.phase === 'done' && !sprint.result) {
      const best = this.sprintTarget
      if (this.segmentTimes[0] >= best) sprint.result = '对手更快'
      else if (
        r.end ||
        this.segmentTimes.filter(Number.isFinite).length === r.rivals.length + 1 ||
        r.progress >= r.finish
      )
        this.add(sprint, 75)
    }
  }
}
