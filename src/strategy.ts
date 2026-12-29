import {
  cars,
  MODE_ACADEMY,
  MODE_CLOCK,
  MODE_DUEL,
  MODE_FREE,
  MODE_KNOCKOUT,
  MODE_STORM,
  weather,
} from './data'
import type { Race, Rival } from './race'
import { compounds, isCompound, PitStop, startCompound, strategy, Tires } from './tires'
import { Forecast } from './weather'

export const unlimited = (mode: number) =>
  [MODE_FREE, MODE_CLOCK, MODE_KNOCKOUT, MODE_STORM].includes(mode)

// Virtual service gates use the same progress as the timing sectors,
// including the lap line when the race continues past it.
export function pitMarkers(mode: number, length: number, finish: number) {
  if (mode === MODE_ACADEMY) return []
  const step = (mode === 1 ? finish : length) / 3
  const markers = [step, 2 * step]
  if (mode !== MODE_DUEL && (unlimited(mode) || finish > length)) markers.push(0)
  return markers
}

export function gridCompound(mode: number, wet: number, finish: number) {
  return startCompound(wet, unlimited(mode) && mode !== MODE_KNOCKOUT ? Infinity : finish)
}

export class RaceStrategy {
  forecast: Forecast
  pit = new PitStop()
  span: number
  limit: number
  private farthest = 0
  private advised = 0
  private pace: number
  constructor(
    private r: Race,
    choice: number,
  ) {
    const { road, mode, finish, v } = r
    this.span = pitMarkers(mode, road.length, finish)[0] ?? Infinity
    this.limit = unlimited(mode) ? Infinity : finish
    this.pace = [19, 14, 16, 15, 22][road.id]
    this.forecast = new Forecast(mode, r.startWeather, road.length, road.id)
    if (mode === MODE_ACADEMY) {
      v.tireWear = false
      return
    }
    const suggested = gridCompound(mode, road.wet, finish)
    v.tires.fit(isCompound(choice) ? choice : suggested)
    for (const [i, ai] of r.rivals.entries()) {
      // Slightly different expectations for stint length at the starting grid.
      ai.tires.fit(startCompound(road.wet, finish * [0.85, 1, 1.18][i]))
    }
  }
  private get value() {
    return this.r.mode === 1 ? this.farthest : this.r.time
  }
  get upcoming() {
    return this.forecast.upcoming(this.value)
  }
  get current() {
    return this.r.mode === MODE_STORM
      ? this.forecast.fronts[this.forecast.index(this.value)].label
      : weather[this.r.road.currentWeather]
  }
  photo(id: number) {
    const r = this.r
    r.road.setSky(id)
    this.forecast = new Forecast(r.mode, id, r.road.length, r.road.id)
    this.forecast.restart(r.time)
  }
  weather() {
    const r = this.r
    this.farthest = Math.max(this.farthest, r.progress)
    const index = this.forecast.index(this.value)
    const next = this.forecast.fronts[index].id
    if (r.mode === 1) r.transition = index
    if (r.road.weather !== next && !r.road.rain && r.mode !== MODE_STORM)
      r.say('天气转为' + weather[next])
    r.road.weather = next
  }
  get next() {
    let gate = Math.max(this.pit.lastGate + 1, Math.floor(this.r.progress / this.span) + 1, 1)
    if (this.r.mode === MODE_DUEL && gate % 3 === 0) gate++
    const target = gate * this.span
    return target < this.limit - 0.001 ? target - this.r.progress : Infinity
  }
  queue(id?: number) {
    const r = this.r
    if (r.end || r.mode === MODE_ACADEMY || this.pit.active) return
    if (id === undefined) {
      this.pit.queued = undefined
      this.pit.waitingGreen = false
      r.say('取消换胎 · 继续使用' + r.v.tires.spec.name)
    } else if (isCompound(id) && (Number.isFinite(this.next) || this.pit.waitingGreen)) {
      this.pit.queued = id
      r.say(
        '已预约' +
          compounds[id].name +
          ' · ' +
          (this.pit.waitingGreen ? '绿旗后换胎' : '下一检查点换胎'),
      )
    }
  }
  // Include any rain incident that is already underway. The open-road
  // forecast intentionally excludes isolated pools and underwater sections.
  advice(tires = this.r.v.tires, position = this.r.progress, distance = this.next, bias = 1) {
    const r = this.r
    if (tires === r.v.tires && this.pit.waitingGreen) distance = 0
    const eta = Number.isFinite(distance)
      ? Math.min(120, Math.max(0, Math.round(distance / this.pace)))
      : 0
    const rain = r.events.active('rain')
    const meters =
      r.mode === MODE_KNOCKOUT
        ? Math.max(0, (80 - r.time - eta) * this.pace)
        : Math.max(0, this.limit - position - (Number.isFinite(distance) ? distance : 0))
    // Plan a stint of roughly two sectors. Looking past several further
    // opportunities would make an AI pit for a storm a lap too early.
    const duration = Math.min(
      Math.ceil(meters / this.pace),
      Math.ceil((2.5 * this.span) / this.pace),
    )
    const water = this.forecast.project(
      r.road,
      this.value,
      eta + duration,
      this.pace,
      rain ? (rain.end - r.progress) / this.pace : 0,
    )
    const prediction = water.slice(eta)
    const arriving = new Tires(tires.compound)
    arriving.wear = tires.wear
    for (let i = 0; i < eta; i++) arriving.scrub(this.pace, water[i], 0, 1.21)
    const gate = Math.round((position + (Number.isFinite(distance) ? distance : 0)) / this.span)
    const untilNext = this.span * (r.mode === MODE_DUEL && gate % 3 === 2 ? 2 : 1)
    return {
      ...strategy(prediction, meters, this.pace, arriving, bias, untilNext),
      wet: prediction[0],
      later: prediction[Math.min(duration, Math.ceil(untilNext / this.pace))],
    }
  }
  private approach() {
    const r = this.r
    if (this.pit.queued !== undefined || this.advised > this.farthest || r.notice) return
    const distance = this.next
    if (distance > 165 || distance < 30) return
    this.advised = this.farthest + distance
    const advice = this.advice()
    if (advice.change) r.say('前方换胎点 · 建议换' + compounds[advice.id].name, 3)
  }
  checkpoint(previous: number, ai?: Rival) {
    const r = this.r
    const pit = ai?.pit ?? this.pit
    if (r.mode === MODE_ACADEMY || pit.active) return
    if (pit.waitingGreen) {
      if (!r.events.capped) pit.enter(pit.lastGate)
      return
    }
    if (!ai) this.approach()
    const position = ai?.s ?? r.progress
    const gate = Math.floor(position / this.span)
    if (gate <= pit.lastGate || previous >= gate * this.span || position >= this.limit - 0.001)
      return
    pit.lastGate = gate
    if (r.mode === MODE_DUEL && gate % 3 === 0) return
    if (ai) {
      const advice = this.advice(ai.tires, position, 0, 0.92 + r.lineup.indexOf(ai) * 0.1)
      if (advice.change) pit.queued = advice.id
    }
    if (pit.queued === undefined) return
    if (r.events.capped) pit.waitingGreen = true
    else {
      pit.enter(gate)
      if (ai && !r.notice && Math.abs(ai.s - r.progress) < 160)
        r.say(cars[ai.car].name + ' 进站 · 换' + compounds[pit.queued].name)
    }
  }
}
