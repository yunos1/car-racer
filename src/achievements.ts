import { MODE_KNOCKOUT, MODE_KING, MODE_FREE, MODE_ACADEMY } from './data'
import { save } from './save'
import type { Controls } from './input'
import type { Race } from './race'

export type AchievementDefinition = {
  id: string
  name: string
  description: string
  xp: number
}

export const achievements: AchievementDefinition[] = [
  { id: 'photo_finish', name: '压线绝杀', description: '以小于 0.1 秒的优势夺冠', xp: 80 },
  { id: 'corner_hunter', name: '弯道猎手', description: '一圈内在弯道超越 3 辆赛车', xp: 55 },
  { id: 'clear_air', name: '一骑绝尘', description: '领先第二名超过 5 秒', xp: 45 },
  { id: 'last_lap_comeback', name: '绝地反击', description: '最后一圈从末位进入前三', xp: 75 },
  { id: 'bookend', name: '首尾呼应', description: '第一圈与最后一圈均排名第一', xp: 65 },
  { id: 'speed_king', name: '极速统治', description: '全场最高速度排名第一', xp: 40 },
  { id: 'defender', name: '极限防守', description: '连续抵御 3 次 AI 超车尝试', xp: 50 },
  { id: 'clean_champion', name: '零接触冠军', description: '全程无碰撞夺冠', xp: 70 },
  { id: 'nitro_saver', name: '氮气节约者', description: '仅使用一次氮气夺冠', xp: 35 },
  { id: 'no_assists', name: '无辅助大师', description: '不使用任何驾驶辅助获胜', xp: 90 },
  { id: 'mirror_nightmare', name: '后视镜噩梦', description: '连续跟随同一辆 AI 超过 10 秒', xp: 35 },
  { id: 'fast_start', name: '最佳起步', description: '起步后 5 秒内提升 3 个排名', xp: 45 },
  { id: 'inside_line', name: '内线大师', description: '完成 3 次内线超车', xp: 50 },
  { id: 'outside_line', name: '外线艺术家', description: '完成 2 次外线超车', xp: 45 },
  { id: 'double_pass', name: '双重超越', description: '一次操作连续超过两台车', xp: 65 },
  { id: 'thread_the_needle', name: '夹缝求生', description: '从两辆并排行驶的赛车中穿过', xp: 60 },
  { id: 'never_back_down', name: '永不退让', description: '整场比赛排名从未下降', xp: 55 },
  { id: 'perfect_rhythm', name: '完美节奏', description: '连续三圈圈速差小于 0.5 秒', xp: 55 },
  { id: 'purple_storm', name: '紫色风暴', description: '刷新所有赛段最快成绩', xp: 75 },
  { id: 'rain_expert', name: '暴雨专家', description: '雨天保持无碰撞并进入前三', xp: 60 },
  { id: 'wind_back', name: '逆风翻盘', description: '落后超过 5 秒后夺冠', xp: 70 },
  { id: 'last_drop', name: '最后一滴', description: '在氮气耗尽瞬间冲线', xp: 50 },
  { id: 'late_brake', name: '极限刹车', description: '连续完成三个精准晚刹车动作', xp: 55 },
  { id: 'low_flyer', name: '贴地飞行', description: '最高速度状态持续 8 秒', xp: 40 },
  { id: 'nemesis', name: '宿敌终结者', description: '连续三场击败宿敌', xp: 100 },
  { id: 'breakthrough', name: '突破重围', description: '10 秒内提升 4 个排名', xp: 65 },
  { id: 'super_pole', name: '超级杆位', description: '从第一名起步并赢得正赛', xp: 80 },
  { id: 'last_corner', name: '最后一弯', description: '在最后一个弯道完成冠军反超', xp: 85 },
  { id: 'tactician', name: '战术大师', description: '完成战术圈后提升至少两个排名', xp: 60 },
  { id: 'all_rounder', name: '全能冠军', description: '同时取得最快圈、最多超车和冠军', xp: 110 },
  { id: 'boosted', name: '道具试驾', description: '首次成功使用加速带或弹跳台', xp: 20 },
  { id: 'air_time', name: '飞跃地平线', description: '一次弹跳滞空超过 0.45 秒', xp: 30 },
]

const byId = new Map(achievements.map((a) => [a.id, a]))
const assists = (r: Race) => r.v.tune.abs + r.v.tune.tcs + r.v.tune.esc
const rainRace = (r: Race) => r.road.hadRain

export class AchievementTracker {
  private previousPlace: number
  private previousNitro = false
  private previousInput: Controls = { gas: 0, brake: 0, steer: 0, hand: false }
  private startPlace = 1
  private bestStart = false
  private followTarget = -1
  private followDuration = 0
  private maxFollow = 0
  private aiNear = new Set<number>()
  private lastDefenseTime = -Infinity
  private defenseChain = 0
  private lastOvertakeTime = -Infinity
  private overtakeWindow = 0
  private lastLap = 1
  private firstLapRank = 0
  private lastLapRank = 0
  private lapPlaces: number[] = []
  private lateBrakes = 0
  private brakeCooldown = 0
  private fastTime = 0
  private maximumDeficit = 0
  private hadNitroAtFinish = false
  private itemUsed = false
  private jumpAirTime = 0
  private tacticPlaces = new Map<string, number>()
  private eventPlace = new Map<string, number>()
  private sectorBest = true
  private lastSectorCount = 0
  private lastCornerPass = false

  overtakeCount = 0
  innerOvertakes = 0
  outerOvertakes = 0
  doubleOvertakes = 0
  squeeze = false
  rankDropped = false
  collisions = 0
  maxSpeed = 0
  maxGapSeconds = 0

  constructor(public race: Race) {
    this.previousPlace = race.place
    this.startPlace = race.rivals.length ? race.place : 1
    this.firstLapRank = race.place
  }

  recordItem(airTime = 0) {
    this.itemUsed = true
    this.jumpAirTime = Math.max(this.jumpAirTime, airTime)
  }

  update(input: Controls) {
    const r = this.race
    const place = r.place
    const now = r.time
    this.maxSpeed = Math.max(this.maxSpeed, r.v.kph)
    this.collisions = r.events.hits
    this.jumpAirTime = Math.max(this.jumpAirTime, r.v.lastJumpAirTime)
    if (r.v.nitro && !this.previousNitro) r.nitroUses++
    if (r.v.nitro && r.nitro < 1) this.hadNitroAtFinish = true
    this.previousNitro = r.v.nitro

    if (now <= 5 && this.previousPlace - place >= 3) this.bestStart = true
    if (place > this.previousPlace) this.rankDropped = true
    const improvement = this.previousPlace - place
    if (improvement > 0) {
      this.overtakeCount += improvement
      const turn = Math.abs(r.direction.turn)
      if (turn > 0.34) {
        const inside = Math.sign(r.v.point.d) === (r.direction.turn > 0 ? -1 : 1)
        if (inside) this.innerOvertakes += improvement
        else this.outerOvertakes += improvement
      }
      if (improvement >= 2) this.doubleOvertakes++
      if (r.progress > r.finish - r.road.length * 0.08) this.lastCornerPass = true
      if (now - this.lastOvertakeTime <= 10) this.overtakeWindow += improvement
      else this.overtakeWindow = improvement
      this.lastOvertakeTime = now
    }
    const nearby = r.rivals
      .map((ai, i) => ({ ai, i, ds: ai.s - r.progress, dd: ai.d - r.v.point.d }))
      .filter((x) => x.ds > -2 && x.ds < 8)
    const ahead = nearby.filter((x) => x.ds > 0).sort((a, b) => a.ds - b.ds)[0]
    if (ahead && Math.abs(ahead.dd) < 2.8) {
      if (this.followTarget === ahead.i) this.followDuration += 1 / 120
      else {
        this.followTarget = ahead.i
        this.followDuration = 1 / 120
      }
      this.maxFollow = Math.max(this.maxFollow, this.followDuration)
    } else {
      this.followTarget = -1
      this.followDuration = 0
    }
    const attempts = r.rivals.filter((ai) => ai.s < r.progress && r.progress - ai.s < 7 && Math.abs(ai.d - r.v.point.d) < 2.5)
    for (const ai of attempts) {
      const index = r.rivals.indexOf(ai)
      if (!this.aiNear.has(index)) {
        this.aiNear.add(index)
        if (now - this.lastDefenseTime > 0.5) this.defenseChain++
        this.lastDefenseTime = now
      }
    }
    for (const index of [...this.aiNear]) {
      const ai = r.rivals[index]
      if (!ai || ai.s >= r.progress || r.progress - ai.s > 9) this.aiNear.delete(index)
    }
    const twoSided = r.rivals.filter((ai) => Math.abs(ai.s - r.progress) < 4 && Math.abs(ai.d - r.v.point.d) < 4)
    if (twoSided.some((a) => a.d < r.v.point.d - 0.7) && twoSided.some((a) => a.d > r.v.point.d + 0.7)) this.squeeze = true

    const leaderGap = r.rivals.length ? Math.max(0, Math.max(...r.rivals.map((a) => a.s)) - r.progress) : 0
    const gapSeconds = leaderGap / Math.max(6, r.v.speed)
    this.maxGapSeconds = Math.max(this.maxGapSeconds, gapSeconds)
    this.maximumDeficit = Math.max(this.maximumDeficit, gapSeconds)
    if (r.v.nitro && r.nitro < 6) this.hadNitroAtFinish = true
    if (r.v.kph > 190) this.fastTime += 1 / 120
    else this.fastTime = 0
    if (this.fastTime >= 8) this.fastTime = 8
    this.brakeCooldown = Math.max(0, this.brakeCooldown - 1 / 120)
    if (!this.previousInput.brake && input.brake > 0.7 && r.v.speed > 12 && Math.abs(r.direction.turn) > 0.42 && this.brakeCooldown <= 0) {
      this.lateBrakes++
      this.brakeCooldown = 0.7
    }

    const lap = r.lap
    if (lap !== this.lastLap) {
      this.lapPlaces.push(this.previousPlace)
      this.lastLapRank = this.previousPlace
      if (this.lastLap === 1) this.firstLapRank = this.previousPlace
      this.lastLap = lap
    }
    if (r.sectors.length > this.lastSectorCount) {
      const segment = r.elapsed - (r.sectors.at(-2) ?? 0)
      if (segment > r.pace[0] / 3) this.sectorBest = false
      this.lastSectorCount = r.sectors.length
    }
    for (const event of r.events.list) {
      if (event.phase === 'live' && !this.eventPlace.has(event.id)) this.eventPlace.set(event.id, place)
      if (event.phase === 'done' && this.eventPlace.has(event.id)) {
        const before = this.eventPlace.get(event.id)!
        if (before - place >= 2) this.tacticPlaces.set(event.id, place)
      }
    }
    this.previousPlace = place
    this.previousInput = input
  }

  private unlock(id: string, earned: AchievementDefinition[]) {
    if (!save.achievements) save.achievements = {}
    if (save.achievements[id]) return
    const definition = byId.get(id)
    if (!definition) return
    save.achievements[id] = Date.now()
    earned.push(definition)
  }

  finish() {
    const r = this.race
    const earned: AchievementDefinition[] = []
    const winner = (r.mode < MODE_KNOCKOUT || r.rules.positionBonus) && !r.failure && (r.stageResult?.place ?? r.place) === 1 && r.mode !== MODE_FREE && r.mode !== MODE_ACADEMY
    const secondGap = r.rivals.length ? r.progress - Math.max(...r.rivals.map((x) => x.s)) : Infinity
    const closeWin = winner && secondGap >= 0 && secondGap / Math.max(6, r.v.speed) < 0.1
    if (closeWin) this.unlock('photo_finish', earned)
    if (this.innerOvertakes >= 3) this.unlock('corner_hunter', earned)
    if (winner && this.maxGapSeconds > 5) this.unlock('clear_air', earned)
    if (winner && r.lap >= 2 && (this.lapPlaces.at(-1) ?? 99) >= 4 && r.place <= 3) this.unlock('last_lap_comeback', earned)
    if (winner && this.firstLapRank === 1 && (this.lastLapRank || r.place) === 1) this.unlock('bookend', earned)
    if (winner && this.maxSpeed >= Math.max(180, r.v.car.stats[0] * 2.25)) this.unlock('speed_king', earned)
    if (this.defenseChain >= 3) this.unlock('defender', earned)
    if (winner && this.collisions === 0) this.unlock('clean_champion', earned)
    if (winner && r.nitroUses === 1) this.unlock('nitro_saver', earned)
    if (winner && assists(r) === 0) this.unlock('no_assists', earned)
    if (this.maxFollow >= 10) this.unlock('mirror_nightmare', earned)
    if (this.bestStart) this.unlock('fast_start', earned)
    if (this.innerOvertakes >= 3) this.unlock('inside_line', earned)
    if (this.outerOvertakes >= 2) this.unlock('outside_line', earned)
    if (this.doubleOvertakes > 0) this.unlock('double_pass', earned)
    if (this.squeeze) this.unlock('thread_the_needle', earned)
    if (!this.rankDropped) this.unlock('never_back_down', earned)
    const lapTimes = r.events.lapTimes
    if (lapTimes.length >= 3 && Math.max(...lapTimes.slice(-3)) - Math.min(...lapTimes.slice(-3)) < 0.5) this.unlock('perfect_rhythm', earned)
    if (this.sectorBest && r.sectors.length >= r.laps * 3) this.unlock('purple_storm', earned)
    if (winner && rainRace(r) && this.collisions === 0 && r.place <= 3) this.unlock('rain_expert', earned)
    if (winner && this.maximumDeficit > 5) this.unlock('wind_back', earned)
    if (winner && this.hadNitroAtFinish && r.nitro < 1.5) this.unlock('last_drop', earned)
    if (this.lateBrakes >= 3) this.unlock('late_brake', earned)
    if (this.fastTime >= 8) this.unlock('low_flyer', earned)
    if (winner && r.mode === MODE_KING) {
      save.nemesisWins = (save.nemesisWins || 0) + 1
      if (save.nemesisWins >= 3) this.unlock('nemesis', earned)
    } else if (r.mode === MODE_KING && r.place > 1) save.nemesisWins = 0
    if (this.overtakeWindow >= 4) this.unlock('breakthrough', earned)
    if (winner && this.startPlace === 1) this.unlock('super_pole', earned)
    if (winner && this.lastCornerPass) this.unlock('last_corner', earned)
    if (this.tacticPlaces.size) this.unlock('tactician', earned)
    if (winner && this.overtakeCount >= 3 && lapTimes.length && Math.min(...lapTimes) <= r.pace[0]) this.unlock('all_rounder', earned)
    if (this.itemUsed) this.unlock('boosted', earned)
    if (this.jumpAirTime >= 0.45) this.unlock('air_time', earned)
    return earned
  }
}

export function achievementById(id: string) {
  return byId.get(id)
}
