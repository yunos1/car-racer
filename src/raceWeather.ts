import { MODE_STORM, weather } from './data'
import type { Race } from './race'
import { Forecast } from './weather'

export class RaceWeather {
  private forecast: Forecast
  private farthest = 0
  constructor(private r: Race) {
    this.forecast = new Forecast(r.mode, r.startWeather, r.road.length, r.road.id)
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
  update() {
    const r = this.r
    this.farthest = Math.max(this.farthest, r.progress)
    const index = this.forecast.index(this.value)
    const next = this.forecast.fronts[index].id
    if (r.mode === 1) r.transition = index
    r.road.weather = next
  }
}
