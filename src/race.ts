import { RaceStrategy } from './strategy'
import { Tires, PitStop } from './tires'
import { setup, scoreStage } from './league'
import { Challenges } from './challenges'
import { save, tune, prefs, submit, loadGhost, storeGhost, eventSeed, commit, normalizeTune } from './save'
import {
  cars,
  wrap,
  angle,
  clamp,
  lerp,
  MODE_KNOCKOUT,
  MODE_CLOCK,
  MODE_ITEMS,
  MODE_ESCAPE,
  MODE_STUNT,
  MODE_DUEL,
  MODE_ACADEMY,
  MODE_FREE,
  MODE_KING,
} from './data'
import { Course, surfaces } from './course'
import { Vehicle, dt, empty, interpolate, type Pose } from './vehicle'
import {
  conditionsKey, eventVersion, freshSeed, rankedKey, schedule, type Change, type Recording,
} from './schedule'
import { Director } from './events'
import { apron, type Path } from './routes'
import { AchievementTracker, type AchievementDefinition } from './achievements'
import type { Controls } from './input'
import { lookouts, routeDistance, thresholds } from './competition'
export { lookouts, gates, targetPace, routeDistance, thresholds } from './competition'
export const rivals = [1, 3, 4]
export type Rival = {
  car: number
  tires: Tires
  pit: PitStop
  s: number
  d: number
  v: number
  pose: Pose
  path: Path
  bias: number
  offset: number
  hit: number
}
export function poseAt(track: Course, s: number, d: number): Pose {
  const p = track.at(s, d)
  return { ...p, pitch: Math.atan(p.grade), roll: 0 }
}
export function ghostFrame(frames: number[][], elapsed: number): Pose | undefined {
  const i = Math.floor(elapsed * 10)
  if (!frames[i + 1]) return
  const decode = (a: number[]) => ({
    x: a[0] / 100,
    y: a[1] / 100,
    z: a[2] / 100,
    h: a[3] / 1000,
    pitch: a[4] / 1000,
    roll: a[5] / 1000,
  })
  return interpolate(decode(frames[i]), decode(frames[i + 1]), elapsed * 10 - i)
}
export class Race {
  mode: number
  road: Course
  v: Vehicle
  private stageHour: number
  get hour() {
    return this.mode === MODE_FREE ? save.hour : this.stageHour
  }
  startWeather: number
  stageResult?: ReturnType<typeof scoreStage>
  time = 0
  progress = 0
  countdown = 2.65
  end = false
  penalty = 0
  sectors: number[] = []
  finish: number
  readonly seed: number
  readonly key: string
  record: number[][] = []
  ghostRun?: Recording
  private weatherLog: Change[] = []
  private tireLog: Change[] = []
  ghostData: number[][] = []
  rivals: Rival[] = []
  lineup: Rival[] = []
  strategy: RaceStrategy
  rules: Challenges
  target = -1
  energy = 100
  flow = 0
  boost = 0
  message = ''
  displayUntil = 0
  medal = ''
  xp = 0
  newBest = false
  failure = ''
  peak = 0
  lesson = 0
  start = 0
  visits = new Set<number>()
  transition = 0
  settled = false
  achievements: AchievementTracker
  earnedAchievements: AchievementDefinition[] = []
  achievementXP = 0
  private itemLaps = new Map<number, number>()
  lastHit = 0
  previous = empty
  events: Director
  nitro = 65
  nitroUses = 0
  damage = 0
  shield = false
  constructor(
    lesson = 0,
    seed?: number,
    public readonly stage?: number,
  ) {
    const config = stage === undefined ? save : setup(stage)
    this.mode = config.mode
    if (stage !== undefined) {
      const seeds = (save.season!.seeds ??= [])
      this.seed = seeds[stage] = (seed ?? seeds[stage] ?? freshSeed()) >>> 0
    } else {
      this.seed = (seed ?? (this.mode === MODE_FREE || this.mode === MODE_ACADEMY
        ? freshSeed() : eventSeed())) >>> 0
      if (this.mode !== MODE_ACADEMY) save.seeds[conditionsKey(config)] = this.seed
    }
    this.key = rankedKey(config, this.seed)
    this.stageHour = config.hour
    this.startWeather = config.weather
    this.road = new Course(config.map, config.reverse, config.weather, this.mode !== MODE_ACADEMY)
    this.v = new Vehicle(
      this.road,
      cars[save.car],
      stage === undefined ? tune() : normalizeTune(tune(save.car, config.map)),
    )
    this.finish = routeDistance(this.road.length, this.mode)
    this.v.sensitivity = prefs.sensitivity * 0.01
    this.v.manual = prefs.manual
    this.v.level = config.level
    if (
      [2, 3, MODE_KING, MODE_KNOCKOUT, MODE_ESCAPE, MODE_STUNT, MODE_ITEMS, MODE_DUEL].includes(
        this.mode,
      )
    ) {
      if (this.mode === MODE_DUEL) this.v.reset(0, -2.4)
      this.rivals = (this.mode === MODE_DUEL ? [save.car === 3 ? 1 : 3] : rivals).map((car, i) => {
        const s =
            this.mode === MODE_DUEL
              ? 0
              : this.mode === MODE_ESCAPE
                ? -21 - i * 12
                : this.mode === MODE_KNOCKOUT
                  ? 5 + i * 6
                  : 12 + i * 12,
          d = this.mode === MODE_DUEL ? 2.4 : (i % 2 ? 1 : -1) * 2.45
        return {
          car,
          tires: new Tires(),
          pit: new PitStop(),
          s,
          d,
          path: 'main',
          bias: d,
          v: 0,
          pose: poseAt(this.road, s, d),
          offset: d,
          hit: 0,
        }
      })
    }
    this.lineup = [...this.rivals]
    this.rules = new Challenges(this)
    this.events = new Director(this, this.seed)
    this.strategy = new RaceStrategy(
      this,
      stage === undefined ? save.compound : save.leagueCompound,
    )
    if (this.mode === 0) {
      this.weatherLog.push({ time: 0, distance: 0, id: this.startWeather })
      this.tireLog.push({ time: 0, distance: 0, id: this.v.tires.compound })
      const replay = prefs.ghost ? loadGhost(this.key) : undefined
      if (replay && JSON.stringify(replay.events) === JSON.stringify(schedule(this.events.list))) {
        this.ghostRun = replay
        this.ghostData = replay.frames
      }
    }
    this.achievements = new AchievementTracker(this)
    if (this.mode === MODE_KING) this.target = this.leaderIndex
    if (this.mode === MODE_FREE) this.countdown = 0
    if (this.mode === MODE_ACADEMY) {
      this.lesson = lesson
      this.start = [0, 90, this.road.length * 0.31 - 65][lesson]
      this.finish = [123, 197, 151][lesson]
      this.v.reset(this.start)
      this.countdown = 1.8
    }
  }
  get elapsed() {
    return this.time + this.penalty
  }
  get ghostPose() {
    return ghostFrame(this.ghostData, this.time)
  }
  get pace() {
    return thresholds(this.finish, this.road.id, this.v.level)
  }
  get laps() {
    return Math.ceil(routeDistance(1, this.mode))
  }
  get lap() {
    return clamp(1 + Math.floor(this.progress / this.road.length), 1, this.laps)
  }
  get place() {
    return 1 + this.rivals.filter((x) => x.s > this.progress).length
  }
  get leaderIndex() {
    let index = -1,
      lead = this.progress
    for (const [i, rival] of this.rivals.entries()) {
      if (rival.s > lead) {
        lead = rival.s
        index = i
      }
    }
    return index
  }
  get targetName() {
    return this.target < 0 ? this.v.car.name : cars[this.rivals[this.target].car].name
  }
  get targetProgress() {
    return this.target < 0 ? this.progress : this.rivals[this.target].s
  }
  get targetGap() {
    return Math.max(0, this.targetProgress - this.progress)
  }
  get isTarget() {
    return this.mode === MODE_KING && this.target < 0
  }
  get notice() {
    return this.time < this.displayUntil ? this.message : ''
  }
  say(text: string, duration = 2.3) {
    this.message = text
    this.displayUntil = this.time + duration
  }
  activate() {
    if (prefs.rhythm && this.flow >= 99.99 && !this.boost) {
      this.flow = 0
      this.boost = 8
      this.say('行云节奏 · 悬挂自适应')
    }
  }
  reset() {
    if (this.strategy.pit.active) return
    const s = this.v.point.s
    this.rules.reset()
    this.v.reset(s, this.road.lane(s, this.v.point.path))
    if (this.mode !== MODE_FREE) {
      if (this.mode !== MODE_CLOCK) this.penalty += 3
      this.say(
        this.mode === MODE_CLOCK
          ? '回到赛道　−3 秒'
          : '回到赛道　+3 秒' + (this.rules.endurance ? '　−5%' : ''),
      )
    }
    this.flow = 0
  }
  contact(cost: number, reason: string) {
    if (this.rules.powers?.player.block()) return this.say('护盾抵挡撞击损失')
    this.events.hits++
    if (this.shield) {
      this.shield = false
      this.say('维修保障 · 免除一次碰撞损失')
      return
    }
    this.damage = clamp(this.damage + cost * 0.035, 0, 0.18)
    if (this.mode === MODE_CLOCK) return this.say(reason + '　−3 秒')
    if (this.mode !== MODE_FREE) this.penalty += cost
    this.say(reason + (this.mode === MODE_FREE ? '' : '　+' + cost + ' 秒'))
  }
  service() {
    this.damage = 0
    this.shield = true
    if (this.mode !== MODE_FREE) this.penalty += 0.5
    this.energy = Math.min(100, this.energy + 12)
    this.nitro = 100
    this.say('修复动力 · 补满氮气 · 一次防护')
  }
  get direction() {
    const r = this.road,
      s = this.v.point.s,
      path = this.v.point.path,
      turn = angle(r.line(s + 60, path).h - r.line(s + 12, path).h)
    const pace = Math.sqrt(
      (this.v.lateralGrip(s + 45, r.lane(s + 45, path)) * 9.81 * 43) /
        Math.max(0.05, Math.abs(turn)),
    )
    return {
      turn,
      label:
        Math.abs(turn) < 0.16
          ? '直行'
          : (turn > 0 ? '右' : '左') +
            (Math.abs(turn) > 0.85 ? '急弯' : Math.abs(turn) > 0.45 ? '中弯' : '缓弯'),
      pace,
      grade: Math.round(r.line(s + 40, path).grade * 100),
    }
  }
  traffic() {
    const { v, road: r } = this
    const escape = this.mode === MODE_ESCAPE
    const king = this.mode === MODE_KING,
      leader = king ? this.leaderIndex : -1,
      targetS = leader < 0 ? this.progress : this.rivals[leader].s,
      targetD = leader < 0 ? v.point.d : this.rivals[leader].d
    // An AI pair can reach a yellow sector before the player or clear it
    // later. Preserve their own entry order there as well.
    const yellow = this.events.list.find((e) => e.id === 'yellow')
    const passing = yellow && !this.events.capped ? [...this.rivals].sort((a, b) => b.s - a.s) : []
    v.draft = 0
    for (const [i, ai] of this.rivals.entries()) {
      if (ai.pit.tick(dt, ai.tires)) continue
      const previous = ai.s,
        speed = ai.v
      const gap = targetS - ai.s,
        pursuit = escape
          ? clamp(gap * 0.06, -4, 4)
          : king && i !== leader
            ? clamp(2.5 + gap * 0.12, 0, 9)
            : 0
      const part = r.section(ai.s)
      const limit = this.events.limit(ai.s)
      if (!part) ai.path = 'main'
      else if (!part.inRoad && wrap(ai.s, r.length) < part.j.start) {
        const route = part.j.type
        if (escape && i < 2 && v.point.path === route && (route !== 'cut' || r.cutOpen))
          ai.path = route
        else if (route === 'cut') ai.path = r.cutOpen && i === 2 ? route : 'main'
        else
          ai.path =
            (i + Math.floor(ai.s / r.length)) % 3 === (route === 'dive' ? 0 : 1) ? route : 'main'
      }
      if (this.events.safety) ai.path = v.point.path
      let lane = escape
        ? clamp(v.point.d + (i - 1) * 2.4, -5, 5)
        : king && i !== leader
          ? clamp(
              targetD + (i % 2 ? 1 : -1) * Math.min(1.5, Math.max(0.45, gap * 0.04)),
              -r.width * 0.7,
              r.width * 0.7,
            )
          : ai.offset
      if (part && (ai.path !== 'main' || part.distance < apron))
        lane = ai.path === 'main' ? -part.j.side * 1.6 : 0
      const hazard = r.patches.find(
        (p) =>
          p.type !== 'repair' &&
          p.s - wrap(ai.s, r.length) > -p.half &&
          p.s - wrap(ai.s, r.length) < 32,
      )
      if (hazard && ai.path === 'main') lane = -Math.sign(hazard.d) * 3
      ai.bias = lerp(ai.bias, lane, dt * 2.1)
      const line = r.line(ai.s, ai.path)
      const delta = Math.abs(angle(r.line(ai.s + 39, ai.path).h - line.h))
      const surface = r.substrate(ai.s, ai.d)
      const water = r.moisture(ai.s, ai.d, surface)
      const grip = ai.tires.grip(water, speed, surface)
      const cap = Math.sqrt((surfaces[surface].lat * grip * 9.8 * 36) / Math.max(0.27, delta))
      const scale =
        this.mode === MODE_KNOCKOUT
          ? 0.85 + this.lineup.indexOf(ai) * 0.015
          : escape
            ? 0.84
            : this.mode === MODE_STUNT
              ? 0.8
              : this.mode === MODE_DUEL
                ? this.rules.duel!.pace(delta)
                : (this.rules.powers?.packs[i + 1].speed(this.time) ?? 1)
      const goal =
        scale *
        Math.min(24 + i * 1.9 + pursuit, cap) *
        [0.72, 0.88, 1.02][this.v.level] *
        (surface === 12 ? 0.72 : 1) *
        (1 - r.fog * 0.1) *
        grip ** 0.39 *
        (1 - clamp(line.grade, -0.2, 0.2))
      ai.v += clamp(
        (this.events.active('virtual') ? 15 : goal) - ai.v,
        -7 * dt * grip,
        dt * (4.4 + i * 0.5) * grip,
      )
      ai.v = Math.min(limit, ai.v)
      ai.hit -= dt
      ai.s += (ai.v * dt) / Math.max(0.38, line.scale)
      if (escape) {
        const limit = Math.max(
          ai.s - (ai.v * dt) / Math.max(0.38, line.scale),
          this.progress + [6, -5, 11][i],
        )
        if (ai.s > limit) {
          ai.s = limit
          ai.v = Math.min(ai.v, Math.max(0, v.forward))
        }
      }
      if (this.events.safety) {
        ai.s = this.progress + this.events.grid(i)
        ai.v = v.speed
      }
      const travel = Math.min(ai.v * dt, Math.max(0, ai.s - previous) * line.scale)
      const stress = 1 + 0.38 * delta + 0.66 * clamp((speed - ai.v) / (dt * 7))
      ai.tires.scrub(travel, water, surface, stress)
      if (r.wet && travel) {
        const half = (cars[ai.car].width - 0.29) / 2
        for (const side of [-half, half]) r.moisture(previous, ai.d + side, surface, 2 * travel)
      }
      this.placeRival(ai)
      this.strategy.checkpoint(previous, ai)
      const pit = this.strategy.pit
      if (this.events.capped || pit.active || pit.released || ai.pit.active || ai.pit.released)
        continue
      const ds = wrap(ai.s - this.progress + r.length * 0.5, r.length) - r.length * 0.5
      const dd = ai.d - v.point.d
      if (ds > 4.4 && ds < 24 && Math.abs(dd) < 2.4) v.draft = Math.max(v.draft, (24 - ds) / 19)
      const len = (v.car.len + cars[ai.car].len) * 0.5
      const width = (v.car.width + cars[ai.car].width) * 0.5
      if (Math.abs(ds) < len && Math.abs(dd) < width && ai.hit <= 0) {
        const speed = Math.abs(ai.v - v.forward)
        if (this.rules.powers?.packs[i + 1].block()) {
          ai.hit = 0.4
          continue
        }
        const side = dd > 0 ? 1 : -1
        if (width - Math.abs(dd) < len - Math.abs(ds)) {
          ai.offset = clamp(ai.bias + side * 1.6, -5, 5)
          ai.bias += side * (width - Math.abs(dd) + 0.1)
        } else {
          ai.s += Math.sign(ds || 1) * (len - Math.abs(ds) + 0.1)
          ai.v = clamp((v.forward + ai.v) * 0.52, 0, 40)
        }
        this.placeRival(ai)
        ai.hit = 0.15
        const vel = v.body.linvel(),
          f = clamp(1 - speed * 0.013, 0.65, 0.96)
        v.body.setLinvel(
          {
            x: vel.x * f - Math.cos(v.pose.h) * side * 0.72,
            y: 0,
            z: vel.z * f - Math.sin(v.pose.h) * side * 0.72,
          },
          true,
        )
        v.body.setAngvel({ x: 0, y: side * 0.24, z: 0 }, true)
        v.wheels[dd > 0 ? 1 : 0].vel = -0.31
        if (speed > 3 && this.time > this.lastHit) {
          this.contact(1.5, '车辆接触')
          this.lastHit = this.time + 2
        }
      }
    }
    if (this.events.capped) this.holdOrder()
    else if (yellow)
      for (let i = 1; i < passing.length; i++) {
        const rear = passing[i],
          front = passing[i - 1]
        if (rear.s >= yellow.start && front.s < yellow.end && rear.s > front.s) {
          rear.s = front.s - 0.1
          rear.v = Math.min(rear.v, front.v)
          this.placeRival(rear)
        }
      }
    if (king) this.updateTarget()
  }
  placeRival(ai: Rival) {
    const r = this.road
    const [lo, hi] = r.bounds(ai.s, ai.path)
    const center = r.lane(ai.s, ai.path)
    ai.d = clamp(center + ai.bias, lo + 1.2, hi - 1.2)
    const p = r.line(ai.s, ai.path, ai.d - center)
    ai.pose = { ...p, pitch: Math.atan(p.grade), roll: 0 }
  }
  holdOrder() {
    let ahead = Infinity
    let frontD = Infinity
    for (const i of this.events.order) {
      const d = i === 0 ? this.v.point.d : this.rivals[i - 1].d
      ahead -= Math.abs(d - frontD) < 2.1 ? 5.2 : 0.15
      frontD = d
      if (i === 0) {
        if (this.progress > ahead) {
          const v = this.v
          const [lo, hi] = this.road.bounds(ahead, v.point.path)
          const p = this.road.at(ahead, clamp(v.point.d, lo + 1.1, hi - 1.1), v.point.path)
          v.point = p
          v.prev = v.pose = { ...v.pose, x: p.x, y: p.y, z: p.z }
          v.body.setTranslation({ x: p.x, y: 0, z: p.z }, true)
          v.limitSpeed(Math.min(12.5, v.speed))
          this.progress = ahead
        }
        ahead = this.progress
      } else {
        const ai = this.rivals[i - 1]
        if (ai.s > ahead) {
          ai.s = ahead
          this.placeRival(ai)
        }
        ahead = ai.s
      }
    }
  }
  updateTarget() {
    const next = this.leaderIndex
    if (next === this.target) return
    this.target = next
    if (this.time > 0.2) this.say('王者目标转移　' + this.targetName)
  }
  consume() {
    const { v } = this
    const regen = v.electric ? clamp(v.brake * 0.86 + (1 - v.gas) * 0.35) * clamp(v.speed / 19) : 0
    const use =
      0.39 +
      v.speed * 0.014 +
      v.gas ** 2 * 1.03 +
      Math.max(0, v.ax) * 0.035 -
      v.draft * 0.32 -
      regen * 0.66
    this.energy = clamp(this.energy - (use * dt * 100) / ((this.finish / 15) * 0.84), 0, 100)
    v.power = this.energy > 0 ? 1 - this.damage : 0
    if (this.energy <= 0 && v.speed < 1) {
      this.failure = '能源耗尽'
      this.end = true
    }
  }
  rhythm(input: Controls) {
    const v = this.v
    if (!prefs.rhythm) {
      v.adapt = 0
      this.boost = 0
      return
    }
    if (this.boost > 0) {
      this.boost = Math.max(0, this.boost - dt)
      const mat = surfaces[this.road.ground(v.point.s + 6, v.point.d)]
      v.adapt = lerp(v.adapt, clamp(mat.bump * 30 + mat.sink * 7 + 0.09), dt * 6)
    } else {
      v.adapt = lerp(v.adapt, 0, dt * 4)
      const diff =
        Math.abs(input.steer - this.previous.steer) +
        Math.abs(input.gas - this.previous.gas) +
        Math.abs(input.brake - this.previous.brake)
      const clean =
        Math.abs(v.side) < 2.8 &&
        !input.hand &&
        Math.abs(v.point.d - this.road.lane(v.point.s, v.point.path)) < this.road.width * 0.81
      this.flow = clamp(
        this.flow +
          (v.speed > 7 && clean ? dt * (4.9 + Math.abs(v.ay) * 0.47) : v.speed > 2 ? -dt * 3 : 0) -
          diff * 0.49 -
          (v.impact ? 23 : 0),
        0,
        100,
      )
    }
    this.previous = input
  }
  trackItems(previous: number) {
    const r = this.road
    const fromLap = Math.floor(previous / r.length)
    const toLap = Math.floor(this.progress / r.length)
    for (const item of r.trackItems) {
      for (let lap = fromLap; lap <= toLap; lap++) {
        const target = lap * r.length + item.s
        if (target <= previous || target > this.progress) continue
        if ((this.itemLaps.get(item.s) ?? -1) >= lap) continue
        this.itemLaps.set(item.s, lap)
        if (Math.abs(this.v.point.d - item.d) > item.width * 0.5) continue
        if (item.kind === 'boost') {
          this.v.applyBoost(item.power)
          this.say('加速带　速度提升')
        } else if (this.v.triggerJump(7.2)) {
          this.say('弹跳台　起飞')
        }
        this.achievements.recordItem(this.v.lastJumpAirTime)
      }
    }
  }
  academy() {
    const { v, progress: d } = this
    this.peak = Math.max(this.peak, v.kph)
    if (this.lesson === 0) {
      if (d >= 85 && d <= 123 && v.speed < 0.25 && this.peak >= 55) this.end = true
      if (d > 123) {
        this.failure = '驶出停车区，尝试在 60 米处开始制动'
        this.end = true
      }
    } else if (this.lesson === 1) {
      if (Math.abs(v.point.d) > this.road.width || v.impact)
        this.failure = '越出路面，请提前收油并轻打方向'
      if (d >= this.finish || this.failure) this.end = true
    } else if (d >= this.finish) {
      if (v.kph < 30 || Math.abs(v.side) > 3 || Math.abs(v.point.d) > this.road.width)
        this.failure = '请平稳通过浅水并保持出水速度'
      this.end = true
    }
  }
  tick(input: Controls) {
    if (this.end) return
    const { v, road: r } = this,
      s = v.point.s
    if (this.countdown > 0) {
      this.countdown -= dt
      return
    }
    this.time += dt
    const previous = this.progress
    input = this.events.before(input)
    this.strategy.weather()
    this.rules.endurance?.weather()
    r.update(dt)
    v.power =
      this.energy > 0 ? (1 - this.damage) * (this.rules.powers?.player.speed(this.time) ?? 1) : 0
    const pit = this.strategy.pit
    const stopped = pit.tick(dt, v.tires)
    if (stopped) {
      v.nitro = false
      v.prev = v.pose
      v.impact = 0
      if (!pit.active) this.say('换上' + v.tires.spec.name + ' · 恢复竞速')
    } else if (this.mode !== MODE_ACADEMY) {
      v.nitro =
        !!input.nitro &&
        input.gas > 0.25 &&
        v.forward > 2 &&
        this.nitro > 0 &&
        !this.events.capped &&
        v.gear > 0
      const recovery = (this.events.active('charge') ? 2 : 1) * 3.2 * clamp(v.speed / 9)
      this.nitro = clamp(this.nitro + dt * (v.nitro ? -21 : input.nitro ? 0 : recovery), 0, 100)
    }
    if (!stopped) {
      this.rhythm(input)
      v.step(input)
      this.progress += wrap(v.point.s - s + r.length / 2, r.length) - r.length / 2
      this.trackItems(previous)
    }
    if (v.impact > 4 && this.mode !== MODE_ACADEMY) this.contact(1, '接触护栏')
    if (this.mode === 0 && this.record.length < 18000) {
      if (this.weatherLog.at(-1)!.id !== r.currentWeather)
        this.weatherLog.push({ time: this.time, distance: this.progress, id: r.currentWeather })
      if (stopped && !pit.active)
        this.tireLog.push({ time: this.time, distance: this.progress, id: v.tires.compound })
    }
    if (this.mode === 0 && this.time * 10 >= this.record.length && this.record.length < 18000) {
      const p = v.pose
      this.record.push(
        [p.x * 100, p.y * 100, p.z * 100, p.h * 1000, p.pitch * 1000, p.roll * 1000].map(
          Math.round,
        ),
      )
    }
    this.strategy.checkpoint(previous)
    if (this.rivals.length) this.traffic()
    this.events.after(previous)
    this.achievements.update(input)
    if (!stopped && this.mode === 3) this.consume()
    if (this.mode === MODE_FREE) {
      lookouts.forEach((fraction, i) => {
        if (!this.visits.has(i) && Math.abs(v.point.s - r.length * fraction) < 10) {
          this.visits.add(i)
          this.say(
            '风景打卡　' +
              this.visits.size +
              ' / 3　·　按 ' +
              prefs.keys.photo.replace('Key', '') +
              ' 进入摄影',
          )
        }
      })
      return
    }
    if (this.mode === MODE_ACADEMY) {
      this.academy()
      return
    }
    if (this.mode >= MODE_KNOCKOUT) {
      this.rules.tick()
      if (this.rules.handlesFinish || this.end) return
    }
    const count = this.laps * 3
    if (this.progress >= (this.finish * (this.sectors.length + 1)) / count) {
      this.sectors.push(this.elapsed)
      this.say(
        '分段 ' +
          this.sectors.length +
          '　' +
          (this.elapsed - (this.sectors.at(-2) ?? 0)).toFixed(2) +
          ' 秒',
      )
    }
    if (this.progress >= this.finish) this.end = true
  }
  settle() {
    if (this.settled || !this.end) return
    this.settled = true
    if (this.stage !== undefined) {
      this.stageResult = scoreStage(this)
      if (!this.stageResult) return
      const { place, points, reward } = this.stageResult
      this.medal = '分站第 ' + place + ' 名'
      this.xp = points * 25 + reward
    } else if (this.failure) return
    else if (this.mode === MODE_FREE) {
      this.xp = 40 * this.visits.size
      this.medal = '风景收集'
    } else if (this.mode === MODE_ACADEMY) {
      this.xp = save.lessons & (1 << this.lesson) ? 25 : 95
      save.lessons |= 1 << this.lesson
      this.medal = '课程通过'
    } else {
      const challenge = this.mode >= MODE_KNOCKOUT
      const tier = challenge ? this.rules.tier : this.pace.filter((t) => this.elapsed > t).length
      this.medal = ['金牌', '银牌', '铜牌', '完赛'][tier]
      if (this.mode === MODE_DUEL) this.medal = '宿敌克星'
      if (this.mode === MODE_KNOCKOUT) this.medal = '淘汰赛冠军'
      this.newBest = submit({
        time: this.elapsed,
        name: this.v.car.name,
        medal: this.medal,
        score: challenge ? this.rules.score : undefined,
      }, this.key, this.seed)
      this.xp = Math.round(
        ([265, 232, 203, 180][tier] +
          (this.rules.positionBonus ? 32 * (this.lineup.length + 1 - this.place) : 0)) *
          this.rules.rewardFraction *
          [0.85, 1, 1.35][this.v.level] *
          ((this.rules.duel?.results.length ?? this.laps) + Number(this.events.double)),
      )
    }
    if (!this.failure) this.earnedAchievements = this.achievements.finish()
    this.achievementXP = this.earnedAchievements.reduce(
      (sum, achievement) => sum + achievement.xp,
      0,
    )
    this.xp += this.events.bonus
    save.xp += this.xp + this.achievementXP
    // Progress takes priority if the optional ghost would exhaust the quota.
    if (commit() && !this.mode && this.newBest) {
      storeGhost({
        key: this.key,
        eventVersion,
        seed: this.seed,
        car: cars.indexOf(this.v.car),
        time: this.elapsed,
        frames: this.record,
        sectors: this.sectors,
        events: schedule(this.events.list),
        eventTimes: this.events.list.map(e => ({
          start: e.phase === 'waiting' ? this.time : e.since,
          end: e.finishedAt ?? this.time,
        })),
        weather: this.weatherLog,
        tires: this.tireLog,
      })
    }
  }
}
