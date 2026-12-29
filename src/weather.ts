import { clamp, MODE_ACADEMY, MODE_STORM, weather } from './data'

// The first six IDs are part of the save format and the leaderboard key.
export const SUNNY = 0,
  DRIZZLE = 1,
  MIST = 2,
  SNOW = 3,
  WIND = 4,
  STORM = 5,
  CLOUD = 6,
  CLEARING = 7,
  FOG = 8
export const stormNames = ['起步阶段', '暴雨积水', '风雪', '强横风', '极端风暴']
const rainRate = [0, 0.39, 0, 0, 0, 1, 0, 0, 0]
const cover = [0, 0.74, 0.38, 0.65, 0.28, 1, 0.58, 0.44, 0.75]
const haze = [0, 0.14, 0.32, 0.23, 0.03, 0.38, 0.055, 0.16, 1]
export const initialWet = (id: number) =>
  id === DRIZZLE ? 0.36 : id === STORM ? 0.83 : id === CLEARING ? 0.59 : 0

// The prediction and the physics integrate the same water balance. Rain fills
// standing water more slowly near saturation. A cloudy road dries in ~90 s.
export function waterBalance(wet: number, rain: number, cloud: number, dt: number) {
  return clamp(wet + dt * (rain * (0.052 - wet * 0.023) - (1 - rain) * (0.018 - cloud * 0.012)))
}
const slew = (current: number, goal: number, step: number) =>
  current + clamp(goal - current, -step, step)

export class Atmosphere {
  sky = 0 // precipitation, shared with the particle and sound systems
  cloud = 0
  fog = 0
  wet = 0
  rain = false // short-lived downpour from an incident
  hadRain = false
  constructor(public weather: number) {
    this.setSky(weather)
    this.wet = initialWet(weather)
  }
  setSky(id: number) {
    this.weather = id
    this.sky = rainRate[id]
    this.cloud = cover[id]
    this.fog = haze[id]
  }
  get currentWeather() {
    return this.rain ? STORM : this.weather
  }
  advance(dt: number) {
    const id = this.currentWeather
    this.sky = slew(this.sky, rainRate[id], dt * 0.19)
    this.cloud = slew(this.cloud, cover[id], dt * 0.099)
    this.fog = slew(this.fog, haze[id], dt * 0.1)
    this.wet = waterBalance(this.wet, this.sky, this.cloud, dt)
    this.hadRain ||= this.sky > 0.1
  }
}

export type Front = { at: number; id: number; label: string }
const front = (at: number, id: number, label = weather[id]): Front => ({ at, id, label })

// Same venue, mode and start produce the same forecast on the grid and in
// the race. Only race-control incidents can interrupt it. The rally retains
// its two distance triggers, so a slower driver still sees both transitions.
export class Forecast {
  fronts: Front[]
  private period = 0
  private origin = 0
  constructor(
    public mode: number,
    start: number,
    length: number,
    map: number,
  ) {
    this.fronts = [front(0, start)]
    if (mode === MODE_ACADEMY) return
    if (mode === MODE_STORM) {
      this.fronts = [start, STORM, SNOW, STORM, STORM].map((id, i) =>
        front(i * 35, id, i ? stormNames[i] : weather[start]),
      )
      return
    }
    if (mode === 1) {
      const change = [DRIZZLE, STORM, FOG, MIST, CLOUD, DRIZZLE, DRIZZLE, CLOUD, MIST][start]
      const last = change === DRIZZLE || change === STORM ? CLEARING : start
      this.fronts.push(front(length * 0.84 * 0.32, change), front(length * 0.84 * 0.7, last))
      return
    }
    const cycle = [SUNNY, CLOUD, DRIZZLE, STORM, DRIZZLE, CLEARING, FOG, MIST, SUNNY, WIND, CLOUD]
    // The canyon gets shorter showers. A time trial packs the front into
    // one lap, so the driver can plan a change at the first sector line.
    if (map === 2 && start !== STORM) cycle.splice(3, 2)
    if (map === 1) cycle.push(SNOW, MIST)
    if (!cycle.includes(start)) cycle.push(start)
    const first = cycle.indexOf(start)
    const durations =
      mode === 0 ? [10, 13, 11, 22, 18, 17, 10, 19, 14] : [17, 21, 13, 29, 24, 32, 14, 21, 18]
    let at = 0
    for (let i = 0; i < cycle.length; i++) {
      const id = cycle[(first + i) % cycle.length]
      if (i) this.fronts.push(front(at, id))
      at += durations[id]
    }
    this.period = at
  }
  // Free photography changes the sky immediately, keeping the existing
  // water film. Resume the forecast from the selected weather.
  restart(time: number) {
    this.origin = time
  }
  private phase(value: number) {
    const t = Math.max(0, value - this.origin)
    return this.period ? t % this.period : t
  }
  index(value: number) {
    const t = this.phase(value)
    let i = 0
    while (this.fronts[i + 1]?.at <= t) i++
    return i
  }
  upcoming(value: number, count = 3) {
    const t = this.phase(value)
    const changes: Front[] = []
    let offset = -t
    for (let i = this.index(value) + 1; changes.length < count; i++) {
      if (i === this.fronts.length) {
        if (!this.period) break
        offset += this.period
        i = 0
      }
      const f = this.fronts[i]
      changes.push(front(f.at + offset, f.id, f.label))
    }
    return changes
  }
  // Project the open road, without assuming that a driver will stay on
  // one particular wheel track. Each entry is one second into the future.
  project(air: Atmosphere, value: number, duration: number, pace: number, shower = 0) {
    const copy = new Atmosphere(air.weather)
    copy.sky = air.sky
    copy.cloud = air.cloud
    copy.wet = air.wet
    const result = [air.wet]
    for (let i = 1; i <= duration; i++) {
      const index = this.index(value + (i - 0.5) * (this.mode === 1 ? pace : 1))
      copy.weather = this.fronts[index].id
      copy.rain = i <= shower
      copy.advance(1)
      result.push(copy.wet)
    }
    return result
  }
}
